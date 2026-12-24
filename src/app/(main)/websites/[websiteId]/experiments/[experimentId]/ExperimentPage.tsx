'use client';
import { Button, Column, Row, Text } from '@umami/react-zen';
import { useState } from 'react';
import { LoadingPanel } from '@/components/common/LoadingPanel';
import { PageTitle } from '@/components/common/PageTitle';
import { useExperimentQuery, useExperimentText } from '@/components/experiments/hooks';
import { StatusBadge } from '@/components/experiments/StatusBadge';
import { useLocale, useUpdateQuery } from '@/components/hooks';
import { DialogButton } from '@/components/input/DialogButton';
import { FilterButtons } from '@/components/input/FilterButtons';
import { ExperimentEditForm, type ExperimentRecord } from '../ExperimentEditForm';
import { useDaysRunning } from '../ExperimentsPage';
import { ExperimentResults } from './ExperimentResults';
import styles from './ExperimentResults.module.css';
import { FinishExperimentForm } from './FinishExperimentForm';
import { Recordings } from './Recordings';
import { Variations } from './Variations';

function StatusActions({
  websiteId,
  experiment,
  refresh,
}: {
  websiteId: string;
  experiment: ExperimentRecord;
  refresh: number;
}) {
  const text = useExperimentText();
  const { mutate, isPending, error, touch } = useUpdateQuery(
    `/websites/${websiteId}/experiments/${experiment.id}/status`,
  );

  const change = (status: string) => mutate({ status }, { onSuccess: () => touch('experiments') });

  const { status } = experiment;

  return (
    <Column gap="2">
      <Row gap="2" wrap="wrap">
        <DialogButton label={text.edit} title={experiment.name} width="920px">
          {({ close }) => (
            <ExperimentEditForm websiteId={websiteId} experiment={experiment} onClose={close} />
          )}
        </DialogButton>
        {status === 'draft' && (
          <Button variant="primary" isDisabled={isPending} onPress={() => change('running')}>
            {text.start}
          </Button>
        )}
        {status === 'running' && (
          <Button isDisabled={isPending} onPress={() => change('paused')}>
            {text.pause}
          </Button>
        )}
        {status === 'paused' && (
          <Button isDisabled={isPending} onPress={() => change('running')}>
            {text.resume}
          </Button>
        )}
        {(status === 'running' || status === 'paused') && (
          <DialogButton
            variant="primary"
            label={text.complete}
            title={text.finishExperiment}
            width="520px"
          >
            {({ close }) => (
              <FinishExperimentForm
                websiteId={websiteId}
                experiment={experiment}
                refresh={refresh}
                onClose={close}
              />
            )}
          </DialogButton>
        )}
      </Row>
      {error && <Text color="muted">{error.message}</Text>}
    </Column>
  );
}

const TABS = ['metrics', 'variations', 'recordings'] as const;

export function ExperimentPage({
  websiteId,
  experimentId,
}: {
  websiteId: string;
  experimentId: string;
}) {
  const text = useExperimentText();
  const { data: experiment, isLoading, error } = useExperimentQuery(websiteId, experimentId);
  // Held here: reloading the experiment unmounts the results below.
  const [refresh, setRefresh] = useState(0);
  const [tab, setTab] = useState<string>('metrics');
  const { locale } = useLocale();
  const formatDays = useDaysRunning();
  const formatDay = (value: string) =>
    new Date(value).toLocaleDateString(locale, { day: 'numeric', month: 'long' });
  const winner = experiment?.variations.find(
    (v: ExperimentRecord['variations'][number]) => v.key === experiment.winner,
  );

  return (
    <LoadingPanel data={experiment} isLoading={isLoading} error={error}>
      {experiment && (
        <Column gap="2">
          <PageTitle title={experiment.name} description={experiment.hypothesis || undefined}>
            <StatusActions websiteId={websiteId} experiment={experiment} refresh={refresh} />
          </PageTitle>
          <div className={styles.meta}>
            <StatusBadge status={experiment.status} />
            {experiment.status === 'completed' && (
              <strong>
                {experiment.winner
                  ? `${text.winner}: ${winner?.name ?? experiment.winner}`
                  : text.finishNoWinner}
              </strong>
            )}
            {formatDays(experiment) && <span>{formatDays(experiment)}</span>}
            {experiment.startedAt && (
              <span>
                {experiment.endedAt
                  ? `${formatDay(experiment.startedAt)} – ${formatDay(experiment.endedAt)}`
                  : `${text.started}: ${formatDay(experiment.startedAt)}`}
              </span>
            )}
            <span>{`${text.flag}: ${experiment.flag?.key ?? experiment.key}`}</span>
          </div>
          <FilterButtons
            items={TABS.map(id => ({ id, label: text[id] }))}
            value={tab}
            onChange={setTab}
          />
          {tab === 'metrics' && (
            <ExperimentResults
              websiteId={websiteId}
              experiment={experiment}
              refresh={refresh}
              onRefresh={setRefresh}
            />
          )}
          {tab === 'variations' && <Variations experiment={experiment} />}
          {tab === 'recordings' && <Recordings websiteId={websiteId} experiment={experiment} />}
        </Column>
      )}
    </LoadingPanel>
  );
}
