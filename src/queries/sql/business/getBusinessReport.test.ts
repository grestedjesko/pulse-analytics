import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { rawQueryOn } from '../experiments/testing';

// Business tab over the PIKME analytics schema. In production the tables are
// postgres_fdw foreign tables in schema `pikme`; here a throwaway schema with
// the same columns as the analytics.* views (PIKME migration 149).
// PULSE_TEST_DATABASE_URL=postgresql://pulse:pulse@localhost:5432/pulse pnpm test
const DATABASE_URL = process.env.PULSE_TEST_DATABASE_URL;

const db = vi.hoisted(() => ({ client: null as any }));

vi.mock('@/lib/prisma', () => ({
  default: {
    rawQuery: (sql: string, data: Record<string, any>) => rawQueryOn(db.client, sql, data),
    rawTransaction: (run: any) =>
      run((sql: string, data: Record<string, any>) => rawQueryOn(db.client, sql, data)),
  },
}));

const { getBusinessReport, isBusinessConnected } = await import('./getBusinessReport');

const SCHEMA = `pikme_test_${Date.now()}`;
const START = new Date('2026-10-05T00:00:00Z');
const END = new Date('2026-10-07T23:59:59.999Z');
const NOW = new Date('2026-10-08T12:00:00Z');

const report = () =>
  getBusinessReport({
    startDate: START,
    endDate: END,
    timezone: 'UTC',
    now: NOW,
    cohortWeeks: 2,
    cohortDepth: 2,
    schema: SCHEMA,
  });

async function seed(client: Client) {
  const q = (sql: string) => client.query(sql.replaceAll('$s', SCHEMA));

  await q(`create schema $s`);
  await q(
    `create table $s.users (id text, created_at timestamptz, acquisition_source_param text, is_bot boolean)`,
  );
  await q(`create table $s.payments (id text, user_id text, status text, method text, currency text,
    amount float8, packet_id int, subscription_plan_id int, paid_at timestamptz, subscription_id text)`);
  await q(
    `create table $s.packets (id int, price_rub float8, price_stars float8, is_visible boolean, packet_type text)`,
  );
  await q(`create table $s.generations (id text, user_id text, type text, status text, model_id text,
    api_cost_usd numeric, is_deleted boolean, created_at timestamptz)`);
  await q(`create table $s.subscriptions (id text, user_id text, status text, created_at timestamptz,
    current_period_end timestamptz)`);
  await q(`create table $s.ad_spend_daily (spend_date date, source_param text, cost_usd numeric)`);

  await q(`insert into $s.users values
    ('alice', '2026-10-05T09:00Z', 'tg_ads', false),
    ('bob',   '2026-10-06T09:00Z', null, false),
    ('carol', '2026-09-01T09:00Z', null, false),
    ('dave',  '2026-09-28T09:00Z', null, false),
    ('bot',   '2026-10-06T09:00Z', null, true)`);
  // One visible pair base/stars: 130 / 100 -> a star is 1.3. Packet 1 has no star price.
  await q(`insert into $s.packets values (1, 199, 0, true, 'trial'), (2, 130, 100, true, 'topup')`);
  await q(`insert into $s.payments values
    ('p1', 'alice', 'SUCCEEDED', 'CARD', 'USD', 199, 1, null, '2026-10-05T10:00Z', null),
    ('p2', 'alice', 'SUCCEEDED', 'CARD', 'USD', 990, null, 1, '2026-10-06T12:00Z', 's1'),
    ('p3', 'bob',   'SUCCEEDED', 'TELEGRAM_STARS', 'XTR', 100, 2, null, '2026-10-06T13:00Z', null),
    ('p4', 'carol', 'SUCCEEDED', 'CARD', 'USD', 300, null, 1, '2026-09-10T10:00Z', 's2'),
    ('p5', 'carol', 'SUCCEEDED', 'CARD', 'USD', 500, null, 1, '2026-10-07T10:00Z', 's2'),
    ('p6', 'dave',  'SUCCEEDED', 'CARD', 'USD', 199, 1, null, '2026-09-29T10:00Z', null),
    ('p7', 'bot',   'SUCCEEDED', 'CARD', 'USD', 999, 1, null, '2026-10-06T10:00Z', null),
    ('p8', 'alice', 'FAILED',    'CARD', 'USD', 990, null, 1, '2026-10-07T10:00Z', null)`);
  await q(`insert into $s.generations values
    ('g1', 'alice', 'IMAGE', 'COMPLETED', 'm1', 0.01, false, '2026-10-05T11:00Z'),
    ('g2', 'alice', 'VIDEO', 'FAILED',    'm2', 0.5,  false, '2026-10-06T11:00Z'),
    ('g3', 'bob',   'IMAGE', 'COMPLETED', 'm1', 0.01, false, '2026-10-06T14:00Z'),
    ('g4', 'bob',   'IMAGE', 'COMPLETED', 'm1', 0.01, true,  '2026-10-07T14:00Z'),
    ('g5', 'carol', 'IMAGE', 'COMPLETED', 'm1', 0.01, false, '2026-10-07T11:00Z'),
    ('g6', 'dave',  'IMAGE', 'COMPLETED', 'm1', 0.01, false, '2026-09-30T11:00Z'),
    ('g7', 'dave',  'IMAGE', 'COMPLETED', 'm1', 0.01, false, '2026-10-07T12:00Z'),
    ('g8', 'bot',   'IMAGE', 'COMPLETED', 'm1', 0.01, false, '2026-10-06T11:00Z')`);
  await q(`insert into $s.subscriptions values
    ('s1', 'alice', 'active',  '2026-10-06T12:00Z', '2026-11-06T12:00Z'),
    ('s2', 'carol', 'expired', '2026-09-10T10:00Z', '2026-10-07T10:00Z'),
    ('s3', 'bob',   'pending_payment', '2026-10-01T10:00Z', null)`);
  await q(
    `insert into $s.ad_spend_daily values ('2026-10-05', 'tg_ads', 20), ('2026-10-01', 'tg_ads', 5)`,
  );
}

