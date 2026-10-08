'use client';
import { Code, Column, DataColumn, DataTable, Row, Switch, Text } from '@umami/react-zen';
import { ConfirmationForm } from '@/components/common/ConfirmationForm';
import { LoadingPanel } from '@/components/common/LoadingPanel';
import { Panel } from '@/components/common/Panel';
import { SectionHeader } from '@/components/common/SectionHeader';
import { useExperimentText, useFlagsQuery } from '@/components/experiments/hooks';
import { useDeleteQuery, useUpdateQuery } from '@/components/hooks';
import { Edit, Plus, Trash } from '@/components/icons';
import { DialogButton } from '@/components/input/DialogButton';
import { formatFlagValue } from '@/lib/experiments/values';
import { FlagEditForm, type FlagRecord, flagPayload } from './FlagEditForm';

type FlagRow = FlagRecord & { experiments: { name: string; status: string }[] };

function FlagEnabledSwitch({ websiteId, flag }: { websiteId: string; flag: FlagRow }) {
  const { mutateAsync, isPending, touch } = useUpdateQuery(
    `/websites/${websiteId}/flags/${flag.id}`,
  );

  const handleChange = async (enabled: boolean) => {
    await mutateAsync(flagPayload(flag, { enabled }), { onSuccess: () => touch('flags') });
  };

  return <Switch isSelected={flag.enabled} isDisabled={isPending} onChange={handleChange} />;
}

function FlagDeleteButton({ websiteId, flag }: { websiteId: string; flag: FlagRow }) {
  const text = useExperimentText();
  const { mutateAsync, isPending, error, touch } = useDeleteQuery(
    `/websites/${websiteId}/flags/${flag.id}`,
  );

  return (
    <DialogButton icon={<Trash />} title={text.delete} variant="quiet" width="500px">
      {({ close }) => (
        <ConfirmationForm
          message={`${text.delete} ${flag.key}?`}
          isLoading={isPending}
          error={error}
          onConfirm={() =>
            mutateAsync(null, {
              onSuccess: () => {
                touch('flags');
                close();
              },
            })
          }
          onClose={close}
          buttonLabel={text.delete}
          buttonVariant="danger"
        />
      )}
    </DialogButton>
  );
}

export function FlagsPage({ websiteId }: { websiteId: string }) {
  const text = useExperimentText();
  const { data, isLoading, error } = useFlagsQuery(websiteId);
  const flags: FlagRow[] = data?.data ?? [];

  return (
    <Column gap>
      <SectionHeader title={text.flags}>
        <DialogButton
          icon={<Plus />}
          label={text.newFlag}
          title={text.newFlag}
          variant="primary"
          width="560px"
        >
          {({ close }) => <FlagEditForm websiteId={websiteId} onClose={close} />}
        </DialogButton>
      </SectionHeader>
      <Panel>
        <LoadingPanel data={data} isLoading={isLoading} error={error}>
          {flags.length === 0 ? (
            <Text color="muted">{text.noFlags}</Text>
          ) : (
            <DataTable data={flags}>
              <DataColumn id="key" label={text.key} style={{ minWidth: 220 }}>
                {(flag: FlagRow) => (
                  <Column gap="1">
                    <Code style={{ whiteSpace: 'nowrap' }}>{flag.key}</Code>
                    {flag.description && <Text color="muted">{flag.description}</Text>}
                  </Column>
                )}
              </DataColumn>
              <DataColumn id="defaultValue" label={text.defaultValue}>
                {(flag: FlagRow) => <Code>{formatFlagValue(flag.defaultValue)}</Code>}
              </DataColumn>
              <DataColumn id="rollout" label={text.rollout}>
                {(flag: FlagRow) =>
                  flag.rollout ? (
                    <Text>
                      {flag.rollout.percent}% → <Code>{formatFlagValue(flag.rollout.value)}</Code>
                    </Text>
                  ) : (
                    <Text color="muted">—</Text>
                  )
                }
              </DataColumn>
              <DataColumn id="experiment" label={text.experiment}>
                {(flag: FlagRow) => {
                  const active = flag.experiments.find(
                    e => e.status === 'running' || e.status === 'paused',
                  );
                  return active ? (
                    <Text>
                      {active.name} · {text[active.status as 'running' | 'paused']}
                    </Text>
                  ) : (
                    <Text color="muted">—</Text>
                  );
                }}
              </DataColumn>
              <DataColumn id="enabled" label={text.enabled} width="100px">
                {(flag: FlagRow) => <FlagEnabledSwitch websiteId={websiteId} flag={flag} />}
              </DataColumn>
              <DataColumn id="actions" label="" width="100px">
                {(flag: FlagRow) => (
                  <Row gap="1">
                    <DialogButton
                      icon={<Edit />}
                      title={`${text.edit}: ${flag.key}`}
                      variant="quiet"
                      width="560px"
                    >
                      {({ close }) => (
                        <FlagEditForm websiteId={websiteId} flag={flag} onClose={close} />
                      )}
                    </DialogButton>
                    <FlagDeleteButton websiteId={websiteId} flag={flag} />
                  </Row>
                )}
              </DataColumn>
            </DataTable>
          )}
        </LoadingPanel>
      </Panel>
    </Column>
  );
}
