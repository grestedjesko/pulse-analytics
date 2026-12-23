import { serializeError } from 'serialize-error';
import { getQueryFilters, parseRequest } from '@/lib/request';
import { json, serviceUnavailable, unauthorized } from '@/lib/response';
import { withDateRange } from '@/lib/schema';
import { canViewWebsite } from '@/permissions';
import { createSerialCache } from '@/queries/sql/business/cache';
import {
  type BusinessReport,
  getBusinessReport,
  isBusinessConnected,
} from '@/queries/sql/business/getBusinessReport';

const schema = withDateRange();

// PIKME data changes slowly enough for a dashboard; the cache also keeps the
// Business tab within the few connections the PIKME read-only role allows.
const CACHE_TTL_MS = 5 * 60 * 1000;

const cachedReport = createSerialCache<BusinessReport>(
  key => {
    const { startDate, endDate, timezone } = JSON.parse(key);
    return getBusinessReport({
      startDate: new Date(startDate),
      endDate: new Date(endDate),
      timezone,
    });
  },
  { ttlMs: CACHE_TTL_MS },
);

// PIKME business metrics (money, people, generations, cohorts) for the Business tab.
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
    return json({ connected: false });
  }

  const { startDate, endDate, timezone } = await getQueryFilters(query, websiteId);
  const key = JSON.stringify({ startDate, endDate, timezone: timezone ?? 'UTC' });

  // The app database is remote: a timeout or a lost connection is expected now
  // and then, and must not look like a crash of this service.
  try {
    return json({ connected: true, ...(await cachedReport(key)) });
  } catch (e) {
    // eslint-disable-next-line no-console
    console.log('business report failed', serializeError(e));

    return serviceUnavailable({
      message: 'The app database did not answer.',
      code: 'business-unavailable',
    });
  }
}
