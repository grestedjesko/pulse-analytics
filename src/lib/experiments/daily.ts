// Shapes the cumulative daily rows of an experiment (getExperimentDaily) into
// chart series. Only ratios of the stored counts: no statistics here.

export interface DailySeries {
  days: string[];
  kind: 'rate' | 'mean' | null;
  participants: { key: string; name: string; values: number[] }[];
  metric: { key: string; name: string; values: (number | null)[] }[];
}

interface DailyRow {
  day: string;
  variation: string;
  users: number;
  value: number;
}

export function buildDailySeries(
  variations: { key: string; name: string }[],
  rows: DailyRow[],
  metricType: string | null,
): DailySeries {
  const days = [...new Set(rows.map(row => row.day))].sort();
  const byKey = new Map(rows.map(row => [`${row.day}/${row.variation}`, row]));

  // Counts are cumulative, so a missing day repeats the previous one.
  const cumulative = variations.map(variation => {
    let last = { users: 0, value: 0 };

    return days.map(day => {
      const row = byKey.get(`${day}/${variation.key}`);
      last = row ? { users: row.users, value: row.value } : last;
      return last;
    });
  });

  const participants = variations.map((variation, i) => ({
    key: variation.key,
    name: variation.name,
    values: cumulative[i].map(point => point.users),
  }));

  if (!metricType) {
    return { days, kind: null, participants, metric: [] };
  }

  const metric = variations.map((variation, i) => ({
    key: variation.key,
    name: variation.name,
    values: cumulative[i].map(point => (point.users ? point.value / point.users : null)),
  }));

  return { days, kind: metricType === 'value' ? 'mean' : 'rate', participants, metric };
}
