import type { MetricDefinition } from '@/lib/experiments/rules';
import prisma from '@/lib/prisma';
import { exposuresQuery } from './getExperimentExposures';
import { funnelSteps, participantEvents, stepCondition } from './getMetricAggregates';

export interface DailyRow {
  // Local day (YYYY-MM-DD) in the requested time zone.
  day: string;
  variation: string;
  // Participants exposed by the end of the day.
  users: number;
  // By the end of the day: converted participants, or the sum of a value metric.
  value: number;
}

function assertTimezone(timezone: string) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone });
  } catch {
    throw new Error(`Invalid time zone "${timezone}".`);
  }
}

const local = (column: string) => `(${column} at time zone {{timezone}})`;
const byEndOfDay = (column: string) => `${local(column)} < d.day + interval '1 day'`;

// When each participant converted: first matching event after the exposure, or
// the last funnel step reached in order. Null when the metric is a sum.
function conversionColumn(metric: MetricDefinition | null, params: Record<string, unknown>) {
  if (!metric || metric.type === 'value') {
    return { column: 'null::timestamptz', joins: '' };
  }

  if (metric.type === 'funnel') {
    return {
      column: `f${metric.steps.length}.t`,
      joins: funnelSteps(metric.steps, params),
    };
  }

  params.metricValue = metric.type === 'event' ? metric.event : metric.path;

  return {
    column: `(select min(e.created_at) ${participantEvents(
      stepCondition({ type: metric.type, value: params.metricValue as string }, 'metricValue'),
      '>= x.exposed_at',
    )})`,
    joins: '',
  };
}

// Cumulative participants and metric of every variation for each local day of
// the run: the series behind the results chart. Same participants and metric
// rules as getMetricAggregates; no statistics here.
export async function getExperimentDaily(
  websiteId: string,
  experimentKey: string,
  metric: MetricDefinition | null,
  startDate: Date,
  endDate: Date,
  timezone: string,
): Promise<DailyRow[]> {
  assertTimezone(timezone);

  const exposures = exposuresQuery(websiteId, experimentKey, startDate, endDate);
  const params: Record<string, unknown> = { ...exposures.params, timezone };
  const conversion = conversionColumn(metric, params);

  let value = `count(*) filter (where p.converted_at is not null and ${byEndOfDay('p.converted_at')})`;
  let amounts = '';

  if (metric?.type === 'value') {
    params.metricValue = metric.event;
    params.property = metric.property;
    amounts = `,
    amounts as (
      select x.variation, e.created_at, d.number_value as v
      from exposures x
      join session s on s.distinct_id = x.distinct_id
      join website_event e on e.session_id = s.session_id
      join event_data d on d.website_event_id = e.event_id and d.data_key = {{property}}
      where e.website_id = {{websiteId::uuid}}
        and e.event_name = {{metricValue}}
        and e.created_at >= x.exposed_at
        and e.created_at <= {{endDate}}
    )`;
    value = `(select coalesce(sum(a.v), 0) from amounts a
      where a.variation = v.variation and ${byEndOfDay('a.created_at')})`;
  }

  const rows = await prisma.rawQuery(
    `with ${exposures.sql},
    participants as (
      select x.variation, x.exposed_at, ${conversion.column} as converted_at
      from exposures x
      ${conversion.joins}
    )${amounts},
    days as (
      select generate_series(
        date_trunc('day', ${local('{{startDate::timestamptz}}')}),
        date_trunc('day', ${local('{{endDate::timestamptz}}')}),
        interval '1 day'
      ) as day
    ),
    variations as (select distinct variation from exposures)
    select to_char(d.day, 'YYYY-MM-DD') as day,
      v.variation,
      count(p.exposed_at)::int as users,
      (${value})::float8 as value
    from days d
    cross join variations v
    left join participants p on p.variation = v.variation and ${byEndOfDay('p.exposed_at')}
    group by d.day, v.variation
    order by d.day, v.variation`,
    params,
  );

  return rows.map((row: any) => ({
    day: row.day,
    variation: row.variation,
    users: Number(row.users),
    value: Number(row.value),
  }));
}
