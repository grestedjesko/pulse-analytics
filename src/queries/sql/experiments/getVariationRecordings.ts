import prisma from '@/lib/prisma';
import { exposuresQuery } from './getExperimentExposures';

export interface VariationRecording {
  // visit_id: the id the Umami replay player opens (/replays/<id>).
  id: string;
  distinctId: string;
  startedAt: Date;
  endedAt: Date;
}

// Recorded visits of one variation's participants that ended after the
// person's first exposure, newest first.
export async function getVariationRecordings(
  websiteId: string,
  experimentKey: string,
  variation: string,
  startDate: Date,
  endDate: Date,
  limit = 50,
): Promise<VariationRecording[]> {
  const exposures = exposuresQuery(websiteId, experimentKey, startDate, endDate);

  const rows = await prisma.rawQuery(
    `with ${exposures.sql}
    select r.visit_id as id,
      x.distinct_id,
      min(r.started_at) as started_at,
      max(r.ended_at) as ended_at
    from exposures x
    join session s on s.distinct_id = x.distinct_id and s.website_id = {{websiteId::uuid}}
    join session_replay r on r.session_id = s.session_id and r.website_id = {{websiteId::uuid}}
    where x.variation = {{variation}}
      and r.ended_at >= x.exposed_at
    group by r.visit_id, x.distinct_id
    order by started_at desc
    limit {{limit::int}}`,
    { ...exposures.params, variation, limit },
  );

  return rows.map((row: any) => ({
    id: row.id,
    distinctId: row.distinct_id,
    startedAt: new Date(row.started_at),
    endedAt: new Date(row.ended_at),
  }));
}
