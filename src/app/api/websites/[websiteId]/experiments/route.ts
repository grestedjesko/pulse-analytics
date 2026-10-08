import { z } from 'zod';
import { uuid } from '@/lib/crypto';
import { experimentInputSchema } from '@/lib/experiments/rules';
import { parseRequest } from '@/lib/request';
import { badRequest, json, unauthorized } from '@/lib/response';
import { canUpdateWebsite, canViewWebsite } from '@/permissions';
import {
  createExperiment,
  getWebsiteExperimentByKey,
  getWebsiteExperiments,
  getWebsiteFlag,
} from '@/queries/prisma/experiment';

const createSchema = experimentInputSchema.extend({ flagId: z.uuid() });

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

  return json({ data: await getWebsiteExperiments(websiteId) });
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

  if (!(await getWebsiteFlag(websiteId, body.flagId))) {
    return badRequest({ message: 'Flag not found for this website.' });
  }

  if (await getWebsiteExperimentByKey(websiteId, body.key)) {
    return badRequest({ message: `Experiment "${body.key}" already exists.` });
  }

  const experiment = await createExperiment({
    id: uuid(),
    websiteId,
    createdBy: auth.user.id,
    status: 'draft',
    ...body,
  });

  return json(experiment);
}
