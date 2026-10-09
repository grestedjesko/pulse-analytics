import { z } from 'zod';
import type { MetricDefinition } from '@/lib/experiments/rules';
import { parseRequest } from '@/lib/request';
import { badRequest, json, notFound, unauthorized } from '@/lib/response';
import { timezoneParam } from '@/lib/schema';
import { canViewWebsite } from '@/permissions';
import { getWebsiteExperiment } from '@/queries/prisma/experiment';
import { getExperimentDaily } from '@/queries/sql/experiments/getExperimentDaily';

const schema = z.object({
  metric: z.string().optional(),
  timezone: timezoneParam.optional(),
});

// Cumulative participants and one metric (the primary by default) per day:
// the series behind the results chart.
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

  const metrics = (experiment.metrics as MetricDefinition[] | null) ?? [];
  const metric = query.metric
    ? metrics.find(m => m.id === query.metric)
    : (metrics.find(m => m.role === 'primary') ?? metrics[0] ?? null);

  if (metric === undefined) {
    return badRequest({ message: `Unknown metric "${query.metric}".` });
  }

  const summary = metric && { id: metric.id, name: metric.name, type: metric.type };

  if (!experiment.startedAt) {
    return json({ metric: summary, days: [] });
  }

  const days = await getExperimentDaily(
    websiteId,
    experiment.key,
    metric,
    experiment.startedAt,
    experiment.endedAt ?? new Date(),
    query.timezone ?? 'UTC',
  );

  return json({ metric: summary, days });
}
