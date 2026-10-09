import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { insertEvent, rawQueryOn } from '../experiments/testing';

// pulse: the funnel counts people (coalesce(distinct_id, session_id)), so a
// signed-in user who starts on one device and finishes on another converts.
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

const { getFunnel } = await import('./getFunnel');

const WEBSITE = randomUUID();

const visit = (person: string | null, at: string, path = '/', name: string | null = null) =>
  insertEvent(db.client, { website: WEBSITE, person, at, path, name });

const funnel = () =>
  getFunnel(
    WEBSITE,
    {
      startDate: new Date('2026-10-01T00:00:00Z'),
      endDate: new Date('2026-10-08T00:00:00Z'),
      window: 60,
      steps: [
        { type: 'path', value: '/topup' },
        { type: 'event', value: 'payment_completed' },
      ],
    },
    {} as any,
  );

describe.runIf(DATABASE_URL)('funnel by person (Postgres)', () => {
  beforeAll(async () => {
    db.client = new Client({ connectionString: DATABASE_URL });
    await db.client.connect();
    await db.client.query('begin');

    // alice opens top-up on two devices and pays from the second one
    await visit('alice', '2026-10-02T10:00:00Z', '/topup');
    await visit('alice', '2026-10-02T10:05:00Z', '/topup');
    await visit('alice', '2026-10-02T10:20:00Z', '/', 'payment_completed');
    // bob opens top-up and leaves
    await visit('bob', '2026-10-02T11:00:00Z', '/topup');
    // an anonymous visitor converts within one session only
    await visit(null, '2026-10-02T12:00:00Z', '/topup');
  });

  afterAll(async () => {
    await db.client?.query('rollback');
    await db.client?.end();
  });

  test('each person enters a step once, across sessions', async () => {
    const [first] = await funnel();

    expect(first.visitors).toBe(3);
  });

  test('a person who finishes on another device converts', async () => {
    const [, second] = await funnel();

    expect(second.visitors).toBe(1);
  });
});
