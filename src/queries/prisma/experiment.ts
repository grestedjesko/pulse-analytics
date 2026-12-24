import { Prisma } from '@/generated/prisma/client';
import prisma from '@/lib/prisma';

// Nullable JSON columns need Prisma.DbNull instead of a plain null.
type WithNullableRollout<T> = Omit<T, 'rollout'> & { rollout?: unknown };

function rolloutValue(rollout: unknown) {
  return rollout === null ? Prisma.DbNull : (rollout as Prisma.InputJsonValue | undefined);
}

export async function getWebsiteFlags(websiteId: string) {
  return prisma.client.featureFlag.findMany({
    where: { websiteId },
    include: { experiments: true },
    orderBy: { createdAt: 'asc' },
  });
}

export async function getWebsiteFlag(websiteId: string, flagId: string) {
  return prisma.client.featureFlag.findFirst({
    where: { id: flagId, websiteId },
    include: { experiments: true },
  });
}

export async function getWebsiteFlagByKey(websiteId: string, key: string) {
  return prisma.client.featureFlag.findFirst({ where: { websiteId, key } });
}

export async function createFlag(
  data: WithNullableRollout<Prisma.FeatureFlagUncheckedCreateInput>,
) {
  return prisma.client.featureFlag.create({
    data: { ...data, rollout: rolloutValue(data.rollout) },
  });
}

export async function updateFlag(
  flagId: string,
  data: WithNullableRollout<Prisma.FeatureFlagUpdateInput>,
) {
  return prisma.client.featureFlag.update({
    where: { id: flagId },
    data: { ...data, rollout: rolloutValue(data.rollout) },
  });
}

export async function deleteFlag(flagId: string) {
  return prisma.client.featureFlag.delete({ where: { id: flagId } });
}

export async function getWebsiteExperiments(websiteId: string) {
  return prisma.client.experiment.findMany({
    where: { websiteId },
    include: {
      flag: true,
      // The latest overall result, for the list.
      snapshots: { where: { dimension: null }, orderBy: { createdAt: 'desc' }, take: 1 },
    },
    orderBy: { createdAt: 'desc' },
  });
}

export async function getWebsiteExperiment(websiteId: string, experimentId: string) {
  return prisma.client.experiment.findFirst({
    where: { id: experimentId, websiteId },
    include: { flag: true },
  });
}

export async function getWebsiteExperimentByKey(websiteId: string, key: string) {
  return prisma.client.experiment.findFirst({ where: { websiteId, key } });
}

export async function getActiveFlagExperiment(flagId: string) {
  return prisma.client.experiment.findFirst({
    where: { flagId, status: { in: ['running', 'paused'] } },
  });
}

export async function createExperiment(data: Prisma.ExperimentUncheckedCreateInput) {
  return prisma.client.experiment.create({ data });
}

// An experiment together with the flag it splits people on.
export async function createExperimentWithFlag(
  flag: Prisma.FeatureFlagUncheckedCreateInput,
  experiment: Omit<Prisma.ExperimentUncheckedCreateInput, 'flagId'>,
) {
  return prisma.transaction(async (tx: any) => {
    await tx.featureFlag.create({ data: flag });

    return tx.experiment.create({ data: { ...experiment, flagId: flag.id } });
  });
}

// Ends an experiment and, given a winner, serves its value to everyone through
// the flag. One transaction: the flag never points at an unfinished decision.
// Returns null when the experiment was ended by someone else meanwhile.
export async function completeExperiment(
  experiment: { id: string; flagId: string },
  changes: { status: string; endedAt: Date; winner: string | null },
  winner?: { value: unknown },
) {
  return prisma.transaction(async (tx: any) => {
    const { count } = await tx.experiment.updateMany({
      where: { id: experiment.id, status: { in: ['running', 'paused'] } },
      data: changes,
    });

    if (!count) return null;

    if (winner) {
      await tx.featureFlag.update({
        where: { id: experiment.flagId },
        data: {
          enabled: true,
          rollout: { value: winner.value, percent: 100 } as Prisma.InputJsonValue,
        },
      });
    }

    return tx.experiment.findUnique({ where: { id: experiment.id }, include: { flag: true } });
  });
}

export async function updateExperiment(
  experimentId: string,
  data: Prisma.ExperimentUncheckedUpdateInput,
) {
  return prisma.client.experiment.update({ where: { id: experimentId }, data });
}

export async function deleteExperiment(experimentId: string) {
  return prisma.client.experiment.delete({ where: { id: experimentId } });
}

export async function getLatestExperimentSnapshot(
  experimentId: string,
  dimension: string | null = null,
) {
  return prisma.client.experimentSnapshot.findFirst({
    where: { experimentId, dimension },
    orderBy: { createdAt: 'desc' },
  });
}

export async function createExperimentSnapshot(
  data: Prisma.ExperimentSnapshotUncheckedCreateInput,
) {
  return prisma.client.experimentSnapshot.create({ data });
}
