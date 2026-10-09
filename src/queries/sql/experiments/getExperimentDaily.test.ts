import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import type { MetricDefinition } from '@/lib/experiments/rules';
import { insertEvent, rawQueryOn } from './testing';

// Cumulative participants and metric per day and variation, for the chart.
// PULSE_TEST_DATABASE_URL=postgresql://pulse:pulse@localhost:5432/pulse pnpm test
const DATABASE_URL = process.env.PULSE_TEST_DATABASE_URL;

const db = vi.hoisted(() => ({ client: null as any }));

vi.mock('@/lib/prisma', () => ({
  default: {
    rawQuery: (sql: string, data: Record<string, any>) => rawQueryOn(db.client, sql, data),
  },
}));

const { EXPOSURE_EVENT } = await import('./getExperimentExposures');
const { getExperimentDaily } = await import('./getExperimentDaily');

const WEBSITE = randomUUID();
const EXPERIMENT = 'topup-packages';
const START = new Date('2026-10-01T00:00:00Z');
const END = new Date('2026-10-04T23:00:00Z');

const exposure = (person: string, variation: string, at: string) =>
  insertEvent(db.client, {
    website: WEBSITE,
    person,
    name: EXPOSURE_EVENT,
    at,
    data: { experiment_id: EXPERIMENT, variation_id: variation },
  });

const event = (person: string, name: string, at: string, data = {}) =>
  insertEvent(db.client, { website: WEBSITE, person, name, at, data });

const metric = (definition: Record<string, unknown>) =>
  ({ id: 'm', name: 'M', role: 'primary', ...definition }) as MetricDefinition;

const daily = (definition: Record<string, unknown> | null, timezone = 'UTC') =>
  getExperimentDaily(
    WEBSITE,
    EXPERIMENT,
    definition && metric(definition),
    START,
    END,
    timezone,
  );

const cell = (rows: Awaited<ReturnType<typeof daily>>, day: string, variation: string) =>
  rows.find(r => r.day === day && r.variation === variation);

describe.runIf(DATABASE_URL)('experiment daily series (Postgres)', () => {
  beforeAll(async () => {
    db.client = new Client({ connectionString: DATABASE_URL });
    await db.client.connect();
    await db.client.query('begin');

    await exposure('alice', 'control', '2026-10-02T10:00:00Z');
    // 22:30 UTC on the 2nd is already the 3rd in Moscow
    await exposure('erin', 'control', '2026-10-02T22:30:00Z');
    await exposure('bob', 'new-packages', '2026-10-03T09:00:00Z');
    await exposure('carol', 'control', '2026-10-04T09:00:00Z');

    await event('alice', 'purchase_modal_opened', '2026-10-02T12:00:00Z');
    await event('alice', 'payment_completed', '2026-10-03T12:00:00Z', { amount: 100 });
    await event('alice', 'payment_completed', '2026-10-04T12:00:00Z', { amount: 50 });
    await event('bob', 'payment_completed', '2026-10-03T12:00:00Z', { amount: 30 });
  });

  afterAll(async () => {
    await db.client?.query('rollback');
    await db.client?.end();
  });

  test('counts participants cumulatively from the first day of the run', async () => {
    const rows = await daily(null);

    expect([...new Set(rows.map(r => r.day))]).toEqual([
      '2026-10-01',
      '2026-10-02',
      '2026-10-03',
      '2026-10-04',
    ]);
    expect(rows.filter(r => r.variation === 'control').map(r => r.users)).toEqual([0, 2, 2, 3]);
    expect(rows.filter(r => r.variation === 'new-packages').map(r => r.users)).toEqual([
      0, 0, 1, 1,
    ]);
    expect(rows.every(r => r.value === 0)).toBe(true);
  });

  test('days follow the time zone', async () => {
    const rows = await daily(null, 'Europe/Moscow');

    expect(cell(rows, '2026-10-02', 'control')?.users).toBe(1);
    expect(cell(rows, '2026-10-03', 'control')?.users).toBe(2);
  });

  test('an event metric counts people who converted by that day', async () => {
    const rows = await daily({ type: 'event', event: 'payment_completed' });

    expect(cell(rows, '2026-10-02', 'control')?.value).toBe(0);
    expect(cell(rows, '2026-10-03', 'control')?.value).toBe(1);
    expect(cell(rows, '2026-10-04', 'control')?.value).toBe(1);
    expect(cell(rows, '2026-10-03', 'new-packages')?.value).toBe(1);
  });

  test('a value metric sums the property by that day', async () => {
    const rows = await daily({
      type: 'value',
      event: 'payment_completed',
      property: 'amount',
    });

    expect(cell(rows, '2026-10-03', 'control')?.value).toBe(100);
    expect(cell(rows, '2026-10-04', 'control')?.value).toBe(150);
    expect(cell(rows, '2026-10-04', 'new-packages')?.value).toBe(30);
  });

  test('a funnel counts people who reached its last step in order', async () => {
    const rows = await daily({
      type: 'funnel',
      steps: [
        { type: 'event', value: 'purchase_modal_opened' },
        { type: 'event', value: 'payment_completed' },
      ],
    });

    expect(cell(rows, '2026-10-02', 'control')?.value).toBe(0);
    expect(cell(rows, '2026-10-03', 'control')?.value).toBe(1);
    expect(cell(rows, '2026-10-04', 'new-packages')?.value).toBe(0);
  });

  test('rejects an invalid time zone', async () => {
    await expect(daily(null, "UTC'; drop table session; --")).rejects.toThrow(/time zone/i);
  });
});
