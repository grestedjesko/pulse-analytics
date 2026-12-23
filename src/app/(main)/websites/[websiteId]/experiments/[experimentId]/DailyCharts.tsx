import { Column, Row, Text } from '@umami/react-zen';
import { type LineSeries, PulseLineChart } from '@/components/charts/PulseLineChart';
import { LoadingPanel } from '@/components/common/LoadingPanel';
import { Panel } from '@/components/common/Panel';
import { variationColor } from '@/components/experiments/colors';
import { useExperimentDailyQuery, useExperimentText } from '@/components/experiments/hooks';
import { useTimezone } from '@/components/hooks/useTimezone';
import { buildDailySeries } from '@/lib/experiments/daily';
import type { ExperimentRecord } from '../ExperimentEditForm';
import styles from './ExperimentResults.module.css';

const colored = (series: LineSeries[]) =>
  series.map((item, index) => ({ ...item, color: variationColor(index) }));

export function DailyCharts({
  websiteId,
  experiment,
  showTotals,
}: {
  websiteId: string;
  experiment: ExperimentRecord;
  // For when there are no results to show the participant counts.
  showTotals?: boolean;
}) {
  const text = useExperimentText();
  const { timezone } = useTimezone();
  const { data, isLoading, isFetching, error } = useExperimentDailyQuery(
    websiteId,
    experiment.id,
    timezone,
  );
  const series = data
    ? buildDailySeries(experiment.variations, data.days, data.metric?.type ?? null)
    : null;

  return (
    <LoadingPanel data={data} isLoading={isLoading} isFetching={isFetching} error={error}>
      {series && (
        <Column gap="2">
          {showTotals && (
            <Row gap="5" wrap="wrap">
              {experiment.variations.map((variation, index) => (
                <Row key={variation.key} alignItems="center" gap="2">
                  <span className={styles.swatch} style={{ background: variationColor(index) }} />
                  <Text>
                    {`${variation.name}: ${(series.participants[index].values.at(-1) ?? 0).toLocaleString()}`}
                  </Text>
                </Row>
              ))}
            </Row>
          )}
          {series.days.length < 2 ? (
            <Text color="muted">{text.needTwoDays}</Text>
          ) : (
            <div className={styles.charts}>
              <Panel>
                <PulseLineChart
                  title={`${text.participants} (${text.cumulative})`}
                  days={series.days}
                  series={colored(series.participants)}
                  format={v => Math.round(v).toLocaleString()}
                />
              </Panel>
              {data.metric && (
                <Panel>
                  <PulseLineChart
                    title={`${data.metric.name}: ${
                      series.kind === 'mean' ? text.meanPerParticipant : text.conversionRate
                    } (${text.cumulative})`}
                    days={series.days}
                    series={colored(series.metric)}
                    format={v =>
                      series.kind === 'mean' ? v.toFixed(2) : `${(v * 100).toFixed(1)}%`
                    }
                  />
                </Panel>
              )}
            </div>
          )}
        </Column>
      )}
    </LoadingPanel>
  );
}
