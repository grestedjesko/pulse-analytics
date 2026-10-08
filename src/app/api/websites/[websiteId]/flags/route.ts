import { uuid } from '@/lib/crypto';
import { flagInputSchema } from '@/lib/experiments/rules';
import { parseRequest } from '@/lib/request';
import { badRequest, json, unauthorized } from '@/lib/response';
import { canUpdateWebsite, canViewWebsite } from '@/permissions';
import { createFlag, getWebsiteFlagByKey, getWebsiteFlags } from '@/queries/prisma/experiment';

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

  return json({ data: await getWebsiteFlags(websiteId) });
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ websiteId: string }> },
) {
  const { auth, body, error } = await parseRequest(request, flagInputSchema);

  if (error) {
    return error();
  }

  const { websiteId } = await params;

  if (!(await canUpdateWebsite(auth, websiteId))) {
    return unauthorized();
  }

  if (await getWebsiteFlagByKey(websiteId, body.key)) {
    return badRequest({ message: `Flag "${body.key}" already exists.` });
  }

  const flag = await createFlag({
    id: uuid(),
    websiteId,
    createdBy: auth.user.id,
    key: body.key,
    description: body.description,
    enabled: body.enabled ?? true,
    defaultValue: body.defaultValue,
    rollout: body.rollout ?? null,
  });

  return json(flag);
}
