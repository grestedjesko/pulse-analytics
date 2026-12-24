import { PulseLineChart } from '@/components/charts/PulseLineChart';
import { LoadingPanel } from '@/components/common/LoadingPanel';
import { variationColor } from '@/components/experiments/colors';
import { useExperimentDailyQuery, useExperimentText } from '@/components/experiments/hooks';
import { useTimezone } from '@/components/hooks/useTimezone';
import { buildDailySeries } from '@/lib/experiments/daily';
import type { ExperimentRecord } from '../ExperimentEditForm';
import styles from './ExperimentResults.module.css';

// How many people each variation has got so far, day by day.
export function ParticipantsChart({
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
  const series = data ? buildDailySeries(experiment.variations, data.days, null) : null;

  return (
    <LoadingPanel data={data} isLoading={isLoading} isFetching={isFetching} error={error}>
      {series && (
        <>
          {showTotals && (
            <div className={styles.participants}>
              {series.participants.map((item, index) => (
                <span key={item.key} className={styles.name}>
                  <span className={styles.swatch} style={{ background: variationColor(index) }} />
                  {`${item.name}: ${(item.values.at(-1) ?? 0).toLocaleString()}`}
                </span>
              ))}
            </div>
          )}
          {series.days.length < 2 ? (
            <div className={styles.muted}>{text.needTwoDays}</div>
          ) : (
            <PulseLineChart
              title={`${text.splitByDay} (${text.cumulative})`}
              days={series.days}
              series={series.participants.map((item, index) => ({
                ...item,
                color: variationColor(index),
              }))}
              format={v => Math.round(v).toLocaleString()}
            />
          )}
        </>
      )}
    </LoadingPanel>
  );
}
