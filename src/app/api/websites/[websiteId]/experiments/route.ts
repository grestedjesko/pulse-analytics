import { z } from 'zod';
import { uuid } from '@/lib/crypto';
import { type ExperimentForView, summarizeSnapshot } from '@/lib/experiments/present';
import { experimentInputSchema } from '@/lib/experiments/rules';
import { parseRequest } from '@/lib/request';
import { badRequest, json, unauthorized } from '@/lib/response';
import { canUpdateWebsite, canViewWebsite } from '@/permissions';
import {
  createExperiment,
  createExperimentWithFlag,
  getWebsiteExperimentByKey,
  getWebsiteExperiments,
  getWebsiteFlag,
  getWebsiteFlagByKey,
} from '@/queries/prisma/experiment';

// Without a flag the experiment gets its own, with the same key.
const createSchema = experimentInputSchema.extend({ flagId: z.uuid().optional() });

export async function GET(
  request: Request,
  { params }: { params: Promise<{ websiteId: string }> },
) {
  const { auth, error } = await parseRequest(request);

  if (error) {
    return error();
  }

  const { websiteId } = await params;

  if (!(await canViewWebsite(auth, websiteId))) {
    return unauthorized();
  }

  const experiments = await getWebsiteExperiments(websiteId);

  return json({
    data: experiments.map(({ snapshots, ...experiment }) => ({
      ...experiment,
      summary: summarizeSnapshot(experiment as unknown as ExperimentForView, snapshots?.[0]),
    })),
  });
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ websiteId: string }> },
) {
  const { auth, body, error } = await parseRequest(request, createSchema);

  if (error) {
    return error();
  }

  const { websiteId } = await params;

  if (!(await canUpdateWebsite(auth, websiteId))) {
    return unauthorized();
  }

  if (body.flagId && !(await getWebsiteFlag(websiteId, body.flagId))) {
    return badRequest({ message: 'Flag not found for this website.' });
  }

  if (await getWebsiteExperimentByKey(websiteId, body.key)) {
    return badRequest({ message: `Experiment "${body.key}" already exists.` });
  }

  const { flagId, ...input } = body;
  const experiment = {
    id: uuid(),
    websiteId,
    createdBy: auth.user.id,
    status: 'draft',
    ...input,
  };

  if (flagId) {
    return json(await createExperiment({ ...experiment, flagId }));
  }

  if (await getWebsiteFlagByKey(websiteId, body.key)) {
    return badRequest({
      message: `Flag "${body.key}" already exists; choose it for the experiment instead.`,
    });
  }

  return json(
    await createExperimentWithFlag(
      {
        id: uuid(),
        websiteId,
        createdBy: auth.user.id,
        key: body.key,
        description: body.name,
        enabled: true,
        defaultValue: body.variations[0].value,
      },
      experiment,
    ),
  );
}
