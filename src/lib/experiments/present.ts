// Shapes stored gbstats results for the experiment results card. No
// statistics are computed here: only naming, grouping and reading the
// engine's own numbers (interval, chance to win, SRM p-value).
import type { MetricDefinition } from './rules';
import type { DimensionResult, MetricResult, VariationResult } from './stats';

// GrowthBook's default: a split this unlikely means the assignment is broken.
export const SRM_THRESHOLD = 0.001;
// Chance to win needed to call a variation the leader.
const LEADER_THRESHOLD = 0.95;

export interface VariationView extends VariationResult {
  key: string;
  name: string;
  isControl: boolean;
  significant: boolean;
}

export interface StepView {
  id: string;
  name: string;
  variations: VariationView[];
}

export interface MetricView {
  id: string;
  name: string;
  role: 'primary' | 'secondary' | 'guardrail';
  kind: 'rate' | 'mean' | 'funnel';
  inverse: boolean;
  srm: number | null;
  error: string | null;
  variations: VariationView[];
  steps: StepView[];
  leader: string | null;
}

interface ExperimentForView {
  variations: { key: string; name: string }[];
  metrics: MetricDefinition[] | null;
}

export function hasSampleRatioMismatch(srm: number | null | undefined) {
  return srm != null && srm < SRM_THRESHOLD;
}

// gbstats' value for people without the attribute (see getExperimentExposures).
const UNKNOWN_DIMENSION = '(unknown)';

// The overall result, or the slice of one dimension value.
function sliceOf(
  result: MetricResult | undefined,
  dimension?: string,
): DimensionResult | undefined {
  if (!result) return undefined;
  return dimension === undefined
    ? result.dimensions[0]
    : result.dimensions.find(d => d.dimension === dimension);
}

// Dimension values present in the results, largest first, unknown last.
export function dimensionValues(results: MetricResult[]): string[] {
  const users = new Map<string, number>();

  for (const slice of results[0]?.dimensions ?? []) {
    users.set(
      slice.dimension,
      slice.variations.reduce((sum, v) => sum + (v.users ?? 0), 0),
    );
  }

  return [...users.keys()].sort((a, b) => {
    if (a === UNKNOWN_DIMENSION || b === UNKNOWN_DIMENSION) {
      return a === UNKNOWN_DIMENSION ? 1 : -1;
    }
    return (users.get(b) ?? 0) - (users.get(a) ?? 0);
  });
}

function variationViews(
  experiment: ExperimentForView,
  result: MetricResult | undefined,
  dimension?: string,
): VariationView[] {
  const engine = sliceOf(result, dimension)?.variations ?? [];

  // gbstats returns variations in the order they were sent: the experiment's.
  return experiment.variations.map((variation, i) => {
    const numbers = engine[i];
    const ci = numbers?.ci ?? null;

    return {
      ...numbers,
      key: variation.key,
      name: variation.name,
      isControl: i === 0,
      significant: i > 0 && !!ci && (ci[0] > 0 || ci[1] < 0),
    };
  });
}

function leaderOf(variations: VariationView[]) {
  const best = variations
    .filter(v => !v.isControl && v.chanceToWin != null)
    .sort((a, b) => (b.chanceToWin ?? 0) - (a.chanceToWin ?? 0))[0];

  return best && (best.chanceToWin ?? 0) >= LEADER_THRESHOLD ? best.key : null;
}

export function buildMetricViews(
  experiment: ExperimentForView,
  results: MetricResult[],
  dimension?: string,
): MetricView[] {
  const definitions = experiment.metrics ?? [];
  const byMetric = new Map<string, MetricResult[]>();

  // Funnel steps arrive as "<funnel id>:<step number>".
  for (const result of results) {
    const id = result.metricId.split(':')[0];
    byMetric.set(id, [...(byMetric.get(id) ?? []), result]);
  }

  const order = [
    ...definitions.map(d => d.id).filter(id => byMetric.has(id)),
    ...[...byMetric.keys()].filter(id => !definitions.some(d => d.id === id)),
  ];

  return order.map(id => {
    const definition = definitions.find(d => d.id === id);
    const parts = byMetric.get(id) ?? [];
    const base = {
      id,
      name: definition?.name ?? id,
      role: definition?.role ?? 'secondary',
      inverse: !!definition?.inverse,
      error: parts.find(p => p.error)?.error ?? null,
      srm: sliceOf(parts[0], dimension)?.srm ?? null,
    };

    // Step ids ("<id>:<n>") identify a funnel even if the definition is missing,
    // e.g. while the page still holds an older copy of the experiment.
    if (definition?.type === 'funnel' || parts.some(p => p.metricId.includes(':'))) {
      const stepNames = definition?.type === 'funnel' ? definition.steps : [];
      const steps = parts
        .map(part => ({ part, index: Number(part.metricId.split(':')[1]) }))
        .sort((a, b) => a.index - b.index)
        .map(({ part, index }) => ({
          id: part.metricId,
          name: stepNames[index - 1]?.value ?? String(index),
          variations: variationViews(experiment, part, dimension),
        }));
      const last = steps[steps.length - 1]?.variations ?? [];

      return { ...base, kind: 'funnel', steps, variations: last, leader: leaderOf(last) };
    }

    const variations = variationViews(experiment, parts[0], dimension);

    return {
      ...base,
      kind: definition?.type === 'value' ? 'mean' : 'rate',
      steps: [],
      variations,
      leader: leaderOf(variations),
    };
  });
}
