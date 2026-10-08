import { describe, expect, test } from 'vitest';
import {
  assertExperimentEditable,
  ExperimentRuleError,
  experimentInputSchema,
  flagInputSchema,
  metricSchema,
  transitionExperiment,
} from './rules';

const variations = [
  { key: 'control', name: 'Control', value: 'old', weight: 50 },
  { key: 'new-packages', name: 'New packages', value: 'new', weight: 50 },
];

const draft = {
  key: 'topup-packages',
  status: 'draft' as const,
  coverage: 1,
  variations,
  winner: null,
  startedAt: null,
  endedAt: null,
};

const NOW = new Date('2026-10-08T12:00:00.000Z');

describe('flagInputSchema', () => {
  test('accepts a lowercase key with dashes and underscores', () => {
    expect(
      flagInputSchema.safeParse({ key: 'new_onboarding-2', defaultValue: false }).success,
    ).toBe(true);
  });

  test.each(['', 'New', 'has space', '-leading', 'a'.repeat(101)])('rejects key %j', key => {
    expect(flagInputSchema.safeParse({ key, defaultValue: false }).success).toBe(false);
  });

  test('rejects a rollout outside 0..100 percent', () => {
    const result = flagInputSchema.safeParse({
      key: 'flag',
      defaultValue: false,
      rollout: { value: true, percent: 101 },
    });

    expect(result.success).toBe(false);
  });
});

describe('experimentInputSchema', () => {
  const base = { key: 'topup-packages', name: 'Top-up', coverage: 1, variations };

  test('accepts two weighted variations', () => {
    expect(experimentInputSchema.safeParse(base).success).toBe(true);
  });

  test('requires at least two variations', () => {
    expect(experimentInputSchema.safeParse({ ...base, variations: [variations[0]] }).success).toBe(
      false,
    );
  });

  test('requires unique variation keys', () => {
    const duplicate = [variations[0], { ...variations[1], key: 'control' }];

    expect(experimentInputSchema.safeParse({ ...base, variations: duplicate }).success).toBe(false);
  });

  test('requires positive weights', () => {
    const zero = [variations[0], { ...variations[1], weight: 0 }];

    expect(experimentInputSchema.safeParse({ ...base, variations: zero }).success).toBe(false);
  });

  test.each([0, 1.5])('rejects coverage %s', coverage => {
    expect(experimentInputSchema.safeParse({ ...base, coverage }).success).toBe(false);
  });
});

describe('transitionExperiment', () => {
  test('starting a draft records the start time', () => {
    expect(transitionExperiment(draft, 'running', NOW)).toEqual({
      status: 'running',
      startedAt: NOW,
    });
  });

  test('resuming a paused experiment keeps the original start time', () => {
    const paused = { ...draft, status: 'paused' as const, startedAt: new Date('2026-10-01') };

    expect(transitionExperiment(paused, 'running', NOW)).toEqual({ status: 'running' });
  });

  test('pausing a running experiment', () => {
    expect(transitionExperiment({ ...draft, status: 'running' }, 'paused', NOW)).toEqual({
      status: 'paused',
    });
  });

  test('completing records the end time and the winner', () => {
    const running = { ...draft, status: 'running' as const };

    expect(transitionExperiment(running, 'completed', NOW, 'new-packages')).toEqual({
      status: 'completed',
      endedAt: NOW,
      winner: 'new-packages',
    });
  });

  test('completing without a winner rolls back to the default', () => {
    const running = { ...draft, status: 'running' as const };

    expect(transitionExperiment(running, 'completed', NOW)).toEqual({
      status: 'completed',
      endedAt: NOW,
      winner: null,
    });
  });

  test('the winner must be one of the variations', () => {
    const running = { ...draft, status: 'running' as const };

    expect(() => transitionExperiment(running, 'completed', NOW, 'ghost')).toThrow(
      ExperimentRuleError,
    );
  });

  test.each([
    ['draft', 'paused'],
    ['draft', 'completed'],
    ['completed', 'running'],
    ['completed', 'paused'],
    ['running', 'draft'],
    ['running', 'running'],
  ] as const)('%s -> %s is not allowed', (from, to) => {
    expect(() => transitionExperiment({ ...draft, status: from }, to, NOW)).toThrow(
      ExperimentRuleError,
    );
  });
});

