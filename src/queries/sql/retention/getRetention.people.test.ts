import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { insertEvent, rawQueryOn } from '../experiments/testing';

// pulse: retention follows people (coalesce(distinct_id, session_id)): a
// signed-in user returning on another device or after the monthly salt
// rotation is a returning visitor, not a new cohort.
// PULSE_TEST_DATABASE_URL=postgresql://pulse:pulse@localhost:5432/pulse pnpm test
const DATABASE_URL = process.env.PULSE_TEST_DATABASE_URL;

const db = vi.hoisted(() => {
  // The real prisma module needs a URL to load; its client is never used here.
  process.env.DATABASE_URL ??= process.env.PULSE_TEST_DATABASE_URL ?? 'postgresql://unused';
  return { client: null as any };
});

vi.mock('@/lib/prisma', async importOriginal => {
  const actual: any = await importOriginal();
  return {
    default: {
      ...actual.default,
      rawQuery: (sql: string, data: Record<string, any>) => rawQueryOn(db.client, sql, data),
    },
  };
});

const { getRetention } = await import('./getRetention');

const WEBSITE = randomUUID();

const visit = (person: string | null, at: string) =>
  insertEvent(db.client, { website: WEBSITE, person, at });

const retention = async () =>
  (
    await getRetention(
      WEBSITE,
      {
        startDate: new Date('2026-10-01T00:00:00Z'),
        endDate: new Date('2026-10-31T23:59:59Z'),
        timezone: 'UTC',
      } as any,
      {} as any,
    )
  ).map((row: any) => ({
    date: new Date(row.date).toISOString().slice(0, 10),
    day: Number(row.day),
    visitors: Number(row.visitors),
    returnVisitors: Number(row.returnVisitors),
  }));

describe.runIf(DATABASE_URL)('retention by person (Postgres)', () => {
  beforeAll(async () => {
    db.client = new Client({ connectionString: DATABASE_URL });
    await db.client.connect();
    await db.client.query('begin');

    // alice comes back two days later from another device (another session)
    await visit('alice', '2026-10-01T10:00:00Z');
    await visit('alice', '2026-10-03T10:00:00Z');
    await visit('bob', '2026-10-01T12:00:00Z');
  });

  afterAll(async () => {
    await db.client?.query('rollback');
    await db.client?.end();
  });

  test('a person returning in another session stays in their first cohort', async () => {
    expect(await retention()).toEqual([
      { date: '2026-10-01', day: 0, visitors: 2, returnVisitors: 2 },
      { date: '2026-10-01', day: 2, visitors: 2, returnVisitors: 1 },
    ]);
  });
});
