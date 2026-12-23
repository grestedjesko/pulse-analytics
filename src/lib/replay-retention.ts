/* eslint-disable no-console */
import { isRelationalOnly } from '@/lib/db';

const DAY_MS = 24 * 60 * 60 * 1000;

export const BATCH_SIZE = 1000;
export const MAX_BATCHES_PER_RUN = 500;
export const FIRST_RUN_DELAY_MS = 3 * 60 * 1000;
export const RUN_INTERVAL_MS = 6 * 60 * 60 * 1000;

export function isSessionReplayDisabled(value = process.env.DISABLE_SESSION_REPLAY) {
  return /^(1|true)$/i.test(value?.trim() ?? '');
}

/** Days to keep recordings, or null to keep everything. */
export function getReplayRetentionDays(value = process.env.REPLAY_RETENTION_DAYS) {
  const text = value?.trim();

  if (!text || text === '0') {
    return null;
  }

  const days = Number(text);

  // The upper bound keeps the cutoff a valid date.
  if (!/^\d+$/.test(text) || days > 36500) {
    console.warn(`Invalid REPLAY_RETENTION_DAYS "${value}": recordings are kept forever.`);
    return null;
  }

  return days || null;
}

export async function purgeExpiredRecordings(days: number) {
  try {
    // Imported here so that reading the settings above does not open a database client.
    const { deleteExpiredRecordingsBatch } = await import(
      '@/queries/sql/replays/deleteExpiredRecordings'
    );
    const cutoff = new Date(Date.now() - days * DAY_MS);
    let replays = 0;
    let heatmapEvents = 0;

    for (let i = 0; i < MAX_BATCHES_PER_RUN; i++) {
      const batch = await deleteExpiredRecordingsBatch(cutoff, BATCH_SIZE);

      replays += batch.replays;
      heatmapEvents += batch.heatmapEvents;

      if (!batch.locked || (batch.replays < BATCH_SIZE && batch.heatmapEvents < BATCH_SIZE)) {
        break;
      }
    }

    if (replays || heatmapEvents) {
      console.log(
        `Replay retention: deleted ${replays} replay chunks and ${heatmapEvents} heatmap events.`,
      );
    }
  } catch (e) {
    console.error('Replay retention failed:', e);
  }
}

export function startReplayRetention() {
  const days = getReplayRetentionDays();

  if (!days || !isRelationalOnly()) {
    return;
  }

  const run = () => purgeExpiredRecordings(days);

  setTimeout(() => {
    run();
    setInterval(run, RUN_INTERVAL_MS).unref();
  }, FIRST_RUN_DELAY_MS).unref();
}
