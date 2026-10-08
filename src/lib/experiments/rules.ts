import { z } from 'zod';
import type { ExperimentStatus } from './features';

export class ExperimentRuleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ExperimentRuleError';
  }
}

// Person attributes results can be broken down by: session columns, taken
// from the session of the person's first exposure.
export const EXPERIMENT_DIMENSIONS = ['os', 'country', 'device'] as const;

export type ExperimentDimension = (typeof EXPERIMENT_DIMENSIONS)[number];

const keySchema = z
  .string()
  .max(100)
  .regex(/^[a-z0-9][a-z0-9_-]*$/, 'Use lowercase letters, digits, "-" and "_".');

export const flagInputSchema = z.object({
  key: keySchema,
  description: z.string().max(500).optional(),
  enabled: z.boolean().optional(),
  defaultValue: z.json(),
  rollout: z
    .object({ value: z.json(), percent: z.number().min(0).max(100) })
    .nullable()
    .optional(),
});

const variationSchema = z.object({
  key: keySchema,
  name: z.string().min(1).max(100),
  value: z.json(),
  weight: z.number().positive(),
});

// Umami limits: website_event.event_name is varchar(50), url_path and
// event_data.data_key are varchar(500).
const eventName = z.string().min(1).max(50);
const urlPath = z.string().min(1).max(500);

const metricBase = {
  id: keySchema,
  name: z.string().min(1).max(200),
  role: z.enum(['primary', 'secondary', 'guardrail']).default('secondary'),
  // Lower is better (e.g. errors, cancellations).
  inverse: z.boolean().optional(),
};

const funnelStepSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('event'), value: eventName }),
  z.object({ type: z.literal('path'), value: urlPath }),
]);

export const metricSchema = z.discriminatedUnion('type', [
  // Share of participants who did the event after their first exposure.
  z.object({ ...metricBase, type: z.literal('event'), event: eventName }),
  // Share of participants who viewed the page after their first exposure.
  z.object({ ...metricBase, type: z.literal('path'), path: urlPath }),
  // Sum per participant of a numeric event property, e.g. revenue.
  z.object({
    ...metricBase,
    type: z.literal('value'),
    event: eventName,
    property: z.string().min(1).max(500),
  }),
  // Share of participants who completed every step in order.
  z.object({
    ...metricBase,
    type: z.literal('funnel'),
    steps: z.array(funnelStepSchema).min(2).max(10),
  }),
]);

export type MetricDefinition = z.infer<typeof metricSchema>;

export const experimentInputSchema = z.object({
  key: keySchema,
  name: z.string().min(1).max(200),
  hypothesis: z.string().max(2000).optional(),
  coverage: z.number().gt(0).max(1),
  variations: z
    .array(variationSchema)
    .min(2)
    .refine(list => new Set(list.map(v => v.key)).size === list.length, {
      message: 'Variation keys must be unique.',
    }),
  metrics: z
    .array(metricSchema)
    .max(20)
    .refine(list => new Set(list.map(m => m.id)).size === list.length, {
      message: 'Metric ids must be unique.',
    })
    .optional(),
});

interface ExperimentState {
  key: string;
  status: ExperimentStatus;
  coverage: number;
  variations: { key: string; value: unknown; weight: number }[];
  startedAt: Date | null;
  flagId?: string;
}

const TRANSITIONS: Record<ExperimentStatus, ExperimentStatus[]> = {
  draft: ['running'],
  running: ['paused', 'completed'],
  paused: ['running', 'completed'],
  completed: [],
};

export function transitionExperiment(
  experiment: ExperimentState,
  next: ExperimentStatus,
  now: Date,
  winner: string | null = null,
) {
  if (!TRANSITIONS[experiment.status].includes(next)) {
    throw new ExperimentRuleError(
      `Cannot move an experiment from ${experiment.status} to ${next}.`,
    );
  }

  if (next === 'running') {
    return experiment.startedAt ? { status: next } : { status: next, startedAt: now };
  }

  if (next === 'completed') {
    if (winner && !experiment.variations.some(v => v.key === winner)) {
      throw new ExperimentRuleError(`Winner "${winner}" is not a variation of this experiment.`);
    }

    return { status: next, endedAt: now, winner };
  }

  return { status: next };
}

// Fields that decide who sees which variation. Changing them after the start
// would reassign people mid-test and invalidate the results.
function assignment(fields: {
  key?: string;
  coverage?: number;
  flagId?: string;
  variations?: { key: string; value: unknown; weight: number }[];
}) {
  return {
    key: fields.key,
    coverage: fields.coverage,
    flagId: fields.flagId,
    variations: fields.variations?.map(({ key, value, weight }) => ({ key, value, weight })),
  };
}

export function assertExperimentEditable(
  experiment: ExperimentState,
  changes: Record<string, unknown>,
) {
  if (experiment.status === 'draft') return;

  const current = assignment(experiment);
  const next = assignment(changes as Parameters<typeof assignment>[0]);

  for (const field of Object.keys(current) as (keyof typeof current)[]) {
    if (next[field] === undefined) continue;

    if (JSON.stringify(next[field]) !== JSON.stringify(current[field])) {
      throw new ExperimentRuleError(
        `Cannot change ${field} after the experiment has started; start a new experiment instead.`,
      );
    }
  }
}
