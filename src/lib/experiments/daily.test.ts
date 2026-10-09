import { describe, expect, test } from 'vitest';
import { buildDailySeries } from './daily';

const variations = [
  { key: 'control', name: 'Control' },
  { key: 'new-packages', name: 'New packages' },
];

const row = (day: string, variation: string, users: number, value: number) => ({
  day,
  variation,
  users,
  value,
});

const days = [
  row('2026-10-01', 'control', 0, 0),
  row('2026-10-01', 'new-packages', 0, 0),
  row('2026-10-02', 'control', 4, 1),
  row('2026-10-02', 'new-packages', 5, 2),
  row('2026-10-03', 'control', 10, 3),
  // a variation nobody was exposed to has no rows at all
];

describe('buildDailySeries', () => {
  test('one point per day, variations in the experiment order', () => {
    const series = buildDailySeries(variations, days, 'event');

    expect(series.days).toEqual(['2026-10-01', '2026-10-02', '2026-10-03']);
    expect(series.participants.map(s => s.key)).toEqual(['control', 'new-packages']);
    expect(series.participants[0].values).toEqual([0, 4, 10]);
  });

  test('a day without a row keeps the previous cumulative count', () => {
    const series = buildDailySeries(variations, days, 'event');

    expect(series.participants[1].values).toEqual([0, 5, 5]);
  });

  test('conversion is the share of participants, empty before anyone joined', () => {
    const series = buildDailySeries(variations, days, 'event');

    expect(series.metric[0].values).toEqual([null, 0.25, 0.3]);
    expect(series.metric[1].values).toEqual([null, 0.4, 0.4]);
  });

  test('a value metric is the mean per participant', () => {
    const series = buildDailySeries(variations, days, 'value');

    expect(series.metric[0].values).toEqual([null, 0.25, 0.3]);
    expect(series.kind).toBe('mean');
  });

  test('without a metric there is no metric series', () => {
    const series = buildDailySeries(variations, days, null);

    expect(series.metric).toEqual([]);
    expect(series.kind).toBeNull();
  });
});
