import { describe, expect, test } from 'vitest';
import binomialResponse from './__fixtures__/stats-response.binomial.json';
import {
  buildMetricViews,
  dimensionValues,
  formatChance,
  formatUplift,
  hasSampleRatioMismatch,
  rolledOutBy,
  SRM_THRESHOLD,
  summarizeSnapshot,
} from './present';
import { parseStatsResponse } from './stats';

const variations = [
  { key: 'control', name: 'Control', value: 'old', weight: 50 },
  { key: 'new-packages', name: 'New packages', value: 'new', weight: 50 },
];

const paid = parseStatsResponse(binomialResponse)[0];

const funnelStep = (id: string, control: number, variant: number) => ({
  ...paid,
  metricId: id,
  dimensions: [
    {
      ...paid.dimensions[0],
      variations: [
        { ...paid.dimensions[0].variations[0], conversionRate: control },
        { ...paid.dimensions[0].variations[1], conversionRate: variant },
      ],
    },
  ],
});

describe('buildMetricViews', () => {
  test('shows each variation with its name and the engine numbers', () => {
    const [view] = buildMetricViews(
      {
        variations,
        metrics: [{ id: 'paid', name: 'Paid', type: 'event', role: 'primary' }],
      } as any,
      [paid],
    );

    expect(view).toMatchObject({ id: 'paid', name: 'Paid', role: 'primary', kind: 'rate' });
    expect(view.variations[0]).toMatchObject({ key: 'control', name: 'Control', isControl: true });
    expect(view.variations[1]).toMatchObject({
      key: 'new-packages',
      name: 'New packages',
      users: 128,
      isControl: false,
    });
    expect(view.variations[1].uplift).toBeCloseTo(-0.4265, 4);
  });

  test('a variation is significant when its interval excludes zero', () => {
    const [view] = buildMetricViews(
      {
        variations,
        metrics: [{ id: 'paid', name: 'Paid', type: 'event', role: 'primary' }],
      } as any,
      [paid],
    );

    expect(view.variations[1].significant).toBe(true);
    expect(view.variations[0].significant).toBe(false);
  });

  test('the leader is the variation most likely to win, only when it is confident', () => {
    const confident = structuredClone(paid);
    confident.dimensions[0].variations[1].chanceToWin = 0.97;

    const [losing] = buildMetricViews({ variations, metrics: [] } as any, [paid]);
    const [winning] = buildMetricViews({ variations, metrics: [] } as any, [confident]);

    expect(losing.leader).toBeNull();
    expect(winning.leader).toBe('new-packages');
  });

  test('value metrics are shown as a mean per participant', () => {
    const [view] = buildMetricViews(
      {
        variations,
        metrics: [{ id: 'paid', name: 'Revenue', type: 'value', role: 'secondary' }],
      } as any,
      [paid],
    );

    expect(view.kind).toBe('mean');
  });

  test('funnel steps are grouped under their funnel in step order', () => {
    const [view] = buildMetricViews(
      {
        variations,
        metrics: [
          {
            id: 'checkout',
            name: 'Checkout',
            type: 'funnel',
            role: 'secondary',
            steps: [
              { type: 'event', value: 'modal_opened' },
              { type: 'event', value: 'paid' },
            ],
          },
        ],
      } as any,
      [funnelStep('checkout:1', 0.6, 0.5), funnelStep('checkout:2', 0.3, 0.2)],
    );

    expect(view.kind).toBe('funnel');
    expect(view.steps.map(s => s.name)).toEqual(['modal_opened', 'paid']);
    expect(view.steps.map(s => s.variations.map(v => v.conversionRate))).toEqual([
      [0.6, 0.5],
      [0.3, 0.2],
    ]);
  });

  test('funnel steps stay grouped even when the metric definition is missing', () => {
    // e.g. the page still holds an older copy of the experiment
    const [view] = buildMetricViews({ variations, metrics: [] } as any, [
      funnelStep('checkout:2', 0.3, 0.2),
      funnelStep('checkout:1', 0.6, 0.5),
    ]);

    expect(view.kind).toBe('funnel');
    expect(view.steps.map(s => s.name)).toEqual(['1', '2']);
    expect(view.variations.map(v => v.conversionRate)).toEqual([0.3, 0.2]);
  });

  test('a metric the engine could not analyze keeps its error', () => {
    const failed = { ...paid, error: 'boom' };

    const [view] = buildMetricViews({ variations, metrics: [] } as any, [failed]);

    expect(view.error).toBe('boom');
  });
});

