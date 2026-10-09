import { EVENT_TYPE } from '@/lib/constants';
import prisma from '@/lib/prisma';
import { assertTimezone, personKey } from './person';

export interface ActiveUsersRow {
  // Local day (YYYY-MM-DD) in the requested time zone.
  day: string;
  // People active that day, in the 7 and in the 30 days ending that day.
  dau: number;
  wau: number;
  mau: number;
}

// Active people per day of the range. Activity is a pageview or a custom event;
// a person is the identified user, or the session when there is none.
export async function getActiveUsers(
  websiteId: string,
  startDate: Date,
  endDate: Date,
  timezone: string,
): Promise<ActiveUsersRow[]> {
  assertTimezone(timezone);

  const rows = await prisma.rawQuery(
    `with activity as (
      select distinct
        date_trunc('day', e.created_at at time zone {{timezone}}) as day,
        ${personKey('s')} as person
      from website_event e
      join session s on s.session_id = e.session_id
      where e.website_id = {{websiteId::uuid}}
        and e.event_type in (${EVENT_TYPE.pageView}, ${EVENT_TYPE.customEvent})
        and e.created_at >= {{startDate::timestamptz}} - interval '30 days'
        and e.created_at <= {{endDate}}
    ),
    days as (
      select generate_series(
        date_trunc('day', {{startDate::timestamptz}} at time zone {{timezone}}),
        date_trunc('day', {{endDate::timestamptz}} at time zone {{timezone}}),
        interval '1 day'
      ) as day
    )
    select to_char(d.day, 'YYYY-MM-DD') as day,
      count(distinct a.person) filter (where a.day = d.day)::int as dau,
      count(distinct a.person) filter (where a.day > d.day - interval '7 days')::int as wau,
      count(distinct a.person)::int as mau
    from days d
    left join activity a on a.day > d.day - interval '30 days' and a.day <= d.day
    group by d.day
    order by d.day`,
    { websiteId, startDate, endDate, timezone },
  );

  return rows.map((row: any) => ({
    day: row.day,
    dau: Number(row.dau),
    wau: Number(row.wau),
    mau: Number(row.mau),
  }));
}
