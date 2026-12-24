import { serializeError } from 'serialize-error';
import { z } from 'zod';
import { getQueryFilters, parseRequest } from '@/lib/request';
import { json, serviceUnavailable, unauthorized } from '@/lib/response';
import { withDateRange } from '@/lib/schema';
import { canViewWebsite } from '@/permissions';
import { createSerialCache } from '@/queries/sql/business/cache';
import { isBusinessConnected } from '@/queries/sql/business/getBusinessReport';
import {
  type GenerationHistory,
  getGenerationHistory,
} from '@/queries/sql/business/getGenerationHistory';

const schema = withDateRange({
  type: z.string().max(100).optional(),
  model: z.string().max(200).optional(),
  status: z.string().max(100).optional(),
  search: z.string().max(100).optional(),
  page: z.coerce.number().int().positive().optional(),
  pageSize: z.coerce.number().int().positive().max(100).optional(),
});

// Short: the log should look fresh, and the cache mostly keeps parallel readers
// within the few connections of the app database role.
const CACHE_TTL_MS = 30 * 1000;

const cachedHistory = createSerialCache<GenerationHistory>(
  key => {
    const { startDate, endDate, ...rest } = JSON.parse(key);
    return getGenerationHistory({
      startDate: new Date(startDate),
      endDate: new Date(endDate),
      ...rest,
    });
  },
  { ttlMs: CACHE_TTL_MS },
);

// The log of generations from the app database, page by page.
export async function GET(
  request: Request,
  { params }: { params: Promise<{ websiteId: string }> },
) {
  const { auth, query, error } = await parseRequest(request, schema);

  if (error) {
    return error();
  }

  const { websiteId } = await params;

  if (!(await canViewWebsite(auth, websiteId))) {
    return unauthorized();
  }

  if (!(await isBusinessConnected())) {
    return json({ data: [], count: 0, page: 1, pageSize: query.pageSize ?? 20 });
  }

  const { startDate, endDate } = await getQueryFilters(query, websiteId);
  const { type, model, status, search, page, pageSize } = query;
  const key = JSON.stringify({
    startDate,
    endDate,
    type,
    model,
    status,
    search,
    page,
    pageSize,
  });

  try {
    return json(await cachedHistory(key));
  } catch (e) {
    // eslint-disable-next-line no-console
    console.log('generation history failed', serializeError(e));

    return serviceUnavailable({
      message: 'The app database did not answer.',
      code: 'business-unavailable',
    });
  }
}
