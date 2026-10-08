'use client';
import { Code, Column, DataColumn, DataTable, Text } from '@umami/react-zen';
import Link from '@/components/common/Link';
import { LoadingPanel } from '@/components/common/LoadingPanel';
import { Panel } from '@/components/common/Panel';
import { SectionHeader } from '@/components/common/SectionHeader';
import {
  useExperimentsQuery,
  useExperimentText,
  useFlagsQuery,
} from '@/components/experiments/hooks';
import { useNavigation } from '@/components/hooks';
import { Plus } from '@/components/icons';
import { DialogButton } from '@/components/input/DialogButton';
import { ExperimentEditForm, type ExperimentRecord } from './ExperimentEditForm';

export function daysRunning(experiment: Pick<ExperimentRecord, 'startedAt' | 'endedAt'>) {
  if (!experiment.startedAt) return null;

  const end = experiment.endedAt ? new Date(experiment.endedAt) : new Date();

  return Math.max(
    0,
    Math.floor((end.getTime() - new Date(experiment.startedAt).getTime()) / 864e5),
  );
}

export function ExperimentsPage({ websiteId }: { websiteId: string }) {
  const text = useExperimentText();
  const { renderUrl } = useNavigation();
  const { data, isLoading, error } = useExperimentsQuery(websiteId);
  const { data: flags } = useFlagsQuery(websiteId);
  const experiments: ExperimentRecord[] = data?.data ?? [];
  const hasFlags = (flags?.data ?? []).length > 0;

  return (
    <Column gap>
      <SectionHeader title={text.experiments}>
        <DialogButton
          icon={<Plus />}
          label={text.newExperiment}
          title={text.newExperiment}
          variant="primary"
          width="900px"
          isDisabled={!hasFlags}
        >
          {({ close }) => <ExperimentEditForm websiteId={websiteId} onClose={close} />}
        </DialogButton>
      </SectionHeader>
      {!hasFlags && <Text color="muted">{text.createFlagFirst}</Text>}
      <Panel>
        <LoadingPanel data={data} isLoading={isLoading} error={error}>
          {experiments.length === 0 ? (
            <Text color="muted">{text.noExperiments}</Text>
          ) : (
            <DataTable data={experiments}>
              <DataColumn id="name" label={text.name}>
                {(experiment: ExperimentRecord) => (
                  <Column gap="1">
                    <Link href={renderUrl(`/websites/${websiteId}/experiments/${experiment.id}`)}>
                      {experiment.name}
                    </Link>
                    <Code>{experiment.key}</Code>
                  </Column>
                )}
              </DataColumn>
              <DataColumn id="flag" label={text.flag}>
                {(experiment: ExperimentRecord) => <Code>{experiment.flag?.key}</Code>}
              </DataColumn>
              <DataColumn id="status" label={text.status}>
                {(experiment: ExperimentRecord) => <Text>{text[experiment.status]}</Text>}
              </DataColumn>
              <DataColumn id="variations" label={text.variations}>
                {(experiment: ExperimentRecord) => (
                  <Text>{experiment.variations.map(v => v.name).join(' · ')}</Text>
                )}
              </DataColumn>
              <DataColumn id="days" label={text.days}>
                {(experiment: ExperimentRecord) => <Text>{daysRunning(experiment) ?? '—'}</Text>}
              </DataColumn>
            </DataTable>
          )}
        </LoadingPanel>
      </Panel>
    </Column>
  );
}
