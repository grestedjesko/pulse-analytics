import { expect, test, vi } from 'vitest';
import { createSerialCache } from './cache';

test('the same key within the TTL is computed once', async () => {
  let now = 0;
  const load = vi.fn(async (key: string) => `value:${key}`);
  const cached = createSerialCache(load, { ttlMs: 1000, clock: () => now });

  expect(await cached('a')).toBe('value:a');
  now = 999;
  expect(await cached('a')).toBe('value:a');
  expect(load).toHaveBeenCalledTimes(1);

  now = 1001;
  await cached('a');
  expect(load).toHaveBeenCalledTimes(2);
});

test('loads run one at a time, and a waiting duplicate reuses the result', async () => {
  let running = 0;
  let maxRunning = 0;
  const load = vi.fn(async (key: string) => {
    running++;
    maxRunning = Math.max(maxRunning, running);
    await new Promise(resolve => setTimeout(resolve, 5));
    running--;
    return key;
  });
  const cached = createSerialCache(load, { ttlMs: 1000 });

  expect(await Promise.all([cached('a'), cached('b'), cached('a')])).toEqual(['a', 'b', 'a']);
  expect(maxRunning).toBe(1);
  expect(load).toHaveBeenCalledTimes(2);
});

test('a failed load is not cached', async () => {
  const load = vi.fn().mockRejectedValueOnce(new Error('pikme down')).mockResolvedValue('ok');
  const cached = createSerialCache(load, { ttlMs: 1000 });

  await expect(cached('a')).rejects.toThrow('pikme down');
  expect(await cached('a')).toBe('ok');
});

test('expired ranges are dropped, so the cache does not grow', async () => {
  let now = 0;
  const load = vi.fn(async (key: string) => key);
  const cached = createSerialCache(load, { ttlMs: 1000, clock: () => now });

  await cached('a');
  now = 1000;
  await cached('b');
  // Back in time `a` would still be fresh, had it been kept.
  now = 500;
  await cached('a');

  expect(load).toHaveBeenCalledTimes(3);
});
