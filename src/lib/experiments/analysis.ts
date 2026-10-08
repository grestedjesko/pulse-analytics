import { getExperimentExposures } from '@/queries/sql/experiments/getExperimentExposures';
import { getMetricAggregates } from '@/queries/sql/experiments/getMetricAggregates';
import type { ExperimentDimension, MetricDefinition } from './rules';
import { analyzeExperiment, type MetricInput, type MetricResult } from './stats';

export class ExperimentNotStartedError extends Error {
  constructor() {
    super('The experiment has not started yet.');
    this.name = 'ExperimentNotStartedError';
  }
}

interface ExperimentToAnalyze {
  websiteId: string;
  key: string;
  startedAt: Date | null;
  endedAt: Date | null;
  variations: { key: string; name: string; weight: number }[];
  metrics: MetricDefinition[] | null;
}

export interface ExperimentSnapshotData {
  startDate: Date;
  endDate: Date;
  dimension: ExperimentDimension | null;
  exposures: Awaited<ReturnType<typeof getExperimentExposures>>;
  results: MetricResult[];
}

// gbstats metrics for one experiment metric. A funnel becomes one binomial
// metric per step ("<id>:<step>"), so each step gets its own lift and interval.
async function metricInputs(
  experiment: ExperimentToAnalyze,
  metric: MetricDefinition,
  startDate: Date,
  endDate: Date,
  dimension?: ExperimentDimension,
): Promise<MetricInput[]> {
  const series = await getMetricAggregates(
    experiment.websiteId,
    experiment.key,
    metric,
    startDate,
    endDate,
    dimension,
  );

  const type = metric.type === 'value' ? 'count' : 'binomial';

  if (metric.type === 'funnel') {
    return series.map((rows, i) => ({
      id: `${metric.id}:${i + 1}`,
      name: `${metric.name}: ${metric.steps[i].value}`,
      type,
      inverse: metric.inverse,
      rows,
    }));
  }

  return [{ id: metric.id, name: metric.name, type, inverse: metric.inverse, rows: series[0] }];
}

// Overall results, or with a dimension the results of every dimension value
// (gbstats analyzes each value separately, with its own SRM check).
export async function analyzeExperimentRun(
  experiment: ExperimentToAnalyze,
  now = new Date(),
  dimension?: ExperimentDimension,
): Promise<ExperimentSnapshotData> {
  if (!experiment.startedAt) {
    throw new ExperimentNotStartedError();
  }

  const startDate = experiment.startedAt;
  const endDate = experiment.endedAt ?? now;

  const exposures = await getExperimentExposures(
    experiment.websiteId,
    experiment.key,
    startDate,
    endDate,
  );

  const participants = Object.values(exposures.variations).reduce((sum, n) => sum + n, 0);
  const metrics = experiment.metrics ?? [];

  if (!participants || !metrics.length) {
    return { startDate, endDate, dimension: dimension ?? null, exposures, results: [] };
  }

  const inputs = (
    await Promise.all(
      metrics.map(metric => metricInputs(experiment, metric, startDate, endDate, dimension)),
    )
  ).flat();

  const results = await analyzeExperiment({
    variations: experiment.variations.map(({ key, name, weight }) => ({ id: key, name, weight })),
    metrics: inputs,
    dimension,
  });

  return { startDate, endDate, dimension: dimension ?? null, exposures, results };
}
