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

interface ExperimentRow extends ExperimentDefinition {
  endedAt: Date | null;
}

interface FlagRow {
  key: string;
  enabled: boolean;
  defaultValue: unknown;
  rollout: FlagDefinition['rollout'];
  experiments: ExperimentRow[];
}

// The experiment that currently decides what a flag serves: the active one
// (running or paused), otherwise the latest completed one that has a winner.
function governingExperiment(experiments: ExperimentRow[]): ExperimentDefinition | null {
  const active = experiments.find(e => e.status === 'running' || e.status === 'paused');

  const winner = experiments
    .filter(e => e.status === 'completed' && e.winner)
    .sort((a, b) => (b.endedAt?.getTime() ?? 0) - (a.endedAt?.getTime() ?? 0))[0];

  const chosen = active ?? winner;

  if (!chosen) return null;

  const { key, name, status, phase, coverage, winner: winnerKey, variations } = chosen;

  return { key, name, status, phase, coverage, winner: winnerKey, variations };
}

export function toFlagDefinitions(flags: FlagRow[]): FlagDefinition[] {
  return flags.map(({ key, enabled, defaultValue, rollout, experiments }) => ({
    key,
    enabled,
    defaultValue,
    rollout,
    experiment: governingExperiment(experiments),
  }));
}
