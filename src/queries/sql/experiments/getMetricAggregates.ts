import type { ExperimentDimension, MetricDefinition } from '@/lib/experiments/rules';
import type { MetricRow } from '@/lib/experiments/stats';
import prisma from '@/lib/prisma';
import { exposuresQuery } from './getExperimentExposures';

const PAGEVIEW = 1;

type Step = { type: 'event' | 'path'; value: string };

export function stepCondition(step: Step, param: string) {
  return step.type === 'event'
    ? `e.event_name = {{${param}}}`
    : `e.event_type = ${PAGEVIEW} and e.url_path = {{${param}}}`;
}

// Events of the participant `x` from `after` until the end of the window.
export function participantEvents(condition: string, after: string, join = '') {
  return `
    from website_event e
    join session s on s.session_id = e.session_id
    ${join}
    where e.website_id = {{websiteId::uuid}}
      and s.distinct_id = x.distinct_id
      and e.created_at ${after}
      and e.created_at <= {{endDate}}
      and ${condition}`;
}

// Per-participant value of a single-value metric, measured after the first exposure.
function valueExpression(metric: Exclude<MetricDefinition, { type: 'funnel' }>) {
  const afterExposure = '>= x.exposed_at';

  switch (metric.type) {
    case 'event':
      return `case when exists (select 1 ${participantEvents(
        stepCondition({ type: 'event', value: metric.event }, 'metricValue'),
        afterExposure,
      )}) then 1 else 0 end`;
    case 'path':
      return `case when exists (select 1 ${participantEvents(
        stepCondition({ type: 'path', value: metric.path }, 'metricValue'),
        afterExposure,
      )}) then 1 else 0 end`;
    case 'value':
      return `coalesce((select sum(d.number_value) ${participantEvents(
        stepCondition({ type: 'event', value: metric.event }, 'metricValue'),
        afterExposure,
        'join event_data d on d.website_event_id = e.event_id and d.data_key = {{property}}',
      )}), 0)`;
  }
}

// Lateral joins f1..fn: when the participant `x` first reached each funnel
// step, in order, after the exposure. Adds the step values to `params`.
export function funnelSteps(steps: Step[], params: Record<string, unknown>) {
  return steps
    .map((step, i) => {
      const param = `step${i + 1}`;
      const after = i === 0 ? '>= x.exposed_at' : `> f${i}.t`;
      params[param] = step.value;

      return `left join lateral (
        select min(e.created_at) as t ${participantEvents(stepCondition(step, param), after)}
      ) f${i + 1} on true`;
    })
    .join('\n');
}

function toRows(
  rows: any[],
  withDimension: boolean,
  sumColumn = 'sum',
  squaresColumn = 'sum_squares',
): MetricRow[] {
  return rows.map(row => ({
    ...(withDimension && { dimension: row.dimension }),
    variation: row.variation,
    users: Number(row.users),
    sum: Number(row[sumColumn]),
    sumSquares: Number(row[squaresColumn]),
  }));
}

// Aggregates of a metric per variation over the experiment participants:
// people count, sum of the per-person values and sum of their squares — the
// input gbstats expects. Funnels return one series per step (each step is a
// 0/1 metric: reached this step, in order, after the exposure). With a
// dimension, every row is also split by the participant's dimension value.
export async function getMetricAggregates(
  websiteId: string,
  experimentKey: string,
  metric: MetricDefinition,
  startDate: Date,
  endDate: Date,
  dimension?: ExperimentDimension,
): Promise<MetricRow[][]> {
  const exposures = exposuresQuery(websiteId, experimentKey, startDate, endDate, dimension);

  if (metric.type !== 'funnel') {
    const value =
      metric.type === 'event' ? metric.event : metric.type === 'path' ? metric.path : metric.event;

    const rows = await prisma.rawQuery(
      `with ${exposures.sql},
      participant_values as (
        select x.variation, x.dimension, (${valueExpression(metric)})::float8 as v
        from exposures x
      )
      select variation, dimension,
        count(*)::int as users,
        coalesce(sum(v), 0)::float8 as sum,
        coalesce(sum(v * v), 0)::float8 as sum_squares
      from participant_values
      group by variation, dimension
      order by variation, dimension`,
      {
        ...exposures.params,
        metricValue: value,
        property: metric.type === 'value' ? metric.property : undefined,
      },
    );

    return [toRows(rows, !!dimension)];
  }

  const params: Record<string, unknown> = { ...exposures.params };

  const lateralSteps = funnelSteps(metric.steps, params);

  const stepColumns = metric.steps.map((_, i) => `f${i + 1}.t as t${i + 1}`).join(', ');
  const stepCounts = metric.steps.map((_, i) => `count(t${i + 1})::int as s${i + 1}`).join(', ');

  const rows = await prisma.rawQuery(
    `with ${exposures.sql},
    funnel as (
      select x.variation, x.dimension, ${stepColumns}
      from exposures x
      ${lateralSteps}
    )
    select variation, dimension, count(*)::int as users, ${stepCounts}
    from funnel
    group by variation, dimension
    order by variation, dimension`,
    params,
  );

  // Reaching a step is 0/1, so the sum of squares equals the sum.
  return metric.steps.map((_, i) => toRows(rows, !!dimension, `s${i + 1}`, `s${i + 1}`));
}
