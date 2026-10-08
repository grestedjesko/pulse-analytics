import {
  assertExperimentEditable,
  ExperimentRuleError,
  experimentInputSchema,
} from '@/lib/experiments/rules';
import { parseRequest } from '@/lib/request';
import { badRequest, json, notFound, ok, unauthorized } from '@/lib/response';
import { canUpdateWebsite, canViewWebsite } from '@/permissions';
import {
  deleteExperiment,
  getWebsiteExperiment,
  getWebsiteExperimentByKey,
  updateExperiment,
} from '@/queries/prisma/experiment';

type Params = { params: Promise<{ websiteId: string; experimentId: string }> };

const updateSchema = experimentInputSchema.partial();

export async function GET(request: Request, { params }: Params) {
  const { auth, error } = await parseRequest(request);

  if (error) {
    return error();
  }

  const { websiteId, experimentId } = await params;

  if (!(await canViewWebsite(auth, websiteId))) {
    return unauthorized();
  }

  const experiment = await getWebsiteExperiment(websiteId, experimentId);

  return experiment ? json(experiment) : notFound();
}

export async function POST(request: Request, { params }: Params) {
  const { auth, body, error } = await parseRequest(request, updateSchema);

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

  try {
    assertExperimentEditable(experiment as any, body);
  } catch (e) {
    if (e instanceof ExperimentRuleError) {
      return badRequest({ message: e.message });
    }
    throw e;
  }

  if (body.key && body.key !== experiment.key) {
    if (await getWebsiteExperimentByKey(websiteId, body.key)) {
      return badRequest({ message: `Experiment "${body.key}" already exists.` });
    }
  }

  return json(await updateExperiment(experimentId, body));
}

export async function DELETE(request: Request, { params }: Params) {
  const { auth, error } = await parseRequest(request);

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

  // Started experiments keep their history; complete them instead.
  if (experiment.status !== 'draft') {
    return badRequest({ message: 'Only draft experiments can be deleted.' });
  }

  await deleteExperiment(experimentId);

  return ok();
}