// The same metric broken down by platform: one gbstats dimension per value.
const slice = (dimension: string, users: number, srm: number) => ({
  ...paid.dimensions[0],
  dimension,
  srm,
  variations: paid.dimensions[0].variations.map(v => ({ ...v, users })),
});

const byPlatform = {
  ...paid,
  dimensions: [slice('Android', 40, 0.5), slice('iOS', 90, 0.0001), slice('(unknown)', 3, 0.9)],
};

describe('results by dimension', () => {
  const experiment = {
    variations,
    metrics: [{ id: 'paid', name: 'Paid', type: 'event', role: 'primary' }],
  } as any;

  test('lists the dimension values, largest first and unknown last', () => {
    expect(dimensionValues([byPlatform])).toEqual(['iOS', 'Android', '(unknown)']);
  });

  test('shows the numbers and the SRM check of one dimension value', () => {
    const [view] = buildMetricViews(experiment, [byPlatform], 'iOS');

    expect(view.variations[0].users).toBe(90);
    expect(view.srm).toBe(0.0001);
  });

  test('a value missing from a metric shows no numbers', () => {
    const [view] = buildMetricViews(experiment, [byPlatform], 'KZ');

    expect(view.variations[1].users).toBeUndefined();
    expect(view.srm).toBeNull();
  });
});

describe('hasSampleRatioMismatch', () => {
  test('uses the GrowthBook threshold', () => {
    expect(SRM_THRESHOLD).toBe(0.001);
    expect(hasSampleRatioMismatch(0.0005)).toBe(true);
    expect(hasSampleRatioMismatch(0.115)).toBe(false);
    expect(hasSampleRatioMismatch(null)).toBe(false);
  });
});

describe('formatChance', () => {
  test('never claims certainty', () => {
    expect([null, 0.0001, 0.5, 0.9999].map(formatChance)).toEqual([
      '—',
      '< 0.1%',
      '50.0%',
      '> 99.9%',
    ]);
  });
});

describe('rolledOutBy', () => {
  const finished = { name: 'Packs', status: 'completed', winner: 'new-packages', variations };
  const flag = { rollout: { value: 'new', percent: 100 }, experiments: [finished] };

  test('finds the experiment whose winner is served to everyone', () => {
    expect(rolledOutBy(flag)).toBe(finished);
  });

  test('ignores rollouts set by hand and experiments without a winner', () => {
    expect(rolledOutBy({ ...flag, rollout: { value: 'new', percent: 10 } })).toBeUndefined();
    expect(rolledOutBy({ ...flag, rollout: { value: 'old', percent: 100 } })).toBeUndefined();
    expect(rolledOutBy({ ...flag, experiments: [{ ...finished, winner: null }] })).toBeUndefined();
  });
});

describe('formatUplift', () => {
  test('signs the change and has a dash for none', () => {
    expect([null, 0, 0.1234, -0.09].map(formatUplift)).toEqual(['—', '0.0%', '+12.3%', '-9.0%']);
  });
});

describe('summarizeSnapshot', () => {
  const experiment = {
    variations: [
      { key: 'control', name: 'Control' },
      { key: 'b', name: 'B' },
      { key: 'c', name: '' },
    ],
    metrics: [{ id: 'paid', name: 'Paid', type: 'event', role: 'primary', event: 'paid' }],
  } as unknown as Parameters<typeof summarizeSnapshot>[0];
  const snapshot = (chances: number[]) => ({
    exposures: { variations: { control: 100, b: 90, c: 110 } },
    results: [
      {
        metricId: 'paid',
        error: null,
        dimensions: [
          {
            dimension: '',
            srm: 0.5,
            variations: [{}, ...chances.map(chanceToWin => ({ chanceToWin, uplift: 0.1 }))],
          },
        ],
      },
    ],
  });

  test('takes the challenger closest to winning', () => {
    expect(summarizeSnapshot(experiment, snapshot([0.4, 0.97]))).toEqual({
      participants: 300,
      best: { name: 'c', uplift: 0.1, chanceToWin: 0.97, leads: true },
    });
    expect(summarizeSnapshot(experiment, snapshot([0.4, 0.2]))?.best).toMatchObject({
      name: 'B',
      leads: false,
    });
  });

  test('without a snapshot or without results there is nothing to say', () => {
    expect(summarizeSnapshot(experiment, undefined)).toBeNull();
    expect(summarizeSnapshot(experiment, { exposures: { variations: {} }, results: [] })).toEqual({
      participants: 0,
      best: null,
    });
  });
});
