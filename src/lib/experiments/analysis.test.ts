import { beforeEach, describe, expect, test, vi } from 'vitest';
import { getExperimentExposures } from '@/queries/sql/experiments/getExperimentExposures';
import { getMetricAggregates } from '@/queries/sql/experiments/getMetricAggregates';
import { analyzeExperimentRun, ExperimentNotStartedError } from './analysis';
import { analyzeExperiment } from './stats';

vi.mock('@/queries/sql/experiments/getExperimentExposures', () => ({
  getExperimentExposures: vi.fn(),
}));

vi.mock('@/queries/sql/experiments/getMetricAggregates', () => ({
  getMetricAggregates: vi.fn(),
}));

vi.mock('./stats', () => ({ analyzeExperiment: vi.fn() }));

const exposuresMock = vi.mocked(getExperimentExposures);
const aggregatesMock = vi.mocked(getMetricAggregates);
const analyzeMock = vi.mocked(analyzeExperiment);

const NOW = new Date('2026-10-08T12:00:00Z');
const STARTED = new Date('2026-10-01T00:00:00Z');

const rows = (control: number, variant: number) => [
  { variation: 'control', users: 100, sum: control, sumSquares: control },
  { variation: 'new-packages', users: 100, sum: variant, sumSquares: variant },
];

const experiment = {
  websiteId: 'website-1',
  key: 'topup-packages',
  startedAt: STARTED,
  endedAt: null as Date | null,
  variations: [
    { key: 'control', name: 'Control', value: 'old', weight: 50 },
    { key: 'new-packages', name: 'New packages', value: 'new', weight: 50 },
  ],
  metrics: [
    { id: 'paid', name: 'Paid', role: 'primary', type: 'event', event: 'payment_completed' },
    {
      id: 'revenue',
      name: 'Revenue',
      role: 'secondary',
      type: 'value',
      event: 'payment_completed',
      property: 'amount',
    },
    {
      id: 'checkout',
      name: 'Checkout',
      role: 'secondary',
      type: 'funnel',
      steps: [
        { type: 'event', value: 'purchase_modal_opened' },
        { type: 'event', value: 'payment_completed' },
      ],
    },
  ],
};

beforeEach(() => {
  vi.resetAllMocks();
  exposuresMock.mockResolvedValue({
    variations: { control: 100, 'new-packages': 100 },
    multipleExposures: 3,
  });
  aggregatesMock.mockImplementation(async (_w, _k, metric) =>
    metric.type === 'funnel' ? [rows(60, 50), rows(30, 20)] : [rows(30, 20)],
  );
  analyzeMock.mockResolvedValue([{ metricId: 'paid', error: null, dimensions: [] }]);
});

describe('analyzeExperimentRun', () => {
  test('analyzes a running experiment from its start until now', async () => {
    const snapshot = await analyzeExperimentRun(experiment as any, NOW);

    expect(exposuresMock).toHaveBeenCalledWith('website-1', 'topup-packages', STARTED, NOW);
    expect(snapshot.startDate).toBe(STARTED);
    expect(snapshot.endDate).toBe(NOW);
  });

  test('stops the window at the end of a completed experiment', async () => {
    const ended = new Date('2026-10-05T00:00:00Z');

    const snapshot = await analyzeExperimentRun({ ...experiment, endedAt: ended } as any, NOW);

    expect(snapshot.endDate).toBe(ended);
    expect(aggregatesMock).toHaveBeenCalledWith(
      'website-1',
      'topup-packages',
      expect.anything(),
      STARTED,
      ended,
      undefined,
    );
  });

  test('sends every metric to the engine with the experiment weights', async () => {
    await analyzeExperimentRun(experiment as any, NOW);

    const [input] = analyzeMock.mock.calls[0];
    expect(input.variations).toEqual([
      { id: 'control', name: 'Control', weight: 50 },
      { id: 'new-packages', name: 'New packages', weight: 50 },
    ]);
    expect(input.metrics.map(m => [m.id, m.type])).toEqual([
      ['paid', 'binomial'],
      ['revenue', 'count'],
      ['checkout:1', 'binomial'],
      ['checkout:2', 'binomial'],
    ]);
    expect(input.metrics[3].rows).toEqual(rows(30, 20));
  });

  test('keeps the inverse flag of a metric', async () => {
    const withGuardrail = {
      ...experiment,
      metrics: [{ ...experiment.metrics[0], role: 'guardrail', inverse: true }],
    };

    await analyzeExperimentRun(withGuardrail as any, NOW);

    expect(analyzeMock.mock.calls[0][0].metrics[0].inverse).toBe(true);
  });

  test('returns exposures and engine results', async () => {
    const snapshot = await analyzeExperimentRun(experiment as any, NOW);

    expect(snapshot.exposures).toEqual({
      variations: { control: 100, 'new-packages': 100 },
      multipleExposures: 3,
    });
    expect(snapshot.results).toEqual([{ metricId: 'paid', error: null, dimensions: [] }]);
  });

  test('skips the engine while nobody has been exposed', async () => {
    exposuresMock.mockResolvedValue({ variations: {}, multipleExposures: 0 });

    const snapshot = await analyzeExperimentRun(experiment as any, NOW);

    expect(analyzeMock).not.toHaveBeenCalled();
    expect(snapshot.results).toEqual([]);
  });

  test('skips the engine when the experiment has no metrics', async () => {
    const snapshot = await analyzeExperimentRun({ ...experiment, metrics: null } as any, NOW);

    expect(analyzeMock).not.toHaveBeenCalled();
    expect(snapshot.results).toEqual([]);
  });

  test('breaks every metric down by a dimension', async () => {
    const snapshot = await analyzeExperimentRun(experiment as any, NOW, 'os');

    expect(aggregatesMock.mock.calls.map(call => call[5])).toEqual(['os', 'os', 'os']);
    expect(analyzeMock.mock.calls[0][0].dimension).toBe('os');
    expect(snapshot.dimension).toBe('os');
  });

  test('without a dimension the results are overall', async () => {
    const snapshot = await analyzeExperimentRun(experiment as any, NOW);

    expect(analyzeMock.mock.calls[0][0].dimension).toBeUndefined();
    expect(snapshot.dimension).toBeNull();
  });

  test('refuses an experiment that has not started', async () => {
    await expect(
      analyzeExperimentRun({ ...experiment, startedAt: null } as any, NOW),
    ).rejects.toThrow(ExperimentNotStartedError);
  });
});
