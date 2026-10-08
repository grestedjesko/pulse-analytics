import { z } from 'zod';
import { parseRequest } from '@/lib/request';
import { badRequest, json, notFound, unauthorized } from '@/lib/response';
import { canViewWebsite } from '@/permissions';
import { getWebsiteExperiment } from '@/queries/prisma/experiment';
import { getVariationRecordings } from '@/queries/sql/experiments/getVariationRecordings';

const schema = z.object({ variation: z.string().min(1) });

export async function GET(
  request: Request,
  { params }: { params: Promise<{ websiteId: string; experimentId: string }> },
) {
  const { auth, query, error } = await parseRequest(request, schema);

  if (error) {
    return error();
  }

  const { websiteId, experimentId } = await params;

  if (!(await canViewWebsite(auth, websiteId))) {
    return unauthorized();
  }

  const experiment = await getWebsiteExperiment(websiteId, experimentId);

  if (!experiment) {
    return notFound();
  }

  const variations = experiment.variations as { key: string }[];

  if (!variations.some(v => v.key === query.variation)) {
    return badRequest({ message: `Unknown variation "${query.variation}".` });
  }

  if (!experiment.startedAt) {
    return json({ data: [] });
  }

  const data = await getVariationRecordings(
    websiteId,
    experiment.key,
    query.variation,
    experiment.startedAt,
    experiment.endedAt ?? new Date(),
  );

  return json({ data });
}
