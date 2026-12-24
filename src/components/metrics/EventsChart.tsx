import { format } from 'date-fns';
import { useMemo } from 'react';
import { type BarSeries, StackedBars } from '@/components/charts/StackedBars';
import { LoadingPanel } from '@/components/common/LoadingPanel';
import { useExperimentText } from '@/components/experiments/hooks';
import {
  useDateRange,
  useMessages,
  useTimezone,
  useWebsiteEventsSeriesQuery,
} from '@/components/hooks';
import { DATE_FUNCTIONS, parseBackendDate } from '@/lib/date';

export interface EventsChartProps {
  websiteId: string;
  limit?: number;
}

type Point = { x: string; t: string; y: number };

// More parts than this cannot be told apart, the rest go into "Other".
const TOP = 5;
const count = (value: number) => Math.round(value).toLocaleString();

export function EventsChart({ websiteId, limit }: EventsChartProps) {
  const { timezone } = useTimezone();
  const {
    dateRange: { startDate, endDate, unit },
  } = useDateRange({ timezone });
  const text = useExperimentText();
  const { t, labels } = useMessages();
  const { data, isLoading, error } = useWebsiteEventsSeriesQuery(websiteId, { limit });

  const chart = useMemo(() => {
    if (!data) return null;

    const { start, add } = DATE_FUNCTIONS[unit];
    const timed = unit === 'hour' || unit === 'minute';
    const keyOf = (date: Date) => format(start(date), timed ? "yyyy-MM-dd'T'HH:mm" : 'yyyy-MM-dd');
    const days: string[] = [];

    for (let date = start(startDate); date <= endDate; date = add(date, 1)) {
      days.push(keyOf(date));
    }

    const columns = new Map(days.map((day, index) => [day, index]));
    const byName = new Map<string, { values: number[]; total: number }>();

    for (const { x, t: time, y } of data as Point[]) {
      const column = columns.get(keyOf(parseBackendDate(time)));
      if (column === undefined) continue;
      const item = byName.get(x) ?? { values: days.map(() => 0), total: 0 };
      item.values[column] += Number(y);
      item.total += Number(y);
      byName.set(x, item);
    }

    const ranked = [...byName].sort(([, a], [, b]) => b.total - a.total);
    const series: BarSeries[] = ranked
      .slice(0, TOP)
      .map(([name, { values }]) => ({ key: name, name, values }));
    const rest = ranked.slice(TOP);

    if (rest.length) {
      series.push({
        // Cannot clash with an event: names are never empty.
        key: '',
        name: text.otherSeries,
        values: days.map((_, day) => rest.reduce((sum, [, item]) => sum + item.values[day], 0)),
        other: true,
      });
    }

    return { days, series };
  }, [data, startDate, endDate, unit, text]);

  return (
    <LoadingPanel data={data} isLoading={isLoading} error={error} minHeight="320px">
      {chart && (
        <StackedBars
          title={t(labels.events)}
          days={chart.days}
          series={chart.series}
          format={count}
          totalLabel={text.total}
        />
      )}
    </LoadingPanel>
  );
}
