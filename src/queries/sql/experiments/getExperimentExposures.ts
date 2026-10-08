import { EXPERIMENT_DIMENSIONS, type ExperimentDimension } from '@/lib/experiments/rules';
import prisma from '@/lib/prisma';

// Sent by the GrowthBook SDK trackingCallback in the client:
// umami.track('$experiment_viewed', { experiment_id, variation_id })
export const EXPOSURE_EVENT = '$experiment_viewed';

export const UNKNOWN_DIMENSION = '(unknown)';

const MULTIPLE = '__multiple__';

// The person's dimension value: the session attribute at the first exposure.
function dimensionColumn(dimension?: ExperimentDimension) {
  if (!dimension) {
    return 'null::text';
  }

  if (!EXPERIMENT_DIMENSIONS.includes(dimension)) {
    throw new Error(`Unknown experiment dimension "${dimension}".`);
  }

  return `(array_agg(coalesce(nullif(trim(s.${dimension}), ''), '${UNKNOWN_DIMENSION}') order by e.created_at))[1]`;
}

// CTEs over the exposure events of one experiment, one row per person
// (session.distinct_id = user id). `exposures` holds the participants: their
// variation, first exposure time and dimension value. People who saw more than
// one variation stay in `exposure_people` only and are excluded from the analysis.
export function exposuresQuery(
  websiteId: string,
  experimentKey: string,
  startDate: Date,
  endDate: Date,
  dimension?: ExperimentDimension,
) {
  const sql = `
    exposure_people as (
      select s.distinct_id,
        min(v.string_value) as variation,
        min(e.created_at) as exposed_at,
        ${dimensionColumn(dimension)} as dimension,
        count(distinct v.string_value) as variation_count
      from website_event e
      join session s on s.session_id = e.session_id
      join event_data x on x.website_event_id = e.event_id and x.data_key = 'experiment_id'
      join event_data v on v.website_event_id = e.event_id and v.data_key = 'variation_id'
      where e.website_id = {{websiteId::uuid}}
        and e.event_name = {{exposureEvent}}
        and x.string_value = {{experimentKey}}
        and e.created_at between {{startDate}} and {{endDate}}
        and s.distinct_id is not null
      group by s.distinct_id
    ),
    exposures as (
      select distinct_id, variation, exposed_at, dimension
      from exposure_people
      where variation_count = 1
    )`;

  return {
    sql,
    params: { websiteId, experimentKey, startDate, endDate, exposureEvent: EXPOSURE_EVENT },
  };
}

export async function getExperimentExposures(
  websiteId: string,
  experimentKey: string,
  startDate: Date,
  endDate: Date,
) {
  const { sql, params } = exposuresQuery(websiteId, experimentKey, startDate, endDate);

  const rows: { variation: string; users: number }[] = await prisma.rawQuery(
    `with ${sql}
    select variation, count(*)::int as users from exposures group by variation
    union all
    select '${MULTIPLE}', count(*)::int from exposure_people where variation_count > 1`,
    params,
  );

  const variations: Record<string, number> = {};
  let multipleExposures = 0;

  for (const { variation, users } of rows) {
    if (variation === MULTIPLE) {
      multipleExposures = users;
    } else {
      variations[variation] = users;
    }
  }

  return { variations, multipleExposures };
}