describe.runIf(DATABASE_URL)('business report over the PIKME schema (Postgres)', () => {
  beforeAll(async () => {
    db.client = new Client({ connectionString: DATABASE_URL });
    await db.client.connect();
    await db.client.query('begin');
    await seed(db.client);
  });

  afterAll(async () => {
    await db.client?.query('rollback');
    await db.client?.end();
  });

  test('connected only when the schema has the tables', async () => {
    expect(await isBusinessConnected(SCHEMA)).toBe(true);
    expect(await isBusinessConnected('no_such_schema')).toBe(false);
  });

  test('daily series: money, people, generations and churn like Pulse', async () => {
    const { daily, starsRate } = await report();

    expect(starsRate).toBe(1.3);
    expect(daily).toEqual([
      {
        day: '2026-10-05',
        revenue: 199,
        newRevenue: 199,
        renewalRevenue: 0,
        starsRevenue: 0,
        payments: 1,
        repeatPayments: 0,
        renewalPayments: 0,
        payers: 1,
        registrations: 1,
        generations: 1,
        activeUsers: 1,
        payingActiveUsers: 1,
        churnedSubscriptions: 0,
        subscriptionsAtStart: 1,
        newSubscriptions: 0,
      },
      {
        day: '2026-10-06',
        revenue: 1120,
        newRevenue: 130,
        renewalRevenue: 0,
        starsRevenue: 130,
        payments: 2,
        repeatPayments: 1,
        renewalPayments: 0,
        payers: 2,
        registrations: 1,
        generations: 1,
        // A failed generation is still activity.
        activeUsers: 2,
        payingActiveUsers: 2,
        churnedSubscriptions: 0,
        subscriptionsAtStart: 1,
        newSubscriptions: 1,
      },
      {
        day: '2026-10-07',
        revenue: 500,
        newRevenue: 0,
        renewalRevenue: 500,
        starsRevenue: 0,
        payments: 1,
        repeatPayments: 1,
        // Carol pays for the subscription she already had; the payment that opened
        // the one of Alice is a repeat payment, not a renewal.
        renewalPayments: 1,
        payers: 1,
        registrations: 0,
        generations: 2,
        activeUsers: 2,
        payingActiveUsers: 1,
        churnedSubscriptions: 1,
        subscriptionsAtStart: 2,
        newSubscriptions: 0,
      },
    ]);
  });

  test('daily stacks: sign-ups by label and completed generations by model', async () => {
    expect((await report()).stacks).toEqual({
      sources: [
        { key: 'tg_ads', values: [1, 0, 0] },
        { key: null, values: [0, 1, 0] },
      ],
      models: [{ key: 'm1', values: [1, 1, 2] }],
    });
  });

  test('totals over the range count each person once', async () => {
    expect((await report()).totals).toEqual({
      revenue: 1819,
      starsRevenue: 130,
      payments: 4,
      payers: 3,
      newPayers: 2,
      registrations: 2,
      generations: 4,
      failedGenerations: 1,
      activeUsers: 4,
      apiCostUsd: 0.54,
      adSpendUsd: 20,
      activeSubscriptions: 1,
    });
  });

  test('breakdowns: products, methods, generation types, models, sources', async () => {
    const { products, methods, generationTypes, models, sources } = await report();

    expect(products).toEqual([
      { product: 'subscription', revenue: 1490, payments: 2, payers: 2 },
      { product: 'trial', revenue: 199, payments: 1, payers: 1 },
      { product: 'topup', revenue: 130, payments: 1, payers: 1 },
    ]);
    expect(methods).toEqual([
      { method: 'CARD', revenue: 1689, payments: 3 },
      { method: 'TELEGRAM_STARS', revenue: 130, payments: 1 },
    ]);
    expect(generationTypes).toEqual([
      { type: 'IMAGE', completed: 4, failed: 0, apiCostUsd: 0.04 },
      { type: 'VIDEO', completed: 0, failed: 1, apiCostUsd: 0.5 },
    ]);
    expect(models).toEqual([
      { model: 'm1', completed: 4, failed: 0, apiCostUsd: 0.04 },
      { model: 'm2', completed: 0, failed: 1, apiCostUsd: 0.5 },
    ]);
    expect(sources).toEqual([
      { source: 'tg_ads', registrations: 1, payers: 1, revenue: 1189, adSpendUsd: 20 },
      { source: null, registrations: 1, payers: 1, revenue: 130, adSpendUsd: 0 },
    ]);
  });

  test('weekly cohorts: registration and first payment, unfinished weeks are null', async () => {
    const { cohorts } = await report();

    expect(cohorts.registration).toEqual([
      { weekStart: '2026-10-05', size: 2, retention: [100, null] },
      { weekStart: '2026-09-28', size: 1, retention: [100, 100] },
    ]);
    // Periods count from the exact first payment; a cell waits for every payer in the cohort.
    expect(cohorts.paying).toEqual([
      { weekStart: '2026-10-05', size: 2, retention: [null, null] },
      { weekStart: '2026-09-28', size: 1, retention: [100, null] },
    ]);
  });
});
