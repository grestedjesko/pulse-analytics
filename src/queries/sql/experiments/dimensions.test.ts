import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import type { MetricDefinition } from '@/lib/experiments/rules';
import { insertEvent, rawQueryOn } from './testing';

// Results broken down by a person attribute (platform, country, device), taken
// from the session of the person's first exposure.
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

const exposure = (
  person: string,
  variation: string,
  at: string,
  session: { os?: string; country?: string },
) =>
  insertEvent(db.client, {
    website: WEBSITE,
    person,
    name: EXPOSURE_EVENT,
    at,
    data: { experiment_id: EXPERIMENT, variation_id: variation },
    session,
  });

const event = (person: string, name: string, at: string) =>
  insertEvent(db.client, { website: WEBSITE, person, name, at });

const metric = (definition: Record<string, unknown>) =>
  ({ id: 'm', name: 'M', role: 'primary', ...definition }) as MetricDefinition;

const byDimension = <T extends { dimension?: string; variation: string }>(rows: T[]) =>
  [...rows].sort((a, b) =>
    `${a.dimension}/${a.variation}`.localeCompare(`${b.dimension}/${b.variation}`),
  );

describe.runIf(DATABASE_URL)('experiment results by dimension (Postgres)', () => {
  beforeAll(async () => {
    db.client = new Client({ connectionString: DATABASE_URL });
    await db.client.connect();
    await db.client.query('begin');

    // alice was first exposed on iOS, later again on Android: she counts as iOS
    await exposure('alice', 'control', '2026-10-02T10:00:00Z', { os: 'iOS', country: 'RU' });
    await exposure('alice', 'control', '2026-10-03T10:00:00Z', { os: 'Android', country: 'RU' });
    await exposure('bob', 'control', '2026-10-02T10:00:00Z', { os: 'Android', country: 'KZ' });
    await exposure('carol', 'new-packages', '2026-10-02T10:00:00Z', { os: 'iOS', country: 'RU' });
    await exposure('dan', 'new-packages', '2026-10-02T10:00:00Z', {});

    await event('alice', 'payment_completed', '2026-10-02T11:00:00Z');
    await event('carol', 'purchase_modal_opened', '2026-10-02T11:00:00Z');
    await event('carol', 'payment_completed', '2026-10-02T11:05:00Z');
    await event('dan', 'payment_completed', '2026-10-02T11:00:00Z');
  });

  afterAll(async () => {
    await db.client?.query('rollback');
    await db.client?.end();
  });

  test('splits a metric by the platform of the first exposure', async () => {
    const [rows] = await getMetricAggregates(
      WEBSITE,
      EXPERIMENT,
      metric({ type: 'event', event: 'payment_completed' }),
      START,
      END,
      'os',
    );

    expect(byDimension(rows)).toEqual([
      { dimension: '(unknown)', variation: 'new-packages', users: 1, sum: 1, sumSquares: 1 },
      { dimension: 'Android', variation: 'control', users: 1, sum: 0, sumSquares: 0 },
      { dimension: 'iOS', variation: 'control', users: 1, sum: 1, sumSquares: 1 },
      { dimension: 'iOS', variation: 'new-packages', users: 1, sum: 1, sumSquares: 1 },
    ]);
  });

  test('splits by country', async () => {
    const [rows] = await getMetricAggregates(
      WEBSITE,
      EXPERIMENT,
      metric({ type: 'event', event: 'payment_completed' }),
      START,
      END,
      'country',
    );

    expect(byDimension(rows).map(r => [r.dimension, r.variation, r.users])).toEqual([
      ['(unknown)', 'new-packages', 1],
      ['KZ', 'control', 1],
      ['RU', 'control', 1],
      ['RU', 'new-packages', 1],
    ]);
  });

  test('splits every funnel step', async () => {
    const steps = await getMetricAggregates(
      WEBSITE,
      EXPERIMENT,
      metric({
        type: 'funnel',
        steps: [
          { type: 'event', value: 'purchase_modal_opened' },
          { type: 'event', value: 'payment_completed' },
        ],
      }),
      START,
      END,
      'os',
    );

    expect(steps).toHaveLength(2);
    expect(
      steps[1].find(r => r.dimension === 'iOS' && r.variation === 'new-packages'),
    ).toMatchObject({ users: 1, sum: 1 });
  });

  test('without a dimension the rows have none', async () => {
    const [rows] = await getMetricAggregates(
      WEBSITE,
      EXPERIMENT,
      metric({ type: 'event', event: 'payment_completed' }),
      START,
      END,
    );

    expect(rows.every(row => !('dimension' in row))).toBe(true);
  });

  test('rejects an unknown dimension', async () => {
    await expect(
      getMetricAggregates(
        WEBSITE,
        EXPERIMENT,
        metric({ type: 'event', event: 'payment_completed' }),
        START,
        END,
        'distinct_id; drop table session' as any,
      ),
    ).rejects.toThrow(/dimension/i);
  });
});
