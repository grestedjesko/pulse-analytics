import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { insertReplay } from '../experiments/testing';

// Runs the real SQL against Postgres inside a transaction that is rolled back.
// PULSE_TEST_DATABASE_URL=postgresql://pulse:pulse@localhost:5432/pulse pnpm test
const DATABASE_URL = process.env.PULSE_TEST_DATABASE_URL;

const db = vi.hoisted(() => ({ client: null as any }));

vi.mock('@/lib/prisma', () => ({
  getSchema: () => null,
  default: {
    transaction: (run: (tx: any) => unknown) =>
      run({
        $queryRawUnsafe: async (sql: string, ...params: any[]) =>
          (await db.client.query(sql, params)).rows,
        $executeRawUnsafe: async (sql: string, ...params: any[]) =>
          (await db.client.query(sql, params)).rowCount,
      }),
  },
}));

const { deleteExpiredRecordingsBatch } = await import('./deleteExpiredRecordings');

const WEBSITE = randomUUID();
const OLD = '2000-01-01T00:00:00Z';
const CUTOFF = new Date('2001-01-01T00:00:00Z');
const visits: Record<string, string> = {};

async function insertVisit(name: string, createdAt: string) {
  const visit = await insertReplay(db.client, { website: WEBSITE, person: name, at: createdAt });

  await db.client.query('update session_replay set created_at = $1 where visit_id = $2', [
    createdAt,
    visit,
  ]);
  await db.client.query(
    `insert into heatmap_event (heatmap_event_id, website_id, session_id, visit_id, url_path, event_type, created_at)
     values ($1, $2, $3, $4, '/', 1, $5)`,
    [randomUUID(), WEBSITE, randomUUID(), visit, createdAt],
  );

  visits[name] = visit;
}

async function remaining(table: 'session_replay' | 'heatmap_event') {
  const { rows } = await db.client.query(`select visit_id from ${table} where website_id = $1`, [
    WEBSITE,
  ]);

  return rows.map((row: any) => row.visit_id).sort();
}

describe.runIf(DATABASE_URL)('expired recordings (Postgres)', () => {
  beforeAll(async () => {
    db.client = new Client({ connectionString: DATABASE_URL });
    await db.client.connect();
    await db.client.query('begin');

    await insertVisit('old', OLD);
    await insertVisit('saved', OLD);
    await insertVisit('fresh', new Date().toISOString());
    await db.client.query(
      `insert into session_replay_saved (saved_replay_id, name, website_id, visit_id)
       values ($1, 'kept', $2, $3)`,
      [randomUUID(), WEBSITE, visits.saved],
    );
  });

  afterAll(async () => {
    await db.client?.query('rollback');
    await db.client?.end();
  });

  test('deletes old rows and keeps fresh and saved visits', async () => {
    const batch = await deleteExpiredRecordingsBatch(CUTOFF, 1000);

    expect(batch.locked).toBe(true);
    expect(batch.replays).toBeGreaterThanOrEqual(1);
    expect(batch.heatmapEvents).toBeGreaterThanOrEqual(1);

    const kept = [visits.fresh, visits.saved].sort();

    expect(await remaining('session_replay')).toEqual(kept);
    expect(await remaining('heatmap_event')).toEqual(kept);
  });
});
