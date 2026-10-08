import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';

// Runs the real SQL against Postgres inside a transaction that is rolled back.
// PULSE_TEST_DATABASE_URL=postgresql://pulse:pulse@localhost:5432/pulse pnpm test
const DATABASE_URL = process.env.PULSE_TEST_DATABASE_URL;

const db = vi.hoisted(() => ({ client: null as any }));

// Same {{name}} -> $n substitution as executeRawQuery in src/lib/prisma.ts.
vi.mock('@/lib/prisma', () => ({
  default: {
    rawQuery: async (sql: string, data: Record<string, any>) => {
      const params: any[] = [];
      const text = sql.replaceAll(/\{\{\s*(\w+)(::\w+)?\s*}}/g, (_, name, type) => {
        params.push(data[name]);
        return `$${params.length}${type ?? ''}`;
      });
      return (await db.client.query(text, params)).rows;
    },
  },
}));

const { EXPOSURE_EVENT, exposuresQuery, getExperimentExposures } = await import(
  './getExperimentExposures'
);

const WEBSITE = randomUUID();
const OTHER_WEBSITE = randomUUID();
const START = new Date('2026-10-01T00:00:00Z');
const END = new Date('2026-10-08T00:00:00Z');

async function expose({
  website = WEBSITE,
  person,
  experiment = 'topup-packages',
  variation,
  at,
}: {
  website?: string;
  person: string | null;
  experiment?: string;
  variation: string;
  at: string;
}) {
  const session = randomUUID();
  const event = randomUUID();

  await db.client.query(
    'insert into session (session_id, website_id, distinct_id) values ($1, $2, $3)',
    [session, website, person],
  );
  await db.client.query(
    `insert into website_event (event_id, website_id, session_id, visit_id, url_path, event_type, event_name, created_at)
     values ($1, $2, $3, $4, '/', 2, $5, $6)`,
    [event, website, session, randomUUID(), EXPOSURE_EVENT, at],
  );
  for (const [key, value] of [
    ['experiment_id', experiment],
    ['variation_id', variation],
  ]) {
    await db.client.query(
      `insert into event_data (event_data_id, website_id, website_event_id, data_key, string_value, data_type, created_at)
       values ($1, $2, $3, $4, $5, 1, $6)`,
      [randomUUID(), website, event, key, value, at],
    );
  }
}

describe.runIf(DATABASE_URL)('experiment exposures (Postgres)', () => {
  beforeAll(async () => {
    db.client = new Client({ connectionString: DATABASE_URL });
    await db.client.connect();
    await db.client.query('begin');

    // alice: shown control twice -> one participant, first exposure counts
    await expose({ person: 'alice', variation: 'control', at: '2026-10-02T10:00:00Z' });
    await expose({ person: 'alice', variation: 'control', at: '2026-10-03T10:00:00Z' });
    // bob: shown the new variation
    await expose({ person: 'bob', variation: 'new-packages', at: '2026-10-04T10:00:00Z' });
    // carol: shown both -> excluded and counted as multiple exposure
    await expose({ person: 'carol', variation: 'control', at: '2026-10-02T10:00:00Z' });
    await expose({ person: 'carol', variation: 'new-packages', at: '2026-10-05T10:00:00Z' });
    // ignored: before the window, another experiment, no person, another website
    await expose({ person: 'dave', variation: 'control', at: '2026-09-30T10:00:00Z' });
    await expose({
      person: 'erin',
      experiment: 'other',
      variation: 'b',
      at: '2026-10-02T10:00:00Z',
    });
    await expose({ person: null, variation: 'control', at: '2026-10-02T10:00:00Z' });
    await expose({
      website: OTHER_WEBSITE,
      person: 'frank',
      variation: 'control',
      at: '2026-10-02T10:00:00Z',
    });
  });

  afterAll(async () => {
    await db.client?.query('rollback');
    await db.client?.end();
  });

  test('counts each person once in the variation they saw', async () => {
    const result = await getExperimentExposures(WEBSITE, 'topup-packages', START, END);

    expect(result.variations).toEqual({ control: 1, 'new-packages': 1 });
  });

  test('excludes people exposed to more than one variation and reports them', async () => {
    const result = await getExperimentExposures(WEBSITE, 'topup-packages', START, END);

    expect(result.multipleExposures).toBe(1);
  });

  test('uses the first exposure time of each person', async () => {
    const { sql, params } = exposuresQuery(WEBSITE, 'topup-packages', START, END);
    const prisma = (await import('@/lib/prisma')).default;

    const rows = await prisma.rawQuery(
      `with ${sql} select distinct_id, variation, exposed_at from exposures order by distinct_id`,
      params,
    );

    expect(rows).toEqual([
      {
        distinct_id: 'alice',
        variation: 'control',
        exposed_at: new Date('2026-10-02T10:00:00Z'),
      },
      {
        distinct_id: 'bob',
        variation: 'new-packages',
        exposed_at: new Date('2026-10-04T10:00:00Z'),
      },
    ]);
  });
});
