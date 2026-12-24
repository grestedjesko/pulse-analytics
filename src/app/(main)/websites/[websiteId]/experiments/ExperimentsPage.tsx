'use client';
import { Column, SearchField } from '@umami/react-zen';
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
import { formatChance, formatUplift } from '@/lib/experiments/present';
import { ExperimentEditForm, type ExperimentRecord } from './ExperimentEditForm';

const ALL = 'all';
const STATUSES = ['running', 'paused', 'draft', 'completed'] as const;
// Fewer than this are found by eye.
const SEARCH_FROM = 6;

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

// What the experiment has come to: its decision, or how it stands so far.
function Result({ experiment }: { experiment: ExperimentRecord }) {
  const text = useExperimentText();
  const { status, winner, variations, summary } = experiment;

  if (status === 'completed') {
    const name = variations.find(v => v.key === winner)?.name || winner;

    return name ? `${text.winner}: ${name}` : text.finishNoWinner;
  }

  if (!summary?.best) return <span className={styles.muted}>—</span>;

  const { name, uplift, chanceToWin, leads } = summary.best;

  return (
    <>
      <div>{leads ? `${name} ${text.verdictLeads}` : text.verdictNone}</div>
      <div className={styles.muted}>
        {`${formatUplift(uplift)}, ${text.chanceToWin.toLowerCase()} ${formatChance(chanceToWin)}`}
      </div>
    </>
  );
}

export function ExperimentsPage({ websiteId }: { websiteId: string }) {
  const text = useExperimentText();
  const { renderUrl } = useNavigation();
  const formatDays = useDaysRunning();
  const { data, isLoading, error } = useExperimentsQuery(websiteId);
  const experiments: ExperimentRecord[] = data?.data ?? [];
  const [picked, setPicked] = useState<string>(ALL);
  const [search, setSearch] = useState('');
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
  const needle = search.trim().toLowerCase();
  const shown = experiments.filter(
    e =>
      (filter === ALL || e.status === filter) &&
      (!needle ||
        [e.name, e.key, e.flag?.key].some(value => value?.toLowerCase().includes(needle))),
  );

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
      <PageTitle title={text.abTests}>{experiments.length > 0 && createButton}</PageTitle>
      <LoadingPanel data={data} isLoading={isLoading} error={error}>
        {experiments.length === 0 ? (
          <div className={styles.empty}>
            {text.noExperiments}
            {createButton}
          </div>
        ) : (
          <Column gap="2">
            <div className={styles.filters}>
              {filters.length > 2 && (
                <FilterButtons items={filters} value={filter} onChange={setPicked} />
              )}
              {experiments.length >= SEARCH_FROM && (
                <SearchField
                  value={search}
                  onSearch={setSearch}
                  placeholder={text.searchExperiment}
                />
              )}
            </div>
            <div className={styles.list}>
              <div className={`${styles.columns} ${styles.experiment}`} aria-hidden>
                <span>{text.name}</span>
                <span>{text.status}</span>
                <span>{text.duration}</span>
                <span>{text.participants}</span>
                <span>{text.result}</span>
              </div>
              {shown.map(experiment => (
                <Link
                  key={experiment.id}
                  href={renderUrl(`/websites/${websiteId}/experiments/${experiment.id}`)}
                  className={`${styles.row} ${styles.link} ${styles.experiment}`}
                >
                  <div>
                    <div className={styles.title}>{experiment.name}</div>
                    <div className={styles.muted}>{experiment.flag?.key ?? experiment.key}</div>
                  </div>
                  <div>
                    <StatusBadge status={experiment.status} />
                  </div>
                  <div className={styles.optional}>{formatDays(experiment) ?? '—'}</div>
                  <div className={styles.optional}>
                    {experiment.summary?.participants.toLocaleString() ?? '—'}
                  </div>
                  <div className={styles.result}>
                    <Result experiment={experiment} />
                  </div>
                </Link>
              ))}
              {shown.length === 0 && <p className={styles.nothing}>{text.nothingFound}</p>}
            </div>
          </Column>
        )}
      </LoadingPanel>
    </Column>
  );
}
