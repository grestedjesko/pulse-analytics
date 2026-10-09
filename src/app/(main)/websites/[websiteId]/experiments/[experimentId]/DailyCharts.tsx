import { Column, Heading, Row, Text } from '@umami/react-zen';
import { PulseLineChart } from '@/components/charts/PulseLineChart';
import { LoadingPanel } from '@/components/common/LoadingPanel';
import { useExperimentDailyQuery, useExperimentText } from '@/components/experiments/hooks';
import { useTimezone } from '@/components/hooks/useTimezone';
import { buildDailySeries } from '@/lib/experiments/daily';
import type { ExperimentRecord } from '../ExperimentEditForm';
import styles from './ExperimentResults.module.css';

const seriesColor = (index: number) => `var(--series-${(index % 4) + 1})`;

export function DailyCharts({
  websiteId,
  experiment,
}: {
  websiteId: string;
  experiment: ExperimentRecord;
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
        <Column gap="4">
          <Row alignItems="baseline" gap="3" wrap="wrap">
            <Heading size="lg">{text.overTime}</Heading>
            <Row gap="4" wrap="wrap">
              {experiment.variations.map((variation, index) => (
                <Row key={variation.key} alignItems="center" gap="2">
                  <span className={styles.swatch} style={{ background: seriesColor(index) }} />
                  <Text>{variation.name}</Text>
                </Row>
              ))}
            </Row>
          </Row>
          {series.days.length < 2 ? (
            <Text color="muted">{text.needTwoDays}</Text>
          ) : (
            <div className={styles.charts}>
              <PulseLineChart
                legend={false}
                title={`${text.participants} (${text.cumulative})`}
                days={series.days}
                series={series.participants}
                format={v => Math.round(v).toLocaleString()}
              />
              {data.metric && (
                <PulseLineChart
                  legend={false}
                  title={`${data.metric.name}: ${
                    series.kind === 'mean' ? text.meanPerParticipant : text.conversionRate
                  } (${text.cumulative})`}
                  days={series.days}
                  series={series.metric}
                  format={v => (series.kind === 'mean' ? v.toFixed(2) : `${(v * 100).toFixed(1)}%`)}
                />
              )}
            </div>
          )}
        </Column>
      )}
    </LoadingPanel>
  );
}
