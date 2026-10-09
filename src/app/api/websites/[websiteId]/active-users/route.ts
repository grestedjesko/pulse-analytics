import { getQueryFilters, parseRequest } from '@/lib/request';
import { json, unauthorized } from '@/lib/response';
import { withDateRange } from '@/lib/schema';
import { canViewWebsite } from '@/permissions';
import { getActiveUsers } from '@/queries/sql/people/getActiveUsers';

const schema = withDateRange();

// DAU / WAU / MAU by person for each day of the selected range.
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

  const { startDate, endDate, timezone } = await getQueryFilters(query, websiteId);

  return json(await getActiveUsers(websiteId, startDate, endDate, timezone ?? 'UTC'));
}
