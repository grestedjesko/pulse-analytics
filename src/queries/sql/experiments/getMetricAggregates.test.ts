import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import type { MetricDefinition } from '@/lib/experiments/rules';
import { insertEvent, rawQueryOn } from './testing';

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
const { getMetricAggregates } = await import('./getMetricAggregates');

const WEBSITE = randomUUID();
const EXPERIMENT = 'topup-packages';
const START = new Date('2026-10-01T00:00:00Z');
const END = new Date('2026-10-08T00:00:00Z');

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

const aggregates = (definition: Record<string, unknown>) =>
  getMetricAggregates(WEBSITE, EXPERIMENT, metric(definition), START, END);

describe.runIf(DATABASE_URL)('experiment metric aggregates (Postgres)', () => {
  beforeAll(async () => {
    db.client = new Client({ connectionString: DATABASE_URL });
    await db.client.connect();
    await db.client.query('begin');

    await exposure('alice', 'control', '2026-10-02T10:00:00Z');
    await exposure('carol', 'control', '2026-10-02T10:00:00Z');
    await exposure('bob', 'new-packages', '2026-10-02T10:00:00Z');
    await exposure('dan', 'control', '2026-10-02T10:00:00Z');
    await exposure('dan', 'new-packages', '2026-10-03T10:00:00Z');

    // alice completes the funnel and pays twice in the window, once after it
    await event('alice', 'purchase_modal_opened', '2026-10-02T10:05:00Z');
    await event('alice', 'packet_selected', '2026-10-02T10:06:00Z');
    await event('alice', 'payment_completed', '2026-10-02T10:07:00Z', { amount: 100 });
    await event('alice', 'payment_completed', '2026-10-03T10:00:00Z', { amount: 50 });
    await event('alice', 'payment_completed', '2026-10-09T10:00:00Z', { amount: 999 });

    // carol selects a packet before opening the modal: funnel stops at step 1
    await event('carol', 'packet_selected', '2026-10-02T10:01:00Z');
    await event('carol', 'purchase_modal_opened', '2026-10-02T10:02:00Z');

    // bob paid before his exposure, then visited the top-up page
    await event('bob', 'payment_completed', '2026-10-01T09:00:00Z', { amount: 70 });
    await insertEvent(db.client, {
      website: WEBSITE,
      person: 'bob',
      path: '/topup',
      at: '2026-10-02T11:00:00Z',
    });

    // not participants: dan saw both variations, erin was never exposed
    await event('dan', 'payment_completed', '2026-10-04T10:00:00Z', { amount: 30 });
    await event('erin', 'payment_completed', '2026-10-04T10:00:00Z', { amount: 40 });
  });

  afterAll(async () => {
    await db.client?.query('rollback');
    await db.client?.end();
  });

  test('event metric: participants who did the event after exposure', async () => {
    const [rows] = await aggregates({ type: 'event', event: 'payment_completed' });

    expect(rows).toEqual([
      { variation: 'control', users: 2, sum: 1, sumSquares: 1 },
      { variation: 'new-packages', users: 1, sum: 0, sumSquares: 0 },
    ]);
  });

  test('value metric: per-person sum of a numeric property inside the window', async () => {
    const [rows] = await aggregates({
      type: 'value',
      event: 'payment_completed',
      property: 'amount',
    });

    expect(rows).toEqual([
      { variation: 'control', users: 2, sum: 150, sumSquares: 22500 },
      { variation: 'new-packages', users: 1, sum: 0, sumSquares: 0 },
    ]);
  });

  test('path metric: participants who viewed the page after exposure', async () => {
    const [rows] = await aggregates({ type: 'path', path: '/topup' });

    expect(rows).toEqual([
      { variation: 'control', users: 2, sum: 0, sumSquares: 0 },
      { variation: 'new-packages', users: 1, sum: 1, sumSquares: 1 },
    ]);
  });

  test('funnel metric: one series per step, steps must happen in order', async () => {
    const steps = await aggregates({
      type: 'funnel',
      steps: [
        { type: 'event', value: 'purchase_modal_opened' },
        { type: 'event', value: 'packet_selected' },
        { type: 'event', value: 'payment_completed' },
      ],
    });

    expect(steps.map(rows => rows.find(r => r.variation === 'control')?.sum)).toEqual([2, 1, 1]);
    expect(steps.map(rows => rows.find(r => r.variation === 'new-packages')?.sum)).toEqual([
      0, 0, 0,
    ]);
    expect(steps[0][0].users).toBe(2);
  });
});
