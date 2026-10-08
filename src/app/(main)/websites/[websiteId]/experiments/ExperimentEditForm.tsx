import {
  Button,
  Column,
  Form,
  FormButtons,
  FormField,
  FormFieldArray,
  FormSubmitButton,
  Grid,
  Icon,
  Label,
  ListItem,
  NumberField,
  Row,
  Select,
  Switch,
  Text,
  Textarea,
  TextField,
} from '@umami/react-zen';
import { useExperimentText, useFlagsQuery } from '@/components/experiments/hooks';
import { useUpdateQuery } from '@/components/hooks';
import { Plus, X } from '@/components/icons';
import type { MetricDefinition } from '@/lib/experiments/rules';
import {
  assignMetricIds,
  formatFlagValue,
  formatFunnelSteps,
  parseFlagValue,
  parseFunnelSteps,
} from '@/lib/experiments/values';

export interface ExperimentRecord {
  id: string;
  flagId: string;
  key: string;
  name: string;
  hypothesis?: string | null;
  status: 'draft' | 'running' | 'paused' | 'completed';
  coverage: number;
  variations: { key: string; name: string; value: unknown; weight: number }[];
  metrics: MetricDefinition[] | null;
  winner?: string | null;
  startedAt?: string | null;
  endedAt?: string | null;
  flag?: { key: string };
}

type MetricFormValue = {
  id?: string;
  name: string;
  type: MetricDefinition['type'];
  role: MetricDefinition['role'];
  inverse: boolean;
  target: string;
  property: string;
};

function toMetricForm(metric: MetricDefinition): MetricFormValue {
  return {
    id: metric.id,
    name: metric.name,
    type: metric.type,
    role: metric.role,
    inverse: !!metric.inverse,
    property: metric.type === 'value' ? metric.property : '',
    target:
      metric.type === 'funnel'
        ? formatFunnelSteps(metric.steps)
        : metric.type === 'path'
          ? metric.path
          : metric.event,
  };
}

function fromMetricForm(metric: MetricFormValue & { id: string }): MetricDefinition {
  const base = {
    id: metric.id,
    name: metric.name,
    role: metric.role,
    inverse: metric.inverse || undefined,
  };

  switch (metric.type) {
    case 'path':
      return { ...base, type: 'path', path: metric.target.trim() };
    case 'value':
      return {
        ...base,
        type: 'value',
        event: metric.target.trim(),
        property: metric.property.trim(),
      };
    case 'funnel':
      return { ...base, type: 'funnel', steps: parseFunnelSteps(metric.target) };
    default:
      return { ...base, type: 'event', event: metric.target.trim() };
  }
}

