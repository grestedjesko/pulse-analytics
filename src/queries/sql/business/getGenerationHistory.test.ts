import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { rawQueryOn } from '../experiments/testing';

// The generation log over a throwaway schema with the columns of the
// analytics.* views it reads. See getBusinessReport.test.ts for the database.
const DATABASE_URL = process.env.PULSE_TEST_DATABASE_URL;

const db = vi.hoisted(() => ({ client: null as any }));

vi.mock('@/lib/prisma', () => ({
  default: {
    rawTransaction: (run: any) =>
      run((sql: string, data: Record<string, any>) => rawQueryOn(db.client, sql, data)),
  },
}));

const { getGenerationHistory } = await import('./getGenerationHistory');

const SCHEMA = `pikme_history_${Date.now()}`;

const history = (params = {}) =>
  getGenerationHistory({
    startDate: new Date('2026-10-05T00:00:00Z'),
    endDate: new Date('2026-10-07T23:59:59.999Z'),
    schema: SCHEMA,
    ...params,
  });
const ids = async (params = {}) => (await history(params)).data.map(row => row.id);

describe.runIf(DATABASE_URL)('generation history (Postgres)', () => {
  beforeAll(async () => {
    db.client = new Client({ connectionString: DATABASE_URL });
    await db.client.connect();
    await db.client.query('begin');
    const q = (sql: string) => db.client.query(sql.replaceAll('$s', SCHEMA));

    await q('create schema $s');
    await q('create table $s.users (id text, is_bot boolean)');
    await q(`create table $s.generations (id text, user_id text, type text, status text,
      model_id text, provider_name text, platform text, failure_reason text, api_cost_usd numeric,
      is_deleted boolean, created_at timestamptz, submitted_at timestamptz, completed_at timestamptz)`);
    await q("insert into $s.users values ('alice', false), ('bob', false), ('bot', true)");
    await q(`insert into $s.generations values
      ('g1', 'alice', 'IMAGE', 'COMPLETED', 'm1', 'p1', 'web', null, 0.01, false,
        '2026-10-05T11:00Z', '2026-10-05T11:00:05Z', '2026-10-05T11:00:35Z'),
      ('g2', 'alice', 'VIDEO', 'FAILED', 'm2', null, null, 'timeout', null, false,
        '2026-10-06T11:00Z', null, null),
      ('g3', 'bob', 'IMAGE', 'COMPLETED', 'm1', 'p1', 'web', null, 0.01, false,
        '2026-10-07T11:00Z', null, '2026-10-07T11:01Z'),
      ('deleted', 'bob', 'IMAGE', 'COMPLETED', 'm1', null, null, null, 0, true,
        '2026-10-07T12:00Z', null, null),
      ('by-bot', 'bot', 'IMAGE', 'COMPLETED', 'm1', null, null, null, 0, false,
        '2026-10-07T12:00Z', null, null),
      ('too-old', 'bob', 'IMAGE', 'COMPLETED', 'm1', null, null, null, 0, false,
        '2026-10-04T12:00Z', null, null)`);
  });

  afterAll(async () => {
    await db.client?.query('rollback');
    await db.client?.end();
  });

  test('newest first, without bots, deleted ones and other days', async () => {
    const { data, count } = await history();

    expect(count).toBe(3);
    expect(data.map(row => row.id)).toEqual(['g3', 'g2', 'g1']);
    // Timed from sending the job, or from creation when that is unknown.
    expect(data.map(row => row.seconds)).toEqual([60, null, 30]);
    expect(data[1]).toEqual({
      id: 'g2',
      createdAt: '2026-10-06T11:00:00.000Z',
      model: 'm2',
      type: 'VIDEO',
      status: 'FAILED',
      seconds: null,
      provider: null,
      platform: null,
      failureReason: 'timeout',
      apiCostUsd: 0,
    });
  });

  test('filters by type, model, status and by the id of a generation or a user', async () => {
    expect(await ids({ type: 'VIDEO' })).toEqual(['g2']);
    expect(await ids({ model: 'm1' })).toEqual(['g3', 'g1']);
    expect(await ids({ status: 'FAILED' })).toEqual(['g2']);
    expect(await ids({ search: ' g1 ' })).toEqual(['g1']);
    expect(await ids({ search: 'alice' })).toEqual(['g2', 'g1']);
    expect(await ids({ search: "x' or 1=1" })).toEqual([]);
  });

  test('pages keep the full count', async () => {
    const { data, count, page } = await history({ page: 2, pageSize: 2 });

    expect(data.map(row => row.id)).toEqual(['g1']);
    expect([count, page]).toEqual([3, 2]);
  });
});
