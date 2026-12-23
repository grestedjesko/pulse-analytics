import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { insertEvent, rawQueryOn } from '../experiments/testing';

// DAU / WAU / MAU counted by person: coalesce(distinct_id, session_id).
// PULSE_TEST_DATABASE_URL=postgresql://pulse:pulse@localhost:5432/pulse pnpm test
const DATABASE_URL = process.env.PULSE_TEST_DATABASE_URL;

const db = vi.hoisted(() => ({ client: null as any }));

vi.mock('@/lib/prisma', () => ({
  default: {
    rawQuery: (sql: string, data: Record<string, any>) => rawQueryOn(db.client, sql, data),
  },
}));

const { getActiveUsers } = await import('./getActiveUsers');

const WEBSITE = randomUUID();
const START = new Date('2026-10-05T00:00:00Z');
const END = new Date('2026-10-08T23:00:00Z');

// Every call is a separate session, like a new device or a new month's salt.
const visit = (person: string | null, at: string, name: string | null = null) =>
  insertEvent(db.client, { website: WEBSITE, person, at, name });

const active = (timezone = 'UTC') => getActiveUsers(WEBSITE, START, END, timezone);

describe.runIf(DATABASE_URL)('active users by person (Postgres)', () => {
  beforeAll(async () => {
    db.client = new Client({ connectionString: DATABASE_URL });
    await db.client.connect();
    await db.client.query('begin');

    await visit('carol', '2026-09-01T10:00:00Z'); // older than 30 days
    await visit('alice', '2026-10-01T10:00:00Z'); // before the range, inside MAU
    await visit('alice', '2026-10-05T10:00:00Z');
    await visit('alice', '2026-10-07T10:00:00Z', 'purchase'); // another session, same person
    await visit('alice', '2026-10-07T18:00:00Z');
    await visit('bob', '2026-10-07T21:30:00Z'); // the 8th in Asia/Dubai (UTC+4)
    await visit(null, '2026-10-08T10:00:00Z'); // anonymous: one session = one person
    await visit(null, '2026-10-08T11:00:00Z');
  });

  afterAll(async () => {
    await db.client?.query('rollback');
    await db.client?.end();
  });

  test('one row per day of the range with daily, weekly and monthly people', async () => {
    expect(await active()).toEqual([
      { day: '2026-10-05', dau: 1, wau: 1, mau: 1 },
      { day: '2026-10-06', dau: 0, wau: 1, mau: 1 },
      { day: '2026-10-07', dau: 2, wau: 2, mau: 2 },
      { day: '2026-10-08', dau: 2, wau: 4, mau: 4 },
    ]);
  });

  test('a person with several sessions on a day counts once', async () => {
    const rows = await active();

    expect(rows.find(r => r.day === '2026-10-07')?.dau).toBe(2);
  });

  test('days follow the time zone', async () => {
    const rows = await active('Asia/Dubai');

    expect(rows.find(r => r.day === '2026-10-07')?.dau).toBe(1);
    expect(rows.find(r => r.day === '2026-10-08')?.dau).toBe(3);
  });

  test('rejects an invalid time zone', async () => {
    await expect(active("UTC'; drop table session; --")).rejects.toThrow(/time zone/i);
  });
});
