import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  BATCH_SIZE,
  FIRST_RUN_DELAY_MS,
  getReplayRetentionDays,
  isSessionReplayDisabled,
  MAX_BATCHES_PER_RUN,
  purgeExpiredRecordings,
  RUN_INTERVAL_MS,
  startReplayRetention,
} from './replay-retention';

const deleteBatch = vi.hoisted(() => vi.fn());

vi.mock('@/queries/sql/replays/deleteExpiredRecordings', () => ({
  deleteExpiredRecordingsBatch: deleteBatch,
}));

const full = { locked: true, replays: BATCH_SIZE, heatmapEvents: 0 };
const last = { locked: true, replays: 3, heatmapEvents: 0 };

beforeEach(() => {
  deleteBatch.mockReset().mockResolvedValue(last);
  vi.stubEnv('DATABASE_URL', 'postgresql://user@localhost/db');
  vi.stubEnv('CLICKHOUSE_URL', '');
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('settings', () => {
  test.each(['1', 'true', 'TRUE'])('DISABLE_SESSION_REPLAY=%s disables replay', value => {
    expect(isSessionReplayDisabled(value)).toBe(true);
  });

  test.each(['', '0', 'false'])('DISABLE_SESSION_REPLAY="%s" keeps replay', value => {
    expect(isSessionReplayDisabled(value)).toBe(false);
  });

  test('reads a positive number of days', () => {
    expect(getReplayRetentionDays(' 14 ')).toBe(14);
  });

  test.each(['', '0'])('keeps everything for "%s"', value => {
    expect(getReplayRetentionDays(value)).toBeNull();
    expect(console.warn).not.toHaveBeenCalled();
  });

  test.each(['-1', '1.5', '14d', 'abc', '999999999'])('rejects "%s"', value => {
    expect(getReplayRetentionDays(value)).toBeNull();
    expect(console.warn).toHaveBeenCalledOnce();
  });
});

describe('purge', () => {
  test('repeats full batches and stops at a partial one', async () => {
    deleteBatch.mockResolvedValueOnce(full).mockResolvedValueOnce(full);

    await purgeExpiredRecordings(14);

    expect(deleteBatch).toHaveBeenCalledTimes(3);
  });

  test('caps the batches of one run', async () => {
    deleteBatch.mockResolvedValue(full);

    await purgeExpiredRecordings(14);

    expect(deleteBatch).toHaveBeenCalledTimes(MAX_BATCHES_PER_RUN);
  });

  test('stops when another replica holds the lock', async () => {
    deleteBatch.mockResolvedValue({ locked: false, replays: 0, heatmapEvents: 0 });

    await purgeExpiredRecordings(14);

    expect(deleteBatch).toHaveBeenCalledOnce();
  });

  test('logs errors instead of throwing', async () => {
    deleteBatch.mockRejectedValue(new Error('boom'));

    await expect(purgeExpiredRecordings(14)).resolves.toBeUndefined();
    expect(console.error).toHaveBeenCalled();
  });
});

describe('schedule', () => {
  test('runs after a delay and then periodically', async () => {
    vi.useFakeTimers();
    vi.stubEnv('REPLAY_RETENTION_DAYS', '14');

    startReplayRetention();
    expect(deleteBatch).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(FIRST_RUN_DELAY_MS);
    await vi.waitFor(() => expect(deleteBatch).toHaveBeenCalledTimes(1));

    await vi.advanceTimersByTimeAsync(RUN_INTERVAL_MS);
    await vi.waitFor(() => expect(deleteBatch).toHaveBeenCalledTimes(2));
  });

  test.each([
    ['REPLAY_RETENTION_DAYS', ''],
    ['CLICKHOUSE_URL', 'http://clickhouse:8123/db'],
  ])('does not schedule with %s="%s"', (name, value) => {
    vi.useFakeTimers();
    vi.stubEnv('REPLAY_RETENTION_DAYS', '14');
    vi.stubEnv(name, value);

    startReplayRetention();

    expect(vi.getTimerCount()).toBe(0);
  });
});
