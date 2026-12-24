import clickhouse from '@/lib/clickhouse';
import { EVENT_TYPE } from '@/lib/constants';
import { CLICKHOUSE, PRISMA, runQuery } from '@/lib/db';
import prisma from '@/lib/prisma';
import type { QueryFilters, RealtimeSummary } from '@/lib/types';

const FUNCTION_NAME = 'getRealtimeSummary';
const TOP = 8;

// Counts over the whole realtime window. The activity log holds only the latest
// hundred events, so nothing can be counted from it on a busy project.
export async function getRealtimeSummary(
  ...args: [websiteId: string, filters: QueryFilters]
): Promise<RealtimeSummary> {
  return runQuery({
    [PRISMA]: () => relationalQuery(...args),
    [CLICKHOUSE]: () => clickhouseQuery(...args),
  });
}

function shape(
  minutes: { t: string | Date; y: number }[],
  names: { name: string; y: number }[],
  paths: { name: string; y: number }[],
): RealtimeSummary {
  const top = (rows: { name: string; y: number }[]) =>
    rows.map(({ name, y }) => ({ name, y: Number(y) }));

  return {
    minutes: minutes.map(({ t, y }) => ({
      t: (t instanceof Date ? t : new Date(t)).toISOString(),
      y: Number(y),
    })),
    names: top(names),
    paths: top(paths),
  };
}

async function relationalQuery(websiteId: string, filters: QueryFilters) {
  const { rawQuery, parseFilters } = prisma;
  const { queryParams, filterQuery, cohortQuery, dateQuery } = parseFilters({
    ...filters,
    websiteId,
  });
  const source = `
    from website_event
    ${cohortQuery}
    inner join session
      on session.session_id = website_event.session_id
        and session.website_id = website_event.website_id
    where website_event.website_id = {{websiteId::uuid}}
      and website_event.event_type != ${EVENT_TYPE.performance}
    ${filterQuery}
    ${dateQuery}
    `;
  const top = (column: string) =>
    rawQuery(
      `
      select ${column} as name, count(*) as y
      ${source}
        and ${column} <> ''
      group by 1
      order by 2 desc, 1
      limit ${TOP}
      `,
      queryParams,
      FUNCTION_NAME,
    );

  const [minutes, names, paths] = await Promise.all([
    rawQuery(
      `
      select date_trunc('minute', website_event.created_at) as t, count(*) as y
      ${source}
      group by 1
      order by 1
      `,
      queryParams,
      FUNCTION_NAME,
    ),
    top('website_event.event_name'),
    top('website_event.url_path'),
  ]);

  return shape(minutes, names, paths);
}

async function clickhouseQuery(websiteId: string, filters: QueryFilters) {
  const { rawQuery, parseFilters } = clickhouse;
  const { queryParams, filterQuery, cohortQuery, dateQuery } = parseFilters({
    ...filters,
    websiteId,
  });
  const source = `
    from website_event
    ${cohortQuery}
    where website_id = {websiteId:UUID}
      and event_type != ${EVENT_TYPE.performance}
    ${filterQuery}
    ${dateQuery}
    `;
  const top = (column: string) =>
    rawQuery<{ name: string; y: number }[]>(
      `
      select ${column} as name, count(*) as y
      ${source}
        and ${column} != ''
      group by name
      order by y desc, name
      limit ${TOP}
      `,
      queryParams,
      FUNCTION_NAME,
    );

  const [minutes, names, paths] = await Promise.all([
    rawQuery<{ t: string; y: number }[]>(
      `
      select formatDateTime(toStartOfMinute(created_at), '%Y-%m-%dT%H:%i:00Z', 'UTC') as t,
        count(*) as y
      ${source}
      group by t
      order by t
      `,
      queryParams,
      FUNCTION_NAME,
    ),
    top('event_name'),
    top('url_path'),
  ]);

  return shape(minutes, names, paths);
}
