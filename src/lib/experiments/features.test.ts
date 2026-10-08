import { GrowthBook, GrowthBookClient } from '@growthbook/growthbook';
import { describe, expect, test, vi } from 'vitest';
import { buildFeaturePayload, type FlagDefinition, toFlagDefinitions } from './features';

// The payload is checked with the official GrowthBook SDK, the same code the
// miniapp and the PIKME backend run, rather than against our own reading of
// the format.

const USERS = 10_000;

const experiment = {
  key: 'topup-packages',
  name: 'Top-up packages',
  status: 'running' as const,
  phase: 0,
  coverage: 1,
  winner: null,
  variations: [
    { key: 'control', name: 'Control', value: 'old', weight: 50 },
    { key: 'new-packages', name: 'New packages', value: 'new', weight: 50 },
  ],
};

const flag: FlagDefinition = {
  key: 'topup-packages',
  enabled: true,
  defaultValue: 'old',
  experiment,
};

function client(flags: FlagDefinition[]) {
  return new GrowthBookClient().initSync({ payload: buildFeaturePayload(flags) });
}

function distribution(flags: FlagDefinition[], key: string) {
  const gb = client(flags);
  const counts: Record<string, number> = {};
  let inExperiment = 0;

  for (let i = 0; i < USERS; i++) {
    const result = gb.evalFeature(key, { attributes: { id: `user-${i}` } });
    const value = String(result.value);
    counts[value] = (counts[value] || 0) + 1;
    if (result.experimentResult?.inExperiment) inExperiment++;
  }

  return { counts, inExperiment };
}

describe('buildFeaturePayload with the official GrowthBook SDK', () => {
  test('splits a running experiment by weight', () => {
    const { counts, inExperiment } = distribution([flag], 'topup-packages');

    expect(inExperiment).toBe(USERS);
    expect(counts.old / USERS).toBeCloseTo(0.5, 1);
    expect(counts.new / USERS).toBeCloseTo(0.5, 1);
  });

  test('respects unequal weights', () => {
    const weighted = {
      ...flag,
      experiment: {
        ...experiment,
        variations: [
          { ...experiment.variations[0], weight: 20 },
          { ...experiment.variations[1], weight: 80 },
        ],
      },
    };

    const { counts } = distribution([weighted], 'topup-packages');

    expect(counts.old / USERS).toBeCloseTo(0.2, 1);
    expect(counts.new / USERS).toBeCloseTo(0.8, 1);
  });

  test('gives the same person the same variation every time', () => {
    const gb = client([flag]);
    const first = gb.evalFeature('topup-packages', { attributes: { id: 'user-42' } }).value;

    for (let i = 0; i < 20; i++) {
      expect(gb.evalFeature('topup-packages', { attributes: { id: 'user-42' } }).value).toBe(first);
    }
  });

  test('only enrolls the covered share of people', () => {
    const halfCovered = { ...flag, experiment: { ...experiment, coverage: 0.5 } };

    const { inExperiment } = distribution([halfCovered], 'topup-packages');

    expect(inExperiment / USERS).toBeCloseTo(0.5, 1);
  });

  test.each(['draft', 'paused'] as const)('a %s experiment enrolls nobody', status => {
    const notRunning = { ...flag, experiment: { ...experiment, status } };

    const { counts, inExperiment } = distribution([notRunning], 'topup-packages');

    expect(inExperiment).toBe(0);
    expect(counts).toEqual({ old: USERS });
  });

  test('a completed experiment serves the winner to everyone', () => {
    const completed = {
      ...flag,
      experiment: { ...experiment, status: 'completed' as const, winner: 'new-packages' },
    };

    const { counts, inExperiment } = distribution([completed], 'topup-packages');

    expect(inExperiment).toBe(0);
    expect(counts).toEqual({ new: USERS });
  });

  test('a completed experiment without a winner falls back to the default', () => {
    const rolledBack = { ...flag, experiment: { ...experiment, status: 'completed' as const } };

    expect(distribution([rolledBack], 'topup-packages').counts).toEqual({ old: USERS });
  });

  test('a disabled flag serves its default even with a running experiment', () => {
    const disabled = { ...flag, enabled: false };

    const { counts, inExperiment } = distribution([disabled], 'topup-packages');

    expect(inExperiment).toBe(0);
    expect(counts).toEqual({ old: USERS });
  });

  test('a rollout turns a boolean flag on for the given share of people', () => {
    const rollout: FlagDefinition = {
      key: 'new-onboarding',
      enabled: true,
      defaultValue: false,
      rollout: { value: true, percent: 30 },
    };

    const { counts } = distribution([rollout], 'new-onboarding');

    expect(counts.true / USERS).toBeCloseTo(0.3, 1);
  });

  test('people without an id are not enrolled', () => {
    const result = client([flag]).evalFeature('topup-packages', { attributes: {} });

    expect(result.value).toBe('old');
    expect(result.experimentResult?.inExperiment).not.toBe(true);
  });

  test('the browser SDK reports the exposure with experiment and variation keys', async () => {
    const trackingCallback = vi.fn();
    const gb = new GrowthBook({ attributes: { id: 'user-7' }, trackingCallback });
    await gb.setPayload(buildFeaturePayload([flag]));

    const value = gb.getFeatureValue('topup-packages', 'old');

    expect(trackingCallback).toHaveBeenCalledTimes(1);
    const [exp, result] = trackingCallback.mock.calls[0];
    expect(exp.key).toBe('topup-packages');
    expect(['control', 'new-packages']).toContain(result.key);
    expect(result.value).toBe(value);
  });
});

