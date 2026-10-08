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
  winner: string | null;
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
  const { key, name, variations, coverage, phase, status, winner } = experiment;

  if (status === 'running') {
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

  const winning = status === 'completed' && variations.find(v => v.key === winner);

  return winning ? { id: `winner:${key}`, force: winning.value } : null;
}

function rolloutRule(key: string, rollout: FlagDefinition['rollout']) {
  if (!rollout) return null;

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
