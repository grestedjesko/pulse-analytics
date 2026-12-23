// Builds the payload served at /api/features/<clientKey> in the format the
// official GrowthBook SDKs consume, so assignment and hashing are done by the
// SDK itself (same in the browser and in the Python backend).

export type ExperimentStatus = 'draft' | 'running' | 'paused' | 'completed';

export interface VariationDefinition {
  key: string;
  name: string;
  value: unknown;
  weight: number;
}

export interface ExperimentDefinition {
  key: string;
  name: string;
  status: ExperimentStatus;
  phase: number;
  // Share of people enrolled, 0..1.
  coverage: number;
  variations: VariationDefinition[];
}

export interface FlagDefinition {
  key: string;
  enabled: boolean;
  defaultValue: unknown;
  rollout?: { value: unknown; percent: number } | null;
  experiment?: ExperimentDefinition | null;
}

function experimentRule(experiment: ExperimentDefinition) {
  const { key, name, variations, coverage, phase, status } = experiment;

  if (status !== 'running') return null;

  const total = variations.reduce((sum, v) => sum + v.weight, 0);

  return {
    id: `experiment:${key}`,
    key,
    name,
    variations: variations.map(v => v.value),
    weights: variations.map(v => v.weight / total),
    meta: variations.map(v => ({ key: v.key, name: v.name })),
    coverage,
    hashAttribute: 'id',
    hashVersion: 2,
    seed: key,
    phase: String(phase),
  };
}

function rolloutRule(key: string, rollout: FlagDefinition['rollout']) {
  if (!rollout) return null;

  // With a coverage the SDK skips people without an id; 100% means everyone.
  if (rollout.percent >= 100) {
    return { id: `rollout:${key}`, force: rollout.value };
  }

  return {
    id: `rollout:${key}`,
    force: rollout.value,
    coverage: rollout.percent / 100,
    hashAttribute: 'id',
    hashVersion: 2,
    seed: key,
  };
}

export function buildFeaturePayload(flags: FlagDefinition[]) {
  return {
    features: Object.fromEntries(
      flags.map(flag => [
        flag.key,
        {
          defaultValue: flag.defaultValue,
          rules: flag.enabled
            ? [
                flag.experiment && experimentRule(flag.experiment),
                rolloutRule(flag.key, flag.rollout),
              ].filter(Boolean)
            : [],
        },
      ]),
    ),
    dateUpdated: new Date().toISOString(),
  };
}

interface FlagRow {
  key: string;
  enabled: boolean;
  defaultValue: unknown;
  rollout: FlagDefinition['rollout'];
  experiments: ExperimentDefinition[];
}

// Only a running or paused experiment decides what a flag serves. The winner of
// a completed one lives in the flag's own rollout (see completeExperiment), so
// the flag can be changed afterwards like any other.
function activeExperiment(experiments: ExperimentDefinition[]): ExperimentDefinition | null {
  const active = experiments.find(e => e.status === 'running' || e.status === 'paused');

  if (!active) return null;

  const { key, name, status, phase, coverage, variations } = active;

  return { key, name, status, phase, coverage, variations };
}

export function toFlagDefinitions(flags: FlagRow[]): FlagDefinition[] {
  return flags.map(({ key, enabled, defaultValue, rollout, experiments }) => ({
    key,
    enabled,
    defaultValue,
    rollout,
    experiment: activeExperiment(experiments),
  }));
}
