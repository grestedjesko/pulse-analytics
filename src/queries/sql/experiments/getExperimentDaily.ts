import type { MetricDefinition } from '@/lib/experiments/rules';

export interface DailyRow {
  // Local day (YYYY-MM-DD) in the requested time zone.
  day: string;
  variation: string;
  // Participants exposed by the end of the day.
  users: number;
  // By the end of the day: converted participants, or the sum of a value metric.
  value: number;
}

export async function getExperimentDaily(
  _websiteId: string,
  _experimentKey: string,
  _metric: MetricDefinition | null,
  _startDate: Date,
  _endDate: Date,
  _timezone: string,
): Promise<DailyRow[]> {
  return [];
}
