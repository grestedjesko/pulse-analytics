import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { insertEvent, insertReplay, rawQueryOn } from './testing';

// Runs the real SQL against Postgres inside a transaction that is rolled back.
// PULSE_TEST_DATABASE_URL=postgresql://pulse:pulse@localhost:5432/pulse pnpm test
const DATABASE_URL = process.env.PULSE_TEST_DATABASE_URL;

const db = vi.hoisted(() => ({ client: null as any }));

vi.mock('@/lib/prisma', () => ({
  default: {
    rawQuery: (sql: string, data: Record<string, any>) => rawQueryOn(db.client, sql, data),
  },
}));

const { EXPOSURE_EVENT } = await import('./getExperimentExposures');
const { getVariationRecordings } = await import('./getVariationRecordings');

const WEBSITE = randomUUID();
const START = new Date('2026-10-01T00:00:00Z');
const END = new Date('2026-10-08T00:00:00Z');
const visits: Record<string, string> = {};

const exposure = (person: string, variation: string, at: string) =>
  insertEvent(db.client, {
    website: WEBSITE,
    person,
    name: EXPOSURE_EVENT,
    at,
    data: { experiment_id: 'topup-packages', variation_id: variation },
  });

const recordings = (variation: string, limit?: number) =>
  getVariationRecordings(WEBSITE, 'topup-packages', variation, START, END, limit);

describe.runIf(DATABASE_URL)('variation recordings (Postgres)', () => {
  beforeAll(async () => {
    db.client = new Client({ connectionString: DATABASE_URL });
    await db.client.connect();
    await db.client.query('begin');

    await exposure('alice', 'control', '2026-10-02T10:00:00Z');
    await exposure('bob', 'new-packages', '2026-10-02T10:00:00Z');
    await exposure('carol', 'control', '2026-10-02T10:00:00Z');
    await exposure('carol', 'new-packages', '2026-10-03T10:00:00Z');

    visits.aliceBefore = await insertReplay(db.client, {
      website: WEBSITE,
      person: 'alice',
      at: '2026-10-01T10:00:00Z',
    });
    visits.alice1 = await insertReplay(db.client, {
      website: WEBSITE,
      person: 'alice',
      at: '2026-10-02T10:05:00Z',
    });
    visits.alice2 = await insertReplay(db.client, {
      website: WEBSITE,
      person: 'alice',
      at: '2026-10-04T10:00:00Z',
    });
    visits.bob = await insertReplay(db.client, {
      website: WEBSITE,
      person: 'bob',
      at: '2026-10-02T11:00:00Z',
    });
    visits.carol = await insertReplay(db.client, {
      website: WEBSITE,
      person: 'carol',
      at: '2026-10-04T10:00:00Z',
    });
  });

  afterAll(async () => {
    await db.client?.query('rollback');
    await db.client?.end();
  });

  test('lists recorded visits of the variation participants after their exposure, newest first', async () => {
    const rows = await recordings('control');

    expect(rows.map(r => r.id)).toEqual([visits.alice2, visits.alice1]);
    expect(rows[0]).toMatchObject({ distinctId: 'alice' });
    expect(rows[0].startedAt).toEqual(new Date('2026-10-04T10:00:00Z'));
  });

  test('only includes participants of the requested variation', async () => {
    const rows = await recordings('new-packages');

    expect(rows.map(r => r.id)).toEqual([visits.bob]);
  });

  test('excludes people who saw several variations', async () => {
    const rows = [...(await recordings('control')), ...(await recordings('new-packages'))];

    expect(rows.some(r => r.distinctId === 'carol')).toBe(false);
  });

  test('limits the number of recordings', async () => {
    expect(await recordings('control', 1)).toHaveLength(1);
  });
});
