import { useTheme } from '@umami/react-zen';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { BarChart, type BarChartProps } from '@/components/charts/BarChart';
import { LoadingPanel } from '@/components/common/LoadingPanel';
import {
  useDateRange,
  useLocale,
  useTimezone,
  useWebsiteEventsSeriesQuery,
} from '@/components/hooks';
import { renderDateLabels } from '@/lib/charts';
import { getThemeColors } from '@/lib/colors';
import { CHART_COLORS } from '@/lib/constants';
import { generateTimeSeries } from '@/lib/date';

export interface EventsChartProps extends BarChartProps {
  websiteId: string;
  focusLabel?: string;
  limit?: number;
}

export function EventsChart({ websiteId, focusLabel, limit }: EventsChartProps) {
  const { timezone } = useTimezone();
  const {
    dateRange: { startDate, endDate, unit },
  } = useDateRange({ timezone: timezone });
  const { theme } = useTheme();
  const { colors } = useMemo(() => getThemeColors(theme), [theme]);
  const { locale, dateLocale } = useLocale();
  const { data, isLoading, error } = useWebsiteEventsSeriesQuery(websiteId, { limit });
  const [label, setLabel] = useState<string>(focusLabel);
  const [hiddenLabels, setHiddenLabels] = useState<Set<string>>(() => new Set());

  const handleLegendClick = useCallback((legendLabel: string, willBeHidden: boolean) => {
    setHiddenLabels(prev => {
      const next = new Set(prev);
      if (willBeHidden) next.add(legendLabel);
      else next.delete(legendLabel);
      return next;
    });
  }, []);

  const chartData: any = useMemo(() => {
    if (!data) return;

    const map = (data as any[]).reduce((obj, { x, t, y }) => {
      if (!obj[x]) {
        obj[x] = [];
      }

      obj[x].push({ x: t, y });

      return obj;
    }, {});

    if (!map || Object.keys(map).length === 0) {
      return {
        datasets: [
          {
            data: generateTimeSeries([], startDate, endDate, unit, dateLocale),
            lineTension: 0,
            borderWidth: 1,
          },
        ],
      };
    } else {
      // By name, so an event keeps its color when the period or the order changes.
      const colorByKey = Object.fromEntries(
        Object.keys(map)
          .sort()
          .map((key, index) => [key, CHART_COLORS[index % CHART_COLORS.length]]),
      );

      return {
        datasets: Object.keys(map).map(key => {
          return {
            label: key,
            data: generateTimeSeries(map[key], startDate, endDate, unit, dateLocale),
            lineTension: 0,
            backgroundColor: colorByKey[key],
            borderColor: colors.theme.fill,
            borderWidth: { top: 2 },
            borderRadius: 3,
            maxBarThickness: 16,
            categoryPercentage: 0.7,
          };
        }),
        focusLabel,
      };
    }
  }, [data, startDate, endDate, unit, focusLabel, colors]);

  useEffect(() => {
    if (label !== focusLabel) {
      setLabel(focusLabel);
    }
  }, [focusLabel]);

  const renderXLabel = useCallback(renderDateLabels(unit, locale), [unit, locale]);

  return (
    <LoadingPanel isLoading={isLoading} error={error} minHeight="320px">
      {chartData && (
        <BarChart
          chartData={chartData}
          minDate={startDate}
          maxDate={endDate}
          unit={unit}
          stacked={true}
          renderXLabel={renderXLabel}
          height="320px"
          hiddenLabels={hiddenLabels}
          onLegendClick={handleLegendClick}
        />
      )}
    </LoadingPanel>
  );
}
