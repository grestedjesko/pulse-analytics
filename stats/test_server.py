import dataclasses
import json
import math
import threading
import unittest
import urllib.error
import urllib.request

from gbstats.gbstats import process_experiment_results

import server

# Shape of the request pulse-analytics sends: per-variation aggregates of one
# metric per person, in gbstats' own input format. Numbers match the PostHog
# screenshot this feature replaces (34/104 control vs 24/128 variant).
BINOMIAL_PAYLOAD = {
    "metrics": {
        "paid": {
            "id": "paid",
            "name": "Paid",
            "statistic_type": "mean",
            "main_metric_type": "binomial",
        }
    },
    "analyses": [
        {
            "var_names": ["control", "new-packages"],
            "var_ids": ["control", "new-packages"],
            "weights": [0.5, 0.5],
            "baseline_index": 0,
            "dimension": "",
            "stats_engine": "bayesian",
        }
    ],
    "query_results": [
        {
            "metrics": ["paid"],
            "rows": [
                {
                    "dimension": "",
                    "variation": "control",
                    "users": 104,
                    "m0_count": 104,
                    "m0_main_sum": 34,
                    "m0_main_sum_squares": 34,
                },
                {
                    "dimension": "",
                    "variation": "new-packages",
                    "users": 128,
                    "m0_count": 128,
                    "m0_main_sum": 24,
                    "m0_main_sum_squares": 24,
                },
            ],
        }
    ],
}


def gbstats_reference(payload):
    results, _bandit = process_experiment_results(payload)
    return [dataclasses.asdict(r) for r in results]


def variations(response):
    return response["results"][0]["analyses"][0]["dimensions"][0]["variations"]


class AnalyzeTest(unittest.TestCase):
    def test_matches_direct_gbstats_call(self):
        expected = json.loads(json.dumps(gbstats_reference(BINOMIAL_PAYLOAD), default=float))
        actual = server.analyze(BINOMIAL_PAYLOAD)["results"]

        self.assertEqual(len(actual), 1)
        self.assertEqual(
            variations({"results": actual})[1]["chanceToWin"],
            variations({"results": expected})[1]["chanceToWin"],
        )
        self.assertEqual(
            variations({"results": actual})[1]["ci"],
            variations({"results": expected})[1]["ci"],
        )

    def test_reproduces_posthog_screenshot(self):
        # PostHog showed delta -42.65%, 95% CI [-68.68%, -16.61%], win < 0.1%.
        variant = variations(server.analyze(BINOMIAL_PAYLOAD))[1]

        self.assertAlmostEqual(variant["expected"], -0.4265, places=4)
        self.assertAlmostEqual(variant["ci"][0], -0.6868, places=4)
        self.assertAlmostEqual(variant["ci"][1], -0.1661, places=4)
        self.assertLess(variant["chanceToWin"], 0.001)

    def test_worse_variant_has_low_chance_to_win(self):
        variant = variations(server.analyze(BINOMIAL_PAYLOAD))[1]

        # 18.75% vs 32.69% conversion: the variant is clearly worse.
        self.assertLess(variant["chanceToWin"], 0.01)
        self.assertLess(variant["expected"], 0)
        self.assertLess(variant["ci"][1], 0)

    def test_output_is_strict_json(self):
        # A variation without users makes gbstats emit NaN/inf internally.
        payload = json.loads(json.dumps(BINOMIAL_PAYLOAD))
        row = payload["query_results"][0]["rows"][1]
        row.update(users=0, m0_count=0, m0_main_sum=0, m0_main_sum_squares=0)

        body = json.dumps(server.analyze(payload), allow_nan=False)

        self.assertIsInstance(body, str)

    def test_rejects_payload_without_required_sections(self):
        for missing in ("metrics", "analyses", "query_results"):
            payload = {k: v for k, v in BINOMIAL_PAYLOAD.items() if k != missing}
            with self.subTest(missing=missing):
                with self.assertRaises(server.BadRequest):
                    server.analyze(payload)

    def test_rejects_unknown_settings_fields(self):
        payload = json.loads(json.dumps(BINOMIAL_PAYLOAD))
        payload["metrics"]["paid"]["bogus"] = 1

        with self.assertRaises(server.BadRequest):
            server.analyze(payload)


class HttpTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.httpd = server.make_server("127.0.0.1", 0)
        cls.url = f"http://127.0.0.1:{cls.httpd.server_address[1]}"
        threading.Thread(target=cls.httpd.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.httpd.shutdown()
        cls.httpd.server_close()

    def request(self, path, body=None):
        data = body.encode() if isinstance(body, str) else body
        req = urllib.request.Request(
            self.url + path,
            data=data,
            method="POST" if data is not None else "GET",
            headers={"Content-Type": "application/json"},
        )
        try:
            with urllib.request.urlopen(req) as res:
                return res.status, json.loads(res.read())
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read())

    def test_health(self):
        status, body = self.request("/health")

        self.assertEqual(status, 200)
        self.assertEqual(body["gbstats"], "growthbook v5.1.0")

    def test_analyze_returns_results(self):
        status, body = self.request("/analyze", json.dumps(BINOMIAL_PAYLOAD))

        self.assertEqual(status, 200)
        self.assertTrue(math.isfinite(variations(body)[1]["chanceToWin"]))

    def test_invalid_json_is_400(self):
        status, body = self.request("/analyze", "{not json")

        self.assertEqual(status, 400)
        self.assertIn("error", body)

    def test_invalid_payload_is_400(self):
        status, body = self.request("/analyze", json.dumps({"metrics": {}}))

        self.assertEqual(status, 400)
        self.assertIn("error", body)

    def test_unknown_path_is_404(self):
        status, _ = self.request("/nope", "{}")

        self.assertEqual(status, 404)


if __name__ == "__main__":
    unittest.main()
