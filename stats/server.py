"""Internal HTTP wrapper around GrowthBook's gbstats experiment engine.

pulse-analytics computes per-variation aggregates in SQL and posts them here
in gbstats' own input format; all statistics come from gbstats unchanged.
Not exposed outside the docker network.
"""

import dataclasses
import json
import math
import os
import sys
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from gbstats.gbstats import process_experiment_results
from gbstats.models.settings import (
    AnalysisSettingsForStatsEngine,
    MetricSettingsForStatsEngine,
    QueryResultsForStatsEngine,
)

GBSTATS_RELEASE = "growthbook v5.1.0"
MAX_BODY_BYTES = 10 * 1024 * 1024
REQUIRED_SECTIONS = ("metrics", "analyses", "query_results")


class BadRequest(Exception):
    pass


def to_json_value(value):
    """Convert gbstats output to strict JSON: numpy scalars to Python, NaN/inf to None."""
    if isinstance(value, dict):
        return {k: to_json_value(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [to_json_value(v) for v in value]
    if hasattr(value, "item"):
        value = value.item()
    if isinstance(value, float) and not math.isfinite(value):
        return None
    return value


def check_fields(section, items, settings_class):
    # gbstats settings silently drop unknown keys, so a typo would fall back to
    # a default (e.g. a different stats engine) without any error.
    allowed = {f.name for f in dataclasses.fields(settings_class)}
    for item in items:
        unknown = set(item) - allowed if isinstance(item, dict) else set()
        if unknown:
            raise BadRequest(f"unknown {section} fields: {', '.join(sorted(unknown))}")


def analyze(payload):
    if not isinstance(payload, dict) or any(k not in payload for k in REQUIRED_SECTIONS):
        raise BadRequest(f"payload must contain: {', '.join(REQUIRED_SECTIONS)}")

    if not isinstance(payload["metrics"], dict) or not all(
        isinstance(payload[k], list) for k in ("analyses", "query_results")
    ):
        raise BadRequest("metrics must be an object; analyses and query_results must be arrays")

    check_fields("metric", payload["metrics"].values(), MetricSettingsForStatsEngine)
    check_fields("analysis", payload["analyses"], AnalysisSettingsForStatsEngine)
    check_fields("query_results", payload["query_results"], QueryResultsForStatsEngine)

    try:
        results, _bandit = process_experiment_results(payload)
    except (TypeError, KeyError, ValueError) as e:
        raise BadRequest(f"invalid payload: {e}") from e

    return {"results": to_json_value([dataclasses.asdict(r) for r in results])}


class Handler(BaseHTTPRequestHandler):
    def send_json(self, status, body):
        data = json.dumps(body, allow_nan=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path != "/health":
            return self.send_json(404, {"error": "not found"})
        self.send_json(200, {"ok": True, "gbstats": GBSTATS_RELEASE})

    def do_POST(self):
        if self.path != "/analyze":
            return self.send_json(404, {"error": "not found"})

        length = int(self.headers.get("Content-Length") or 0)
        if length > MAX_BODY_BYTES:
            return self.send_json(413, {"error": "payload too large"})

        try:
            payload = json.loads(self.rfile.read(length))
            return self.send_json(200, analyze(payload))
        except json.JSONDecodeError as e:
            return self.send_json(400, {"error": f"invalid json: {e}"})
        except BadRequest as e:
            return self.send_json(400, {"error": str(e)})
        except Exception as e:
            traceback.print_exc(file=sys.stderr)
            return self.send_json(500, {"error": str(e)})


def make_server(host, port):
    return ThreadingHTTPServer((host, port), Handler)


if __name__ == "__main__":
    host = os.environ.get("STATS_HOST", "0.0.0.0")
    port = int(os.environ.get("STATS_PORT", "8000"))
    print(f"gbstats ({GBSTATS_RELEASE}) listening on {host}:{port}", flush=True)
    make_server(host, port).serve_forever()
