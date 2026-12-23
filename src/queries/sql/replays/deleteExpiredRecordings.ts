import prisma, { getSchema } from '@/lib/prisma';

const LOCK_KEY = 'pulse:replay-retention';

export interface ExpiredRecordingsBatch {
  locked: boolean;
  replays: number;
  heatmapEvents: number;
}

// A visit a person saved is kept whole, however old it is.
function deleteBatchSQL(table: string, idColumn: string) {
  return `delete from ${table}
  where ${idColumn} in (
    select r.${idColumn}
    from ${table} r
    where r.created_at < $1::timestamptz
      and not exists (
        select 1
        from session_replay_saved s
        where s.website_id = r.website_id
          and s.visit_id = r.visit_id
      )
    limit $2::int
  )`;
}

export async function deleteExpiredRecordingsBatch(
  cutoff: Date,
  batchSize: number,
): Promise<ExpiredRecordingsBatch> {
  const schema = getSchema();

  // The lock is held by the transaction, so it is released on the same pooled
  // connection that took it, and a second replica cannot delete alongside.
  return prisma.transaction<ExpiredRecordingsBatch>(
    async (tx: any) => {
      const [lock] = await tx.$queryRawUnsafe(
        'select pg_try_advisory_xact_lock(hashtext($1)) as locked',
        LOCK_KEY,
      );

      if (!lock?.locked) {
        return { locked: false, replays: 0, heatmapEvents: 0 };
      }

      if (schema) {
        await tx.$executeRawUnsafe(`set local search_path to "${schema}"`);
      }

      const replays = await tx.$executeRawUnsafe(
        deleteBatchSQL('session_replay', 'replay_id'),
        cutoff,
        batchSize,
      );
      const heatmapEvents = await tx.$executeRawUnsafe(
        deleteBatchSQL('heatmap_event', 'heatmap_event_id'),
        cutoff,
        batchSize,
      );

      return { locked: true, replays, heatmapEvents };
    },
    { timeout: 60_000 },
  );
}
