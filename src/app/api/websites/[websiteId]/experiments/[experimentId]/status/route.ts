import { z } from 'zod';
import { ExperimentRuleError, transitionExperiment } from '@/lib/experiments/rules';
import { parseRequest } from '@/lib/request';
import { badRequest, json, notFound, unauthorized } from '@/lib/response';
import { canUpdateWebsite } from '@/permissions';
import {
  completeExperiment,
  getActiveFlagExperiment,
  getWebsiteExperiment,
  updateExperiment,
} from '@/queries/prisma/experiment';

const schema = z.object({
  status: z.enum(['running', 'paused', 'completed']),
  winner: z.string().nullable().optional(),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ websiteId: string; experimentId: string }> },
) {
  const { auth, body, error } = await parseRequest(request, schema);

  if (error) {
    return error();
  }

  const { websiteId, experimentId } = await params;

  if (!(await canUpdateWebsite(auth, websiteId))) {
    return unauthorized();
  }

  const experiment = await getWebsiteExperiment(websiteId, experimentId);

  if (!experiment) {
    return notFound();
  }

  let changes: ReturnType<typeof transitionExperiment>;

  try {
    changes = transitionExperiment(experiment as any, body.status, new Date(), body.winner ?? null);
  } catch (e) {
    if (e instanceof ExperimentRuleError) {
      return badRequest({ message: e.message });
    }
    throw e;
  }

  // The flag serves one experiment at a time.
  if (body.status === 'running') {
    const active = await getActiveFlagExperiment(experiment.flagId);

    if (active && active.id !== experiment.id) {
      return badRequest({ message: 'Another experiment is already active on this flag.' });
    }
  }

  if (body.status === 'completed') {
    const variations = experiment.variations as { key: string; value: unknown }[];
    const completed = await completeExperiment(
      experiment,
      changes as Parameters<typeof completeExperiment>[1],
      variations.find(v => v.key === body.winner),
    );

    return completed
      ? json(completed)
      : badRequest({ message: 'The experiment is already completed.' });
  }

  return json(await updateExperiment(experimentId, changes));
}
