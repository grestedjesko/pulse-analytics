// Client for the internal stats service (stats/server.py), which runs
// GrowthBook's gbstats engine. We only translate between our per-variation
// aggregates and gbstats' input/output; every statistic comes from gbstats.

export type MetricType = 'binomial' | 'count';
export type StatsEngine = 'bayesian' | 'frequentist';

export interface MetricRow {
  variation: string;
  dimension?: string;
  // People in the variation (and dimension) and the per-person metric value
  // aggregates: binomial values are 0/1, count values are sums such as revenue.
  users: number;
  sum: number;
  sumSquares: number;
}

export interface MetricInput {
  id: string;
  name: string;
  type: MetricType;
  inverse?: boolean;
  rows: MetricRow[];
}

export interface VariationInput {
  id: string;
  name: string;
  weight: number;
}

export interface ExperimentAnalysisInput {
  variations: VariationInput[];
  metrics: MetricInput[];
  dimension?: string;
  engine?: StatsEngine;
  sequential?: boolean;
  alpha?: number;
}

export interface VariationResult {
  users: number;
  value: number;
  conversionRate: number;
  uplift: number | null;
  ci: [number, number] | null;
  chanceToWin: number | null;
  pValue: number | null;
  risk: [number, number] | null;
}

export interface DimensionResult {
  dimension: string;
  srm: number;
  variations: VariationResult[];
}

export interface MetricResult {
  metricId: string;
  error: string | null;
  dimensions: DimensionResult[];
}

// Aggregates are small, so a healthy service answers in well under a second.
const REQUEST_TIMEOUT_MS = 15_000;

export class StatsEngineError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StatsEngineError';
  }
}

export function buildStatsRequest(input: ExperimentAnalysisInput) {
  const { variations, metrics, dimension = '', engine = 'bayesian' } = input;

  if (variations.length < 2) {
    throw new Error('An experiment needs at least two variations.');
  }

  const variationIds = new Set(variations.map(v => v.id));
  const totalWeight = variations.reduce((sum, v) => sum + v.weight, 0);

  return {
    metrics: Object.fromEntries(
      metrics.map(metric => [
        metric.id,
        {
          id: metric.id,
          name: metric.name,
          statistic_type: 'mean',
          main_metric_type: metric.type,
          inverse: !!metric.inverse,
        },
      ]),
    ),
    analyses: [
      {
        var_names: variations.map(v => v.name),
        var_ids: variations.map(v => v.id),
        weights: variations.map(v => v.weight / totalWeight),
        baseline_index: 0,
        dimension,
        stats_engine: engine,
        sequential_testing_enabled: !!input.sequential,
        difference_type: 'relative',
        alpha: input.alpha ?? 0.05,
      },
    ],
    query_results: metrics.map(metric => ({
      metrics: [metric.id],
      rows: metric.rows.map(row => {
        if (!variationIds.has(row.variation)) {
          throw new Error(
            `Metric "${metric.id}" has a row for unknown variation "${row.variation}".`,
          );
        }

        return {
          dimension: row.dimension ?? '',
          variation: row.variation,
          users: row.users,
          m0_count: row.users,
          m0_main_sum: row.sum,
          m0_main_sum_squares: row.sumSquares,
        };
      }),
    })),
  };
}

export function parseStatsResponse(response: { results: any[] }): MetricResult[] {
  return response.results.map(result => {
    const [analysis] = result.analyses;

    return {
      metricId: result.metric,
      error: analysis?.error ?? null,
      dimensions: (analysis?.dimensions ?? []).map((dimension: any) => ({
        dimension: dimension.dimension,
        srm: dimension.srm,
        variations: dimension.variations.map(
          (v: any): VariationResult => ({
            users: v.users,
            value: v.value,
            conversionRate: v.cr,
            uplift: v.expected ?? null,
            ci: v.ci ?? null,
            chanceToWin: v.chanceToWin ?? null,
            pValue: v.pValue ?? null,
            risk: v.risk ?? null,
          }),
        ),
      })),
    };
  });
}

export async function analyzeExperiment(
  input: ExperimentAnalysisInput,
  { url = process.env.STATS_URL, fetch = globalThis.fetch } = {},
): Promise<MetricResult[]> {
  if (!url) {
    throw new StatsEngineError('Stats engine is not configured: set STATS_URL.');
  }

  const payload = JSON.stringify(buildStatsRequest(input));
  let response: Response;

  try {
    response = await fetch(`${url.replace(/\/$/, '')}/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (e) {
    throw new StatsEngineError(`Stats engine is unreachable: ${(e as Error).message}`);
  }

  const body = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new StatsEngineError(
      `Stats engine returned ${response.status}: ${body.error ?? response.statusText}`,
    );
  }

  return parseStatsResponse(body);
}