export function ExperimentEditForm({
  websiteId,
  experiment,
  onClose,
}: {
  websiteId: string;
  experiment?: ExperimentRecord;
  onClose?: () => void;
}) {
  const text = useExperimentText();
  const { data: flags } = useFlagsQuery(websiteId);
  const { mutateAsync, error, isPending, touch } = useUpdateQuery(
    `/websites/${websiteId}/experiments${experiment ? `/${experiment.id}` : ''}`,
  );
  // Assignment fields are locked once the experiment has started.
  const locked = !!experiment && experiment.status !== 'draft';

  const defaultValues = {
    flagId: experiment?.flagId ?? '',
    key: experiment?.key ?? '',
    name: experiment?.name ?? '',
    hypothesis: experiment?.hypothesis ?? '',
    coverage: Math.round((experiment?.coverage ?? 1) * 100),
    variations: (
      experiment?.variations ?? [
        { key: 'control', name: text.control, value: 'old', weight: 50 },
        { key: 'variant', name: 'B', value: 'new', weight: 50 },
      ]
    ).map(v => ({ ...v, value: formatFlagValue(v.value) })),
    metrics: (experiment?.metrics ?? []).map(toMetricForm),
  };

  const handleSubmit = async (data: typeof defaultValues) => {
    const payload: Record<string, unknown> = {
      name: data.name,
      hypothesis: data.hypothesis || undefined,
      metrics: assignMetricIds(data.metrics).map(fromMetricForm),
    };

    if (!locked) {
      Object.assign(payload, {
        flagId: data.flagId,
        key: data.key.trim(),
        coverage: Number(data.coverage) / 100,
        variations: data.variations.map(v => ({
          key: v.key.trim(),
          name: v.name,
          value: parseFlagValue(String(v.value)),
          weight: Number(v.weight),
        })),
      });
    }

    await mutateAsync(payload, {
      onSuccess: () => {
        touch('experiments');
        onClose?.();
      },
    });
  };

  return (
    <Form onSubmit={handleSubmit} error={error?.message} defaultValues={defaultValues}>
      {({ watch }) => (
        <Column gap="4">
          <Grid columns="1fr 1fr" gap>
            <FormField name="name" label={text.name} rules={{ required: true }}>
              <TextField autoFocus={!experiment} />
            </FormField>
            <FormField name="key" label={text.key} rules={{ required: true }}>
              <TextField isReadOnly={locked} placeholder="topup-packages" />
            </FormField>
          </Grid>
          <FormField name="hypothesis" label={text.hypothesis}>
            <Textarea />
          </FormField>
          <Grid columns="1fr 1fr" gap>
            <FormField name="flagId" label={text.flag} rules={{ required: true }}>
              <Select isDisabled={locked}>
                {(flags?.data ?? []).map((flag: { id: string; key: string }) => (
                  <ListItem key={flag.id} id={flag.id}>
                    {flag.key}
                  </ListItem>
                ))}
              </Select>
            </FormField>
            <FormField name="coverage" label={text.coverage}>
              {({ field }) => (
                <NumberField
                  minValue={1}
                  maxValue={100}
                  isDisabled={locked}
                  value={field.value}
                  onChange={field.onChange}
                />
              )}
            </FormField>
          </Grid>

          <FormFieldArray name="variations">
            {({ fields, append, remove }) => (
              <Column gap="2">
                <Label>{text.variations}</Label>
                {locked && <Text color="muted">{text.lockedWhileRunning}</Text>}
                {fields.map((field: { id: string }, index: number) => (
                  <Grid key={field.id} columns="1fr 1fr 1fr 90px auto" gap="2" alignItems="end">
                    <FormField name={`variations.${index}.key`} label={text.key}>
                      <TextField isReadOnly={locked} />
                    </FormField>
                    <FormField name={`variations.${index}.name`} label={text.name}>
                      <TextField isReadOnly={locked} />
                    </FormField>
                    <FormField name={`variations.${index}.value`} label={text.value}>
                      <TextField isReadOnly={locked} />
                    </FormField>
                    <FormField name={`variations.${index}.weight`} label={text.weight}>
                      <TextField isReadOnly={locked} />
                    </FormField>
                    <Button
                      variant="quiet"
                      isDisabled={locked || fields.length <= 2}
                      onPress={() => remove(index)}
                    >
                      <Icon size="sm">
                        <X />
                      </Icon>
                    </Button>
                  </Grid>
                ))}
                {!locked && (
                  <Row>
                    <Button
                      variant="quiet"
                      onPress={() =>
                        append({ key: `v${fields.length + 1}`, name: '', value: '', weight: 50 })
                      }
                    >
                      <Icon size="sm">
                        <Plus />
                      </Icon>
                      <Text>{text.addVariation}</Text>
                    </Button>
                  </Row>
                )}
              </Column>
            )}
          </FormFieldArray>

          <FormFieldArray name="metrics">
            {({ fields, append, remove }) => (
              <Column gap="2">
                <Label>{text.metrics}</Label>
                {fields.map((field: { id: string }, index: number) => {
                  const type = watch(`metrics.${index}.type`);
                  return (
                    <Column key={field.id} gap="2" padding="3" border borderRadius>
                      <Grid columns="1fr 160px 160px auto" gap="2" alignItems="end">
                        <FormField
                          name={`metrics.${index}.name`}
                          label={text.name}
                          rules={{ required: true }}
                        >
                          <TextField />
                        </FormField>
                        <FormField name={`metrics.${index}.type`} label={text.metricType}>
                          <Select>
                            <ListItem id="event">{text.metricEvent}</ListItem>
                            <ListItem id="path">{text.metricPath}</ListItem>
                            <ListItem id="value">{text.metricValue}</ListItem>
                            <ListItem id="funnel">{text.metricFunnel}</ListItem>
                          </Select>
                        </FormField>
                        <FormField name={`metrics.${index}.role`} label={text.role}>
                          <Select>
                            <ListItem id="primary">{text.primary}</ListItem>
                            <ListItem id="secondary">{text.secondary}</ListItem>
                            <ListItem id="guardrail">{text.guardrail}</ListItem>
                          </Select>
                        </FormField>
                        <Button variant="quiet" onPress={() => remove(index)}>
                          <Icon size="sm">
                            <X />
                          </Icon>
                        </Button>
                      </Grid>
                      {type === 'funnel' ? (
                        <FormField
                          name={`metrics.${index}.target`}
                          label={`${text.funnel}: ${text.step}`}
                          rules={{ required: true }}
                        >
                          <Textarea
                            placeholder={'purchase_modal_opened\n/topup\npayment_completed'}
                          />
                        </FormField>
                      ) : (
                        <Grid columns={type === 'value' ? '1fr 1fr' : '1fr'} gap="2">
                          <FormField
                            name={`metrics.${index}.target`}
                            label={type === 'path' ? text.metricPath : text.metricEvent}
                            rules={{ required: true }}
                          >
                            <TextField
                              placeholder={type === 'path' ? '/topup' : 'payment_completed'}
                            />
                          </FormField>
                          {type === 'value' && (
                            <FormField
                              name={`metrics.${index}.property`}
                              label={text.property}
                              rules={{ required: true }}
                            >
                              <TextField placeholder="amount" />
                            </FormField>
                          )}
                        </Grid>
                      )}
                      <FormField name={`metrics.${index}.inverse`}>
                        {({ field: inverse }) => (
                          <Row alignItems="center" gap="3">
                            <Switch isSelected={inverse.value} onChange={inverse.onChange} />
                            <Text>{text.lowerIsBetter}</Text>
                          </Row>
                        )}
                      </FormField>
                    </Column>
                  );
                })}
                <Row>
                  <Button
                    variant="quiet"
                    onPress={() =>
                      append({
                        name: '',
                        type: 'event',
                        role: fields.length ? 'secondary' : 'primary',
                        inverse: false,
                        target: '',
                        property: '',
                      })
                    }
                  >
                    <Icon size="sm">
                      <Plus />
                    </Icon>
                    <Text>{text.addMetric}</Text>
                  </Button>
                </Row>
              </Column>
            )}
          </FormFieldArray>

          <FormButtons>
            <Button onPress={onClose} isDisabled={isPending}>
              {text.cancel}
            </Button>
            <FormSubmitButton isDisabled={isPending}>{text.save}</FormSubmitButton>
          </FormButtons>
        </Column>
      )}
    </Form>
  );
}
