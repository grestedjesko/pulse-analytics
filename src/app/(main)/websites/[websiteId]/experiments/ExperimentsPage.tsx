'use client';
import { Column } from '@umami/react-zen';
import { useState } from 'react';
import Link from '@/components/common/Link';
import { LoadingPanel } from '@/components/common/LoadingPanel';
import { PageTitle } from '@/components/common/PageTitle';
import { useExperimentsQuery, useExperimentText } from '@/components/experiments/hooks';
import styles from '@/components/experiments/RowList.module.css';
import { StatusBadge } from '@/components/experiments/StatusBadge';
import { useLocale, useNavigation } from '@/components/hooks';
import { DialogButton } from '@/components/input/DialogButton';
import { FilterButtons } from '@/components/input/FilterButtons';
import { ExperimentEditForm, type ExperimentRecord } from './ExperimentEditForm';

const ALL = 'all';
const STATUSES = ['running', 'paused', 'draft', 'completed'] as const;

export function daysRunning(experiment: Pick<ExperimentRecord, 'startedAt' | 'endedAt'>) {
  if (!experiment.startedAt) return null;

  const end = experiment.endedAt ? new Date(experiment.endedAt) : new Date();

  return Math.max(
    0,
    Math.floor((end.getTime() - new Date(experiment.startedAt).getTime()) / 864e5),
  );
}

export function useDaysRunning() {
  const { locale } = useLocale();
  const format = new Intl.NumberFormat(locale, {
    style: 'unit',
    unit: 'day',
    unitDisplay: 'long',
  });

  return (experiment: Pick<ExperimentRecord, 'startedAt' | 'endedAt'>) => {
    const days = daysRunning(experiment);
    return days == null ? undefined : format.format(days);
  };
}

export function ExperimentsPage({ websiteId }: { websiteId: string }) {
  const text = useExperimentText();
  const { renderUrl } = useNavigation();
  const formatDays = useDaysRunning();
  const { data, isLoading, error } = useExperimentsQuery(websiteId);
  const experiments: ExperimentRecord[] = data?.data ?? [];
  const [picked, setPicked] = useState<string>(ALL);
  const countOf = (status: string) => experiments.filter(e => e.status === status).length;
  // Only the statuses in use, so there is never a button leading to nothing.
  const filters = [
    { id: ALL, label: `${text.all} ${experiments.length}` },
    ...STATUSES.filter(status => countOf(status) > 0).map(status => ({
      id: status,
      label: `${text[status]} ${countOf(status)}`,
    })),
  ];
  const filter = filters.some(item => item.id === picked) ? picked : ALL;
  const shown = experiments.filter(e => filter === ALL || e.status === filter);

  const createButton = (
    <DialogButton
      label={text.newExperiment}
      title={text.newExperiment}
      variant="primary"
      width="920px"
    >
      {({ close }) => <ExperimentEditForm websiteId={websiteId} onClose={close} />}
    </DialogButton>
  );

  return (
    <Column gap="2">
      <PageTitle title={text.abTests} description={text.experimentsHint}>
        {experiments.length > 0 && createButton}
      </PageTitle>
      <LoadingPanel data={data} isLoading={isLoading} error={error}>
        {experiments.length === 0 ? (
          <div className={styles.empty}>
            {text.noExperiments}
            {createButton}
          </div>
        ) : (
          <Column gap="2">
            {filters.length > 2 && (
              <FilterButtons items={filters} value={filter} onChange={setPicked} />
            )}
            <div className={styles.list}>
              {shown.map(experiment => (
                <Link
                  key={experiment.id}
                  href={renderUrl(`/websites/${websiteId}/experiments/${experiment.id}`)}
                  className={`${styles.row} ${styles.link} ${styles.experiment}`}
                >
                  <div>
                    <div className={styles.title}>{experiment.name}</div>
                    {experiment.hypothesis && (
                      <div className={`${styles.muted} ${styles.clamp}`}>
                        {experiment.hypothesis}
                      </div>
                    )}
                  </div>
                  <div className={`${styles.muted} ${styles.variations}`}>
                    {experiment.variations.map(v => v.name || v.key).join(', ')}
                  </div>
                  <div className={styles.muted}>{formatDays(experiment)}</div>
                  <div className={styles.end}>
                    <StatusBadge status={experiment.status} />
                  </div>
                </Link>
              ))}
            </div>
          </Column>
        )}
      </LoadingPanel>
    </Column>
  );
}
