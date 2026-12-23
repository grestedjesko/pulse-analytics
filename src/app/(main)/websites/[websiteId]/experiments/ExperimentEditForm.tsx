import {
  Button,
  Column,
  Form,
  FormButtons,
  FormField,
  FormFieldArray,
  FormSubmitButton,
  Grid,
  ListItem,
  NumberField,
  Row,
  Select,
  Switch,
  Text,
  Textarea,
  TextField,
} from '@umami/react-zen';
import { type ReactNode, useRef } from 'react';
import { Panel } from '@/components/common/Panel';
import { variationColor } from '@/components/experiments/colors';
import { useExperimentText, useFlagsQuery } from '@/components/experiments/hooks';
import { useUpdateQuery } from '@/components/hooks';
import type { MetricDefinition } from '@/lib/experiments/rules';
import {
  assignMetricIds,
  evenShare,
  formatFlagValue,
  formatFunnelSteps,
  isFullSplit,
  parseFlagValue,
  parseFunnelSteps,
  slugifyKey,
  toShares,
  weightTotal,
} from '@/lib/experiments/values';
import styles from './ExperimentEditForm.module.css';
import { PropertySuggestField, ValueSuggestField } from './SuggestFields';

// Not a uuid, so it cannot clash with a flag id.
const NEW_FLAG = 'new';

const METRIC_HINTS = {
  event: 'metricEventHint',
  path: 'metricPathHint',
  value: 'metricValueHint',
  funnel: 'metricFunnelHint',
} as const;

const emptyMetric = (role: MetricDefinition['role']): MetricFormValue => ({
  name: '',
  type: 'event',
  role,
  inverse: false,
  target: '',
  property: '',
});

const toWeight = (weight: unknown) => Number(String(weight).replace(',', '.'));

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

