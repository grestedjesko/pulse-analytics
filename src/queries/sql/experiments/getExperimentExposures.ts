import prisma from '@/lib/prisma';

// Sent by the GrowthBook SDK trackingCallback in the client:
// umami.track('$experiment_viewed', { experiment_id, variation_id })
export const EXPOSURE_EVENT = '$experiment_viewed';

const MULTIPLE = '__multiple__';

// CTEs over the exposure events of one experiment, one row per person
// (session.distinct_id = user id). `exposures` holds the participants: their
// variation and first exposure time. People who saw more than one variation
// stay in `exposure_people` only and are excluded from the analysis.
export function exposuresQuery(
  websiteId: string,
  experimentKey: string,
  startDate: Date,
  endDate: Date,
) {
  const sql = `
    exposure_people as (
      select s.distinct_id,
        min(v.string_value) as variation,
        min(e.created_at) as exposed_at,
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
      select distinct_id, variation, exposed_at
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
