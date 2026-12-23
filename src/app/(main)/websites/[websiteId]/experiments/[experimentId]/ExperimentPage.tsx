'use client';
import { Button, Column, Row, Text } from '@umami/react-zen';
import { useState } from 'react';
import { LoadingPanel } from '@/components/common/LoadingPanel';
import { PageTitle } from '@/components/common/PageTitle';
import { useExperimentQuery, useExperimentText } from '@/components/experiments/hooks';
import { StatusBadge } from '@/components/experiments/StatusBadge';
import { useLocale, useUpdateQuery } from '@/components/hooks';
import { DialogButton } from '@/components/input/DialogButton';
import { formatFlagValue } from '@/lib/experiments/values';
import { ExperimentEditForm, type ExperimentRecord } from '../ExperimentEditForm';
import { useDaysRunning } from '../ExperimentsPage';
import { ExperimentResults } from './ExperimentResults';
import styles from './ExperimentResults.module.css';
import { FinishExperimentForm } from './FinishExperimentForm';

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
          <Button variant="primary" isDisabled={isPending} onPress={() => change('running')}>
            {text.resume}
          </Button>
        )}
        <DialogButton label={text.edit} title={experiment.name} width="920px">
          {({ close }) => (
            <ExperimentEditForm websiteId={websiteId} experiment={experiment} onClose={close} />
          )}
        </DialogButton>
        {(status === 'running' || status === 'paused') && (
          <DialogButton
            variant="primary"
            label={text.finishExperiment}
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
            {formatDays(experiment) && <span>{formatDays(experiment)}</span>}
            {experiment.startedAt && (
              <span>
                {text.started}: {formatDay(experiment.startedAt)}
              </span>
            )}
            {experiment.endedAt && (
              <span>
                {text.ended}: {formatDay(experiment.endedAt)}
              </span>
            )}
            <span>
              {text.flag}: {experiment.flag?.key}
            </span>
            {experiment.key !== experiment.flag?.key && (
              <span>
                {text.key}: {experiment.key}
              </span>
            )}
            {experiment.winner && (
              <strong>
                {text.winner}: {winner?.name ?? experiment.winner}
              </strong>
            )}
            {winner && (
              <span>
                {text.rolledOut}: {formatFlagValue(winner.value)}
              </span>
            )}
            {experiment.status === 'completed' && !experiment.winner && (
              <strong>{text.finishNoWinner}</strong>
            )}
          </div>
          <ExperimentResults
            websiteId={websiteId}
            experiment={experiment}
            refresh={refresh}
            onRefresh={setRefresh}
          />
        </Column>
      )}
    </LoadingPanel>
  );
}
