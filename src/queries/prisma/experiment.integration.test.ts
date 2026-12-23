import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { buildFeaturePayload, toFlagDefinitions } from '@/lib/experiments/features';

// PULSE_TEST_DATABASE_URL=postgresql://pulse:pulse@localhost:5432/pulse pnpm test
const DATABASE_URL = process.env.PULSE_TEST_DATABASE_URL;

const variations = [
  { key: 'control', name: 'Control', value: 'old', weight: 50 },
  { key: 'b', name: 'B', value: 'new', weight: 50 },
];

describe.runIf(DATABASE_URL)('finishing an experiment (Postgres)', () => {
  const websiteId = randomUUID();
  let flagId: string;
  let experimentId: string;
  let prisma: typeof import('@/lib/prisma')['default'];
  let queries: typeof import('./experiment');

  beforeAll(async () => {
    vi.stubEnv('DATABASE_URL', DATABASE_URL);
    prisma = (await import('@/lib/prisma')).default;
    queries = await import('./experiment');
  });

  const clean = async () => {
    await prisma.client.experiment.deleteMany({ where: { websiteId } });
    await prisma.client.featureFlag.deleteMany({ where: { websiteId } });
  };

  beforeEach(async () => {
    await clean();
    flagId = randomUUID();
    experimentId = randomUUID();
    await queries.createExperimentWithFlag(
      { id: flagId, websiteId, key: 'price', enabled: true, defaultValue: 'old' },
      { id: experimentId, websiteId, key: 'price', name: 'Price', status: 'running', variations },
    );
  });

  afterAll(async () => {
    await clean();
    await prisma.client.$disconnect();
    vi.unstubAllEnvs();
  });

  const served = async () => {
    const flags = await prisma.client.featureFlag.findMany({
      where: { websiteId },
      include: { experiments: true },
    });

    return buildFeaturePayload(toFlagDefinitions(flags as any)).features.price;
  };

  const finish = (winner?: { key: string; value: unknown }) =>
    queries.completeExperiment(
      { id: experimentId, flagId },
      { status: 'completed', endedAt: new Date(), winner: winner?.key ?? null },
      winner,
    );

  test('the winner is served to everyone', async () => {
    expect((await served()).rules).toEqual([
      expect.objectContaining({ id: 'experiment:price', variations: ['old', 'new'] }),
    ]);

    expect(await finish(variations[1])).toMatchObject({ status: 'completed', winner: 'b' });

    expect((await served()).rules).toEqual([{ id: 'rollout:price', force: 'new' }]);
  });

  test('without a winner everyone is back on the default', async () => {
    await finish();

    expect(await served()).toEqual({ defaultValue: 'old', rules: [] });
  });

  test('a finished experiment cannot be finished again with another winner', async () => {
    await finish(variations[1]);

    expect(await finish(variations[0])).toBeNull();
    expect((await served()).rules).toEqual([{ id: 'rollout:price', force: 'new' }]);
  });
});
