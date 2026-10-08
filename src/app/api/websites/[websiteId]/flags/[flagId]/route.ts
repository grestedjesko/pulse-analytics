import { flagInputSchema } from '@/lib/experiments/rules';
import { parseRequest } from '@/lib/request';
import { badRequest, json, notFound, ok, unauthorized } from '@/lib/response';
import { canUpdateWebsite, canViewWebsite } from '@/permissions';
import { deleteFlag, getWebsiteFlag, updateFlag } from '@/queries/prisma/experiment';

type Params = { params: Promise<{ websiteId: string; flagId: string }> };

export async function GET(request: Request, { params }: Params) {
  const { auth, error } = await parseRequest(request);

  if (error) {
    return error();
  }

  const { websiteId, flagId } = await params;

  if (!(await canViewWebsite(auth, websiteId))) {
    return unauthorized();
  }

  const flag = await getWebsiteFlag(websiteId, flagId);

  return flag ? json(flag) : notFound();
}

export async function POST(request: Request, { params }: Params) {
  const { auth, body, error } = await parseRequest(request, flagInputSchema);

  if (error) {
    return error();
  }

  const { websiteId, flagId } = await params;

  if (!(await canUpdateWebsite(auth, websiteId))) {
    return unauthorized();
  }

  const flag = await getWebsiteFlag(websiteId, flagId);

  if (!flag) {
    return notFound();
  }

  // The miniapp and the backend read flags by key.
  if (body.key !== flag.key) {
    return badRequest({ message: 'A flag key cannot be changed; create a new flag instead.' });
  }

  const result = await updateFlag(flagId, {
    description: body.description,
    enabled: body.enabled,
    defaultValue: body.defaultValue,
    rollout: body.rollout ?? null,
  });

  return json(result);
}

export async function DELETE(request: Request, { params }: Params) {
  const { auth, error } = await parseRequest(request);

  if (error) {
    return error();
  }

  const { websiteId, flagId } = await params;

  if (!(await canUpdateWebsite(auth, websiteId))) {
    return unauthorized();
  }

  const flag = await getWebsiteFlag(websiteId, flagId);

  if (!flag) {
    return notFound();
  }

  if (flag.experiments.length) {
    return badRequest({ message: 'Delete the experiments of this flag first.' });
  }

  await deleteFlag(flagId);

  return ok();
}
