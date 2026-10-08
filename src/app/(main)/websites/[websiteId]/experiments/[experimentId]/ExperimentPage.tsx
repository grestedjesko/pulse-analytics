'use client';
import { Button, Code, Column, Heading, Row, Text } from '@umami/react-zen';
import { LoadingPanel } from '@/components/common/LoadingPanel';
import { Panel } from '@/components/common/Panel';
import { useExperimentQuery, useExperimentText } from '@/components/experiments/hooks';
import { useUpdateQuery } from '@/components/hooks';
import { Edit } from '@/components/icons';
import { DialogButton } from '@/components/input/DialogButton';
import { ExperimentEditForm, type ExperimentRecord } from '../ExperimentEditForm';
import { daysRunning } from '../ExperimentsPage';
import { ExperimentResults } from './ExperimentResults';

function StatusActions({
  websiteId,
  experiment,
}: {
  websiteId: string;
  experiment: ExperimentRecord;
}) {
  const text = useExperimentText();
  const { mutateAsync, isPending, error, touch } = useUpdateQuery(
    `/websites/${websiteId}/experiments/${experiment.id}/status`,
  );

  const change = (status: string, winner?: string | null) =>
    mutateAsync({ status, winner }, { onSuccess: () => touch('experiments') });

  const { status } = experiment;

  return (
    <Column gap="2" alignItems="flex-end">
      <Row gap="2">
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
        {(status === 'running' || status === 'paused') && (
          <DialogButton label={text.complete} title={text.complete} width="480px">
            {({ close }) => (
              <Column gap="3">
                {experiment.variations.map(variation => (
                  <Button
                    key={variation.key}
                    isDisabled={isPending}
                    onPress={() => change('completed', variation.key).then(close)}
                  >
                    {text.chooseWinner}: {variation.name}
                  </Button>
                ))}
                <Button
                  variant="quiet"
                  isDisabled={isPending}
                  onPress={() => change('completed', null).then(close)}
                >
                  {text.rollBack}
                </Button>
              </Column>
            )}
          </DialogButton>
        )}
        <DialogButton icon={<Edit />} label={text.edit} title={experiment.name} width="900px">
          {({ close }) => (
            <ExperimentEditForm websiteId={websiteId} experiment={experiment} onClose={close} />
          )}
        </DialogButton>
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

  return (
    <LoadingPanel data={experiment} isLoading={isLoading} error={error}>
      {experiment && (
        <Column gap="4">
          <Panel>
            <Row justifyContent="space-between" alignItems="flex-start" gap="4" wrap="wrap">
              <Column gap="2">
                <Heading size="xl">{experiment.name}</Heading>
                <Row gap="3" alignItems="center" wrap="wrap">
                  <Text weight="bold">{text[experiment.status as ExperimentRecord['status']]}</Text>
                  <Code>{experiment.key}</Code>
                  <Text color="muted">
                    {text.flag}: <Code>{experiment.flag?.key}</Code>
                  </Text>
                  {experiment.startedAt && (
                    <Text color="muted">
                      {text.started}: {new Date(experiment.startedAt).toLocaleDateString()}
                    </Text>
                  )}
                  {experiment.endedAt && (
                    <Text color="muted">
                      {text.ended}: {new Date(experiment.endedAt).toLocaleDateString()}
                    </Text>
                  )}
                  {experiment.startedAt && (
                    <Text color="muted">
                      {text.days}: {daysRunning(experiment)}
                    </Text>
                  )}
                  {experiment.winner && (
                    <Text weight="bold">
                      {text.winner}:{' '}
                      {experiment.variations.find(
                        (v: ExperimentRecord['variations'][number]) => v.key === experiment.winner,
                      )?.name ?? experiment.winner}
                    </Text>
                  )}
                </Row>
                {experiment.hypothesis && <Text>{experiment.hypothesis}</Text>}
              </Column>
              <StatusActions websiteId={websiteId} experiment={experiment} />
            </Row>
          </Panel>
          <ExperimentResults websiteId={websiteId} experiment={experiment} />
        </Column>
      )}
    </LoadingPanel>
  );
}
