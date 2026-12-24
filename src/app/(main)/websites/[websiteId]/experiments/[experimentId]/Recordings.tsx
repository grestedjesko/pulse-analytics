import { useState } from 'react';
import Link from '@/components/common/Link';
import { LoadingPanel } from '@/components/common/LoadingPanel';
import { Panel } from '@/components/common/Panel';
import { useExperimentText, useVariationRecordingsQuery } from '@/components/experiments/hooks';
import list from '@/components/experiments/RowList.module.css';
import { useLocale } from '@/components/hooks/useLocale';
import { useNavigation } from '@/components/hooks/useNavigation';
import { FilterButtons } from '@/components/input/FilterButtons';
import type { ExperimentRecord } from '../ExperimentEditForm';
import styles from './ExperimentResults.module.css';

// Recorded visits of the people who saw a variation.
export function Recordings({
  websiteId,
  experiment,
}: {
  websiteId: string;
  experiment: ExperimentRecord;
}) {
  const text = useExperimentText();
  const { locale } = useLocale();
  const { renderUrl } = useNavigation();
  const [variation, setVariation] = useState(experiment.variations[0].key);
  const { data, isLoading, isFetching, error } = useVariationRecordingsQuery(
    websiteId,
    experiment.id,
    variation,
  );
  const recordings: { id: string; distinctId: string; startedAt: string }[] = data?.data ?? [];

  return (
    <Panel>
      <FilterButtons
        items={experiment.variations.map(({ key, name }) => ({ id: key, label: name || key }))}
        value={variation}
        onChange={setVariation}
      />
      <LoadingPanel data={data} isLoading={isLoading} isFetching={isFetching} error={error}>
        {recordings.length === 0 ? (
          <div className={styles.muted}>{text.noRecordings}</div>
        ) : (
          <div className={styles.recordings}>
            {recordings.map(({ id, distinctId, startedAt }) => (
              <Link
                key={id}
                href={renderUrl(`/websites/${websiteId}/replays/${id}`)}
                className={`${list.row} ${list.link} ${styles.recording}`}
              >
                <span>{distinctId}</span>
                <span className={styles.muted}>{new Date(startedAt).toLocaleString(locale)}</span>
              </Link>
            ))}
          </div>
        )}
      </LoadingPanel>
    </Panel>
  );
}
