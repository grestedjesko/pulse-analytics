import { z } from 'zod';
import { uuid } from '@/lib/crypto';
import { analyzeExperimentRun } from '@/lib/experiments/analysis';
import { EXPERIMENT_DIMENSIONS } from '@/lib/experiments/rules';
import { StatsEngineError } from '@/lib/experiments/stats';
import { parseRequest } from '@/lib/request';
import { json, notFound, unauthorized } from '@/lib/response';
import { canViewWebsite } from '@/permissions';
import {
  createExperimentSnapshot,
  getLatestExperimentSnapshot,
  getWebsiteExperiment,
} from '@/queries/prisma/experiment';

// Results are recomputed at most this often unless refresh=1 is passed.
const SNAPSHOT_TTL_MS = 60 * 60 * 1000;

const schema = z.object({
  refresh: z.string().optional(),
  dimension: z.enum(EXPERIMENT_DIMENSIONS).optional(),
});

type Snapshot = { createdAt: Date | null; endDate: Date };

function isCurrent(
  snapshot: Snapshot | null,
  experiment: { status: string; endedAt: Date | null },
) {
  if (!snapshot) return false;

  // A completed experiment no longer changes once its whole run is covered.
  if (experiment.status === 'completed' && experiment.endedAt) {
    return new Date(snapshot.endDate) >= new Date(experiment.endedAt);
  }

  return Date.now() - new Date(snapshot.createdAt ?? 0).getTime() < SNAPSHOT_TTL_MS;
}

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

  if (!experiment.startedAt) {
    return json({ snapshot: null });
  }

  const latest = await getLatestExperimentSnapshot(experimentId, query.dimension ?? null);

  if (query.refresh !== '1' && isCurrent(latest, experiment)) {
    return json({ snapshot: latest });
  }

  try {
    const computed = query.dimension
      ? await analyzeExperimentRun(experiment as any, new Date(), query.dimension)
      : await analyzeExperimentRun(experiment as any);
    const snapshot = await createExperimentSnapshot({
      id: uuid(),
      experimentId,
      ...computed,
    } as any);

    return json({ snapshot });
  } catch (e) {
    if (e instanceof StatsEngineError) {
      // Numbers saved earlier are better than none; the UI says they are old.
      if (latest) {
        return json({ snapshot: latest, engineError: e.message });
      }

      return Response.json(
        { error: { message: e.message, code: 'stats-engine', status: 502 } },
        { status: 502 },
      );
    }
    throw e;
  }
}
