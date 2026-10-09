export interface DailySeries {
  days: string[];
  kind: 'rate' | 'mean' | null;
  participants: { key: string; name: string; values: number[] }[];
  metric: { key: string; name: string; values: (number | null)[] }[];
}

export function buildDailySeries(
  _variations: { key: string; name: string }[],
  _rows: { day: string; variation: string; users: number; value: number }[],
  _metricType: string | null,
): DailySeries {
  return { days: [], kind: null, participants: [], metric: [] };
}
