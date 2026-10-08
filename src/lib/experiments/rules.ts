import { z } from 'zod';
import type { ExperimentStatus } from './features';

export class ExperimentRuleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ExperimentRuleError';
  }
}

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
