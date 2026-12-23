'use client';
import { Column, Switch } from '@umami/react-zen';
import { ConfirmationForm } from '@/components/common/ConfirmationForm';
import { LoadingPanel } from '@/components/common/LoadingPanel';
import { PageTitle } from '@/components/common/PageTitle';
import { useExperimentText, useFlagsQuery } from '@/components/experiments/hooks';
import styles from '@/components/experiments/RowList.module.css';
import { useDeleteQuery, useUpdateQuery } from '@/components/hooks';
import { DialogButton } from '@/components/input/DialogButton';
import { rolledOutBy } from '@/lib/experiments/present';
import { formatFlagValue } from '@/lib/experiments/values';
import { FlagEditForm, type FlagRecord, flagPayload } from './FlagEditForm';

type FlagRow = FlagRecord & {
  experiments: { name: string; status: string; winner?: string | null; variations?: unknown }[];
};

function FlagEnabledSwitch({ websiteId, flag }: { websiteId: string; flag: FlagRow }) {
  const text = useExperimentText();
  const { mutateAsync, isPending, touch } = useUpdateQuery(
    `/websites/${websiteId}/flags/${flag.id}`,
  );

  const handleChange = async (enabled: boolean) => {
    await mutateAsync(flagPayload(flag, { enabled }), { onSuccess: () => touch('flags') });
  };

  return (
    <Switch
      aria-label={`${text.enabled}: ${flag.key}`}
      isSelected={flag.enabled}
      isDisabled={isPending}
      onChange={handleChange}
    />
  );
}

function FlagDeleteButton({ websiteId, flag }: { websiteId: string; flag: FlagRow }) {
  const text = useExperimentText();
  const { mutateAsync, isPending, error, touch } = useDeleteQuery(
    `/websites/${websiteId}/flags/${flag.id}`,
  );

  return (
    <DialogButton label={text.delete} title={text.delete} variant="quiet" width="500px">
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

// What people get from the flag right now, in words.
function FlagValue({ flag }: { flag: FlagRow }) {
  const text = useExperimentText();
  const finished = rolledOutBy(flag);

  if (!flag.rollout) {
    return <div>{formatFlagValue(flag.defaultValue)}</div>;
  }

  return finished ? (
    <>
      <div>{formatFlagValue(flag.rollout.value)}</div>
      <div className={styles.muted}>{`${text.rolledOut}: ${finished.name}`}</div>
    </>
  ) : (
    <>
      <div>{`${formatFlagValue(flag.rollout.value)} ${text.rolloutFor} ${flag.rollout.percent}%`}</div>
      <div className={styles.muted}>
        {`${text.defaultValue}: ${formatFlagValue(flag.defaultValue)}`}
      </div>
    </>
  );
}

export function FlagsPage({ websiteId }: { websiteId: string }) {
  const text = useExperimentText();
  const { data, isLoading, error } = useFlagsQuery(websiteId);
  const flags: FlagRow[] = data?.data ?? [];

  const createButton = (
    <DialogButton label={text.newFlag} title={text.newFlag} variant="primary" width="560px">
      {({ close }) => <FlagEditForm websiteId={websiteId} onClose={close} />}
    </DialogButton>
  );

  return (
    <Column gap="2">
      <PageTitle title={text.flags} description={text.flagsHint}>
        {flags.length > 0 && createButton}
      </PageTitle>
      <LoadingPanel data={data} isLoading={isLoading} error={error}>
        {flags.length === 0 ? (
          <div className={styles.empty}>
            {text.noFlags}
            {createButton}
          </div>
        ) : (
          <div className={styles.list}>
            {flags.map(flag => {
              const active = flag.experiments.find(
                e => e.status === 'running' || e.status === 'paused',
              );
              return (
                <div key={flag.id} className={`${styles.row} ${styles.flag}`}>
                  <FlagEnabledSwitch websiteId={websiteId} flag={flag} />
                  <div>
                    <div className={styles.title}>{flag.key}</div>
                    {flag.description && <div className={styles.muted}>{flag.description}</div>}
                  </div>
                  <div className={styles.detail}>
                    <FlagValue flag={flag} />
                  </div>
                  <div className={styles.detail}>
                    {active && (
                      <>
                        <div>{active.name}</div>
                        <div className={styles.muted}>
                          {`${text.experiment}: ${text[active.status as 'running' | 'paused'].toLowerCase()}`}
                        </div>
                      </>
                    )}
                  </div>
                  <div className={styles.actions}>
                    <DialogButton
                      label={text.edit}
                      title={`${text.edit}: ${flag.key}`}
                      variant="quiet"
                      width="560px"
                    >
                      {({ close }) => (
                        <FlagEditForm websiteId={websiteId} flag={flag} onClose={close} />
                      )}
                    </DialogButton>
                    <FlagDeleteButton websiteId={websiteId} flag={flag} />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </LoadingPanel>
    </Column>
  );
}