function Section({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <section className={styles.section}>
      <div>
        <h3 className={styles.heading}>{title}</h3>
        <p className={styles.hint}>{hint}</p>
      </div>
      {children}
    </section>
  );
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
  // The key follows the name until it is typed by hand.
  const keyEdited = useRef(false);

  const variations = experiment?.variations ?? [
    { key: 'control', name: text.control, value: 'old', weight: 50 },
    { key: 'variant', name: 'B', value: 'new', weight: 50 },
  ];
  const shares = toShares(variations.map(v => v.weight));

  const defaultValues = {
    flagId: experiment?.flagId ?? NEW_FLAG,
    key: experiment?.key ?? '',
    name: experiment?.name ?? '',
    hypothesis: experiment?.hypothesis ?? '',
    coverage: Math.round((experiment?.coverage ?? 1) * 100),
    variations: variations.map((v, i) => ({
      ...v,
      value: formatFlagValue(v.value),
      weight: shares[i],
    })),
    metrics: experiment ? (experiment.metrics ?? []).map(toMetricForm) : [emptyMetric('primary')],
  };

  const handleSubmit = async (data: typeof defaultValues) => {
    const payload: Record<string, unknown> = {
      name: data.name,
      hypothesis: data.hypothesis || undefined,
      metrics: assignMetricIds(data.metrics).map(fromMetricForm),
    };

    if (!locked) {
      Object.assign(payload, {
        ...(data.flagId !== NEW_FLAG && { flagId: data.flagId }),
        key: data.key.trim(),
        coverage: Number(data.coverage) / 100,
        variations: data.variations.map(v => ({
          key: v.key.trim(),
          name: v.name,
          value: parseFlagValue(String(v.value)),
          weight: toWeight(v.weight),
        })),
      });
    }

    await mutateAsync(payload, {
      onSuccess: () => {
        touch('experiments');
        touch('flags');
        onClose?.();
      },
    });
  };

  return (
    <Form onSubmit={handleSubmit} error={error?.message} defaultValues={defaultValues}>
      {({ watch, setValue }) => {
        const weights: number[] = watch('variations').map((v: { weight: unknown }) =>
          toWeight(v.weight),
        );
        const badSplit = !locked && !isFullSplit(weights);
        const setShares = (count: number) => {
          for (let i = 0; i < count; i++) {
            setValue(`variations.${i}.weight`, evenShare(count));
          }
        };

        return (
          <div className={styles.sections}>
            <Section title={text.whatWeTest} hint={text.whatWeTestHint}>
              <div className={styles.two}>
                <FormField
                  name="name"
                  label={text.name}
                  rules={{
                    required: true,
                    onChange: e => {
                      if (!experiment && !keyEdited.current) {
                        setValue('key', slugifyKey(e.target.value));
                      }
                    },
                  }}
                >
                  <TextField autoFocus={!experiment} />
                </FormField>
                <FormField
                  name="key"
                  label={text.key}
                  rules={{
                    required: true,
                    onChange: e => {
                      keyEdited.current = !!e.target.value;
                    },
                  }}
                >
                  <TextField isReadOnly={locked} placeholder="topup-packages" />
                </FormField>
              </div>
              <FormField name="hypothesis" label={text.hypothesis}>
                <Textarea />
              </FormField>
            </Section>

            <Section
              title={text.whoSees}
              hint={locked ? text.lockedWhileRunning : text.whoSeesHint}
            >
              <div className={styles.two}>
                <Column gap="1">
                  <FormField name="flagId" label={text.flag} rules={{ required: true }}>
                    <Select isDisabled={locked}>
                      {[
                        ...(experiment ? [] : [{ id: NEW_FLAG, key: text.newFlagAuto }]),
                        ...(flags?.data ?? []),
                      ].map((flag: { id: string; key: string }) => (
                        <ListItem key={flag.id} id={flag.id}>
                          {flag.key}
                        </ListItem>
                      ))}
                    </Select>
                  </FormField>
                  {watch('flagId') === NEW_FLAG && (
                    <Text color="muted">{text.newFlagAutoHint}</Text>
                  )}
                </Column>
                <Column gap="1">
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
                  <Text color="muted">{text.coverageHint}</Text>
                </Column>
              </div>

              <FormFieldArray name="variations">
                {({ fields, append, remove }) => (
                  <div className={styles.variations}>
                    <div className={styles.split} aria-hidden>
                      {weights.map((weight, index) => (
                        <div
                          key={index}
                          style={{
                            flex: Math.max(weight || 0, 0),
                            background: variationColor(index),
                          }}
                        />
                      ))}
                    </div>
                    <div className={`${styles.variation} ${styles.columns}`} aria-hidden>
                      <span />
                      <span>{text.key}</span>
                      <span>{text.name}</span>
                      <span>{text.value}</span>
                      <span>{text.trafficShare}</span>
                    </div>
                    {fields.map((field: { id: string }, index: number) => (
                      <div key={field.id} className={styles.variation}>
                        <span
                          className={styles.swatch}
                          style={{ background: variationColor(index) }}
                        />
                        {(
                          [
                            ['key', text.key],
                            ['name', text.name],
                            ['value', text.value],
                            ['weight', text.trafficShare],
                          ] as const
                        ).map(([name, label]) => (
                          <FormField key={name} name={`variations.${index}.${name}`}>
                            <TextField
                              isReadOnly={locked}
                              placeholder={label}
                              aria-label={`${text.variation} ${index + 1}: ${label}`}
                            />
                          </FormField>
                        ))}
                        {!locked && fields.length > 2 && (
                          <Button
                            variant="quiet"
                            onPress={() => {
                              remove(index);
                              setShares(fields.length - 1);
                            }}
                          >
                            <Text color="muted">{text.remove}</Text>
                          </Button>
                        )}
                      </div>
                    ))}
                    {!locked && (
                      <Row alignItems="center" gap="2" wrap="wrap">
                        <Button
                          onPress={() => {
                            const count = fields.length + 1;
                            append({
                              key: `v${count}`,
                              name: '',
                              value: '',
                              weight: evenShare(count),
                            });
                            setShares(count);
                          }}
                        >
                          {text.addVariation}
                        </Button>
                        <Button variant="quiet" onPress={() => setShares(fields.length)}>
                          {text.splitEvenly}
                        </Button>
                      </Row>
                    )}
                    {badSplit && (
                      <Text role="alert">
                        {`${text.weightsMustBe100} ${text.weightsTotal}: ${weightTotal(weights)}%.`}
                      </Text>
                    )}
                  </div>
                )}
              </FormFieldArray>
            </Section>

            <Section title={text.howWeMeasure} hint={text.howWeMeasureHint}>
              <FormFieldArray name="metrics">
                {({ fields, append, remove }) => (
                  <Column gap="2">
                    {fields.map((field: { id: string }, index: number) => {
                      const type = watch(`metrics.${index}.type`);
                      return (
                        <Panel key={field.id} className={styles.metric}>
                          <div className={styles.metricHead}>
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
                          </div>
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
                                {({ field: target }) => (
                                  <ValueSuggestField
                                    key={type}
                                    websiteId={websiteId}
                                    type={type === 'path' ? 'path' : 'event'}
                                    placeholder={type === 'path' ? '/topup' : 'payment_completed'}
                                    value={target.value}
                                    onChange={target.onChange}
                                  />
                                )}
                              </FormField>
                              {type === 'value' && (
                                <FormField
                                  name={`metrics.${index}.property`}
                                  label={text.property}
                                  rules={{ required: true }}
                                >
                                  <PropertySuggestField
                                    websiteId={websiteId}
                                    eventName={watch(`metrics.${index}.target`)}
                                  />
                                </FormField>
                              )}
                            </Grid>
                          )}
                          <Text color="muted">
                            {text[METRIC_HINTS[type as MetricDefinition['type']]]}
                          </Text>
                          <div className={styles.metricFoot}>
                            <FormField name={`metrics.${index}.inverse`}>
                              {({ field: inverse }) => (
                                <Row alignItems="center" gap="3">
                                  <Switch isSelected={inverse.value} onChange={inverse.onChange} />
                                  <Text>{text.lowerIsBetter}</Text>
                                </Row>
                              )}
                            </FormField>
                            <Button variant="quiet" onPress={() => remove(index)}>
                              <Text color="muted">{text.remove}</Text>
                            </Button>
                          </div>
                        </Panel>
                      );
                    })}
                    <Row>
                      <Button
                        onPress={() => append(emptyMetric(fields.length ? 'secondary' : 'primary'))}
                      >
                        {text.addMetric}
                      </Button>
                    </Row>
                  </Column>
                )}
              </FormFieldArray>
            </Section>

            <FormButtons>
              <Button onPress={onClose} isDisabled={isPending}>
                {text.cancel}
              </Button>
              <FormSubmitButton isDisabled={isPending || badSplit}>{text.save}</FormSubmitButton>
            </FormButtons>
          </div>
        );
      }}
    </Form>
  );
}