describe('assertExperimentEditable', () => {
  test('a draft can change anything', () => {
    expect(() =>
      assertExperimentEditable(draft, { key: 'other', coverage: 0.5, variations: [] }),
    ).not.toThrow();
  });

  test('a started experiment can still be renamed', () => {
    const running = { ...draft, status: 'running' as const };

    expect(() =>
      assertExperimentEditable(running, { name: 'Renamed', hypothesis: 'Better' }),
    ).not.toThrow();
  });

  test.each([
    ['key', { key: 'other' }],
    ['coverage', { coverage: 0.5 }],
    ['variations', { variations: [variations[0], { ...variations[1], weight: 80 }] }],
    ['flag', { flagId: 'another-flag' }],
  ])('a started experiment cannot change its %s', (_, change) => {
    const running = { ...draft, status: 'running' as const, flagId: 'flag-1' };

    expect(() => assertExperimentEditable(running, change)).toThrow(ExperimentRuleError);
  });

  test('sending unchanged assignment fields to a started experiment is fine', () => {
    const running = { ...draft, status: 'running' as const };

    expect(() =>
      assertExperimentEditable(running, {
        key: draft.key,
        coverage: draft.coverage,
        variations: structuredClone(variations),
      }),
    ).not.toThrow();
  });
});

describe('metricSchema', () => {
  test.each([
    { id: 'paid', name: 'Paid', type: 'event', event: 'payment_completed' },
    { id: 'opened', name: 'Opened top-up', type: 'path', path: '/topup' },
    {
      id: 'revenue',
      name: 'Revenue',
      type: 'value',
      event: 'payment_completed',
      property: 'amount',
    },
    {
      id: 'checkout',
      name: 'Checkout',
      type: 'funnel',
      steps: [
        { type: 'event', value: 'purchase_modal_opened' },
        { type: 'event', value: 'packet_selected' },
        { type: 'event', value: 'payment_completed' },
      ],
    },
  ])('accepts a $type metric', metric => {
    expect(metricSchema.safeParse(metric).success).toBe(true);
  });

  test('defaults the role to secondary', () => {
    const metric = metricSchema.parse({ id: 'paid', name: 'Paid', type: 'event', event: 'x' });

    expect(metric.role).toBe('secondary');
  });

  test('requires the field that defines the metric', () => {
    expect(metricSchema.safeParse({ id: 'paid', name: 'Paid', type: 'event' }).success).toBe(false);
    expect(
      metricSchema.safeParse({ id: 'rev', name: 'Revenue', type: 'value', event: 'x' }).success,
    ).toBe(false);
  });

  test('a funnel needs at least two steps', () => {
    const oneStep = {
      id: 'f',
      name: 'F',
      type: 'funnel',
      steps: [{ type: 'event', value: 'a' }],
    };

    expect(metricSchema.safeParse(oneStep).success).toBe(false);
  });

  test('event names fit the Umami event_name column', () => {
    const long = { id: 'paid', name: 'Paid', type: 'event', event: 'e'.repeat(51) };

    expect(metricSchema.safeParse(long).success).toBe(false);
  });
});

describe('experiment metrics', () => {
  const base = { key: 'topup-packages', name: 'Top-up', coverage: 1, variations };
  const paid = { id: 'paid', name: 'Paid', type: 'event', event: 'payment_completed' };

  test('an experiment can list its metrics', () => {
    expect(experimentInputSchema.safeParse({ ...base, metrics: [paid] }).success).toBe(true);
  });

  test('metric ids are unique within an experiment', () => {
    expect(experimentInputSchema.safeParse({ ...base, metrics: [paid, paid] }).success).toBe(false);
  });

  test('metrics can be added after the start', () => {
    const running = { ...draft, status: 'running' as const };

    expect(() => assertExperimentEditable(running, { metrics: [paid] })).not.toThrow();
  });
});
