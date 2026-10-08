import {
  Button,
  Form,
  FormButtons,
  FormField,
  FormSubmitButton,
  NumberField,
  Row,
  Switch,
  Text,
  TextField,
} from '@umami/react-zen';
import { useExperimentText } from '@/components/experiments/hooks';
import { useUpdateQuery } from '@/components/hooks';
import { formatFlagValue, parseFlagValue } from '@/lib/experiments/values';

export interface FlagRecord {
  id: string;
  key: string;
  description?: string | null;
  enabled: boolean;
  defaultValue: unknown;
  rollout?: { value: unknown; percent: number } | null;
}

export function flagPayload(flag: FlagRecord, changes: Partial<FlagRecord> = {}) {
  const next = { ...flag, ...changes };

  return {
    key: next.key,
    description: next.description ?? undefined,
    enabled: next.enabled,
    defaultValue: next.defaultValue,
    rollout: next.rollout ?? null,
  };
}

export function FlagEditForm({
  websiteId,
  flag,
  onClose,
}: {
  websiteId: string;
  flag?: FlagRecord;
  onClose?: () => void;
}) {
  const text = useExperimentText();
  const { mutateAsync, error, isPending, touch } = useUpdateQuery(
    `/websites/${websiteId}/flags${flag ? `/${flag.id}` : ''}`,
  );

  const defaultValues = {
    key: flag?.key ?? '',
    description: flag?.description ?? '',
    enabled: flag?.enabled ?? true,
    defaultValue: flag ? formatFlagValue(flag.defaultValue) : 'false',
    rolloutEnabled: !!flag?.rollout,
    rolloutValue: flag?.rollout ? formatFlagValue(flag.rollout.value) : 'true',
    rolloutPercent: flag?.rollout?.percent ?? 10,
  };

  const handleSubmit = async (data: typeof defaultValues) => {
    await mutateAsync(
      {
        key: data.key.trim(),
        description: data.description || undefined,
        enabled: data.enabled,
        defaultValue: parseFlagValue(data.defaultValue),
        rollout: data.rolloutEnabled
          ? { value: parseFlagValue(data.rolloutValue), percent: Number(data.rolloutPercent) }
          : null,
      },
      {
        onSuccess: () => {
          touch('flags');
          onClose?.();
        },
      },
    );
  };

  return (
    <Form onSubmit={handleSubmit} error={error?.message} defaultValues={defaultValues}>
      {({ watch }) => (
        <>
          <FormField name="key" label={text.key} rules={{ required: true }}>
            <TextField autoFocus={!flag} isReadOnly={!!flag} placeholder="new-onboarding" />
          </FormField>
          <FormField name="description" label={text.description}>
            <TextField />
          </FormField>
          <FormField name="defaultValue" label={text.defaultValue} rules={{ required: true }}>
            <TextField placeholder="false" />
          </FormField>
          <FormField name="enabled">
            {({ field }) => (
              <Row alignItems="center" gap="3">
                <Switch isSelected={field.value} onChange={field.onChange} />
                <Text>{text.enabled}</Text>
              </Row>
            )}
          </FormField>
          <FormField name="rolloutEnabled">
            {({ field }) => (
              <Row alignItems="center" gap="3">
                <Switch isSelected={field.value} onChange={field.onChange} />
                <Text>{text.rollout}</Text>
              </Row>
            )}
          </FormField>
          {watch('rolloutEnabled') && (
            <Row gap>
              <FormField name="rolloutValue" label={text.rolloutValue} rules={{ required: true }}>
                <TextField />
              </FormField>
              <FormField name="rolloutPercent" label={text.rolloutPercent}>
                {({ field }) => (
                  <NumberField
                    minValue={0}
                    maxValue={100}
                    value={field.value}
                    onChange={field.onChange}
                  />
                )}
              </FormField>
            </Row>
          )}
          <FormButtons>
            <Button onPress={onClose} isDisabled={isPending}>
              {text.cancel}
            </Button>
            <FormSubmitButton isDisabled={isPending}>{text.save}</FormSubmitButton>
          </FormButtons>
        </>
      )}
    </Form>
  );
}
