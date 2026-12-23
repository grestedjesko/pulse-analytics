import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';

// PULSE_TEST_DATABASE_URL=postgresql://pulse:pulse@localhost:5432/pulse pnpm test
const DATABASE_URL = process.env.PULSE_TEST_DATABASE_URL;

describe.runIf(DATABASE_URL)('rawTransaction (Postgres)', () => {
  let prisma: typeof import('./prisma')['default'];

  beforeAll(async () => {
    vi.stubEnv('DATABASE_URL', DATABASE_URL);
    prisma = (await import('./prisma')).default;
  });

  afterAll(async () => {
    await prisma?.client.$disconnect();
    vi.unstubAllEnvs();
  });

  const limits = { statementTimeoutMs: 200, timeoutMs: 5_000 };

  test('binds parameters and returns the rows', async () => {
    const rows = await prisma.rawTransaction(
      query => query('select {{value::int}} + 1 as next', { value: 1 }),
      limits,
    );

    expect(rows).toEqual([{ next: 2 }]);
  });

  test('cancels a statement that runs too long', async () => {
    await expect(
      prisma.rawTransaction(query => query('select 1 as done from pg_sleep(3)', {}), limits),
    ).rejects.toThrow(/statement timeout/);
  });

  test('the limit ends with the transaction', async () => {
    await prisma.rawTransaction(query => query('select 1 as one', {}), limits);

    const [row] = await prisma.rawQuery('show statement_timeout', {});

    expect(row.statement_timeout).toBe('0');
  });
});