describe('buildFeaturePayload', () => {
  test('lists every flag by key with its default value', () => {
    const payload = buildFeaturePayload([
      flag,
      { key: 'kill-switch', enabled: true, defaultValue: true },
    ]);

    expect(Object.keys(payload.features)).toEqual(['topup-packages', 'kill-switch']);
    expect(payload.features['kill-switch']).toEqual({ defaultValue: true, rules: [] });
  });

  test('hashes by the id attribute with a per-experiment seed', () => {
    const [rule] = buildFeaturePayload([flag]).features['topup-packages'].rules;

    expect(rule).toMatchObject({
      key: 'topup-packages',
      hashAttribute: 'id',
      hashVersion: 2,
      seed: 'topup-packages',
      phase: '0',
      weights: [0.5, 0.5],
      meta: [
        { key: 'control', name: 'Control' },
        { key: 'new-packages', name: 'New packages' },
      ],
    });
  });
});

describe('toFlagDefinitions', () => {
  type ExperimentRow = Parameters<typeof toFlagDefinitions>[0][number]['experiments'][number];

  const row = (overrides: Partial<ExperimentRow>): ExperimentRow => ({
    ...experiment,
    endedAt: null,
    ...overrides,
  });

  const flagRow = (experiments: ExperimentRow[]) => ({
    key: 'topup-packages',
    enabled: true,
    defaultValue: 'old',
    rollout: null,
    experiments,
  });

  test('uses the running experiment of a flag', () => {
    const [definition] = toFlagDefinitions([
      flagRow([row({ key: 'old-test', status: 'completed', winner: 'control' }), row({})]),
    ]);

    expect(definition.experiment?.key).toBe('topup-packages');
    expect(definition.experiment?.status).toBe('running');
  });

  test('keeps a paused experiment so nobody is enrolled meanwhile', () => {
    const [definition] = toFlagDefinitions([flagRow([row({ status: 'paused' })])]);

    expect(definition.experiment?.status).toBe('paused');
  });

  test('falls back to the most recently completed experiment with a winner', () => {
    const [definition] = toFlagDefinitions([
      flagRow([
        row({
          key: 'first',
          status: 'completed',
          winner: 'control',
          endedAt: new Date('2026-09-01'),
        }),
        row({
          key: 'second',
          status: 'completed',
          winner: 'new-packages',
          endedAt: new Date('2026-10-01'),
        }),
        row({
          key: 'rolled-back',
          status: 'completed',
          winner: null,
          endedAt: new Date('2026-10-05'),
        }),
      ]),
    ]);

    expect(definition.experiment?.key).toBe('second');
  });

  test('ignores drafts', () => {
    const [definition] = toFlagDefinitions([flagRow([row({ status: 'draft' })])]);

    expect(definition.experiment).toBeNull();
  });

  test('passes flag settings through', () => {
    const [definition] = toFlagDefinitions([
      { ...flagRow([]), enabled: false, rollout: { value: 'new', percent: 10 } },
    ]);

    expect(definition).toEqual({
      key: 'topup-packages',
      enabled: false,
      defaultValue: 'old',
      rollout: { value: 'new', percent: 10 },
      experiment: null,
    });
  });
});
