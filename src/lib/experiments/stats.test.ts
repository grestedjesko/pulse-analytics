import { describe, expect, test, vi } from 'vitest';
import binomialResponse from './__fixtures__/stats-response.binomial.json';
import {
  analyzeExperiment,
  buildStatsRequest,
  type ExperimentAnalysisInput,
  parseStatsResponse,
  StatsEngineError,
} from './stats';

// Numbers from the PostHog result this feature replaces.
const analysis: ExperimentAnalysisInput = {
  variations: [
    { id: 'control', name: 'control', weight: 1 },
    { id: 'new-packages', name: 'new-packages', weight: 1 },
  ],
  metrics: [
    {
      id: 'paid',
      name: 'Paid',
      type: 'binomial',
      rows: [
        { variation: 'control', users: 104, sum: 34, sumSquares: 34 },
        { variation: 'new-packages', users: 128, sum: 24, sumSquares: 24 },
      ],
    },
  ],
};

describe('buildStatsRequest', () => {
  test('describes a binomial metric in gbstats terms', () => {
    const payload = buildStatsRequest(analysis);

    expect(payload.metrics.paid).toEqual({
      id: 'paid',
      name: 'Paid',
      statistic_type: 'mean',
      main_metric_type: 'binomial',
      inverse: false,
    });
  });

  test('maps a count metric to main_metric_type count', () => {
    const payload = buildStatsRequest({
      ...analysis,
      metrics: [{ ...analysis.metrics[0], id: 'revenue', type: 'count' }],
    });

    expect(payload.metrics.revenue.main_metric_type).toBe('count');
  });

  test('normalizes variation weights to sum to 1', () => {
    const payload = buildStatsRequest({
      ...analysis,
      variations: [
        { id: 'a', name: 'a', weight: 30 },
        { id: 'b', name: 'b', weight: 70 },
      ],
      metrics: [],
    });

    expect(payload.analyses[0].weights).toEqual([0.3, 0.7]);
    expect(payload.analyses[0].var_ids).toEqual(['a', 'b']);
  });

  test('defaults to a bayesian analysis against the first variation', () => {
    const [settings] = buildStatsRequest(analysis).analyses;

    expect(settings.stats_engine).toBe('bayesian');
    expect(settings.baseline_index).toBe(0);
    expect(settings.dimension).toBe('');
    expect(settings.difference_type).toBe('relative');
  });

  test('sends each metric as its own query result with m0_ columns', () => {
    const { query_results } = buildStatsRequest(analysis);

    expect(query_results).toHaveLength(1);
    expect(query_results[0].metrics).toEqual(['paid']);
    expect(query_results[0].rows[1]).toEqual({
      dimension: '',
      variation: 'new-packages',
      users: 128,
      m0_count: 128,
      m0_main_sum: 24,
      m0_main_sum_squares: 24,
    });
  });

  test('keeps the dimension value of each row', () => {
    const { query_results } = buildStatsRequest({
      ...analysis,
      dimension: 'platform',
      metrics: [
        {
          ...analysis.metrics[0],
          rows: [{ variation: 'control', dimension: 'ios', users: 1, sum: 1, sumSquares: 1 }],
        },
      ],
    });

    expect(query_results[0].rows[0].dimension).toBe('ios');
  });

  test('rejects rows for variations the experiment does not have', () => {
    expect(() =>
      buildStatsRequest({
        ...analysis,
        metrics: [
          {
            ...analysis.metrics[0],
            rows: [{ variation: 'ghost', users: 1, sum: 0, sumSquares: 0 }],
          },
        ],
      }),
    ).toThrow(/unknown variation "ghost"/);
  });

  test('rejects fewer than two variations', () => {
    expect(() => buildStatsRequest({ ...analysis, variations: [analysis.variations[0]] })).toThrow(
      /at least two variations/,
    );
  });
});

describe('parseStatsResponse', () => {
  test('returns per-variation results for each metric', () => {
    const [metric] = parseStatsResponse(binomialResponse);
    const [control, variant] = metric.dimensions[0].variations;

    expect(metric.metricId).toBe('paid');
    expect(metric.error).toBeNull();
    expect(control).toMatchObject({ users: 104, value: 34, conversionRate: 34 / 104 });
    expect(variant.users).toBe(128);
  });

  test('keeps gbstats numbers unchanged', () => {
    const [metric] = parseStatsResponse(binomialResponse);
    const variant = metric.dimensions[0].variations[1];

    expect(variant.uplift).toBeCloseTo(-0.4265, 4);
    expect(variant.ci?.[0]).toBeCloseTo(-0.6868, 4);
    expect(variant.ci?.[1]).toBeCloseTo(-0.1661, 4);
    expect(variant.chanceToWin).toBeLessThan(0.001);
  });

  test('exposes the sample ratio mismatch p-value per dimension', () => {
    const [metric] = parseStatsResponse(binomialResponse);

    expect(metric.dimensions[0].srm).toBeCloseTo(0.1151, 4);
  });

  test('leaves baseline comparison fields empty', () => {
    const [metric] = parseStatsResponse(binomialResponse);
    const control = metric.dimensions[0].variations[0];

    expect(control.chanceToWin).toBeNull();
    expect(control.ci).toBeNull();
    expect(control.uplift).toBeNull();
  });

  test('surfaces an analysis error reported by the engine', () => {
    const response = structuredClone(binomialResponse) as any;
    response.results[0].analyses[0].error = 'boom';

    expect(parseStatsResponse(response)[0].error).toBe('boom');
  });
});

describe('analyzeExperiment', () => {
  test('posts the payload to the stats service and parses the reply', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify(binomialResponse), { status: 200 }));

    const [metric] = await analyzeExperiment(analysis, {
      url: 'http://stats:8000',
      fetch: fetchMock,
    });

    expect(fetchMock).toHaveBeenCalledWith(
      'http://stats:8000/analyze',
      expect.objectContaining({ method: 'POST' }),
    );
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual(buildStatsRequest(analysis));
    expect(metric.metricId).toBe('paid');
  });

  test('throws StatsEngineError with the engine message on failure', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ error: 'bad input' }), { status: 400 }));

    await expect(
      analyzeExperiment(analysis, { url: 'http://stats:8000', fetch: fetchMock }),
    ).rejects.toThrow(new StatsEngineError('Stats engine returned 400: bad input'));
  });

  test('an unreachable service is a StatsEngineError too', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('fetch failed'));

    await expect(
      analyzeExperiment(analysis, { url: 'http://stats:8000', fetch: fetchMock }),
    ).rejects.toThrow(new StatsEngineError('Stats engine is unreachable: fetch failed'));
  });

  test('throws when the stats service is not configured', async () => {
    await expect(analyzeExperiment(analysis, { url: '' })).rejects.toThrow(/STATS_URL/);
  });

  // Runs against a real stats container: STATS_URL=http://localhost:18765 pnpm test
  test.runIf(process.env.STATS_URL)('real engine reproduces the PostHog result', async () => {
    const [metric] = await analyzeExperiment(analysis);
    const variant = metric.dimensions[0].variations[1];

    expect(variant.uplift).toBeCloseTo(-0.4265, 4);
    expect(variant.ci?.[0]).toBeCloseTo(-0.6868, 4);
    expect(variant.ci?.[1]).toBeCloseTo(-0.1661, 4);
  });
});
