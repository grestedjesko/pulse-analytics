// In-process cache for the Business tab. The PIKME role behind postgres_fdw
// allows only a few connections, so reports are computed strictly one at a
// time and reused for a while; a duplicate request waiting in the queue picks
// up the fresh result instead of running the same queries again.
export function createSerialCache<T>(
  load: (key: string) => Promise<T>,
  { ttlMs, clock = Date.now }: { ttlMs: number; clock?: () => number },
) {
  const entries = new Map<string, { value: T; at: number }>();
  let queue: Promise<unknown> = Promise.resolve();

  const fresh = (key: string) => {
    const entry = entries.get(key);
    return entry && clock() - entry.at < ttlMs ? entry : null;
  };

  return (key: string): Promise<T> => {
    const hit = fresh(key);
    if (hit) return Promise.resolve(hit.value);

    const run = queue.then(async () => {
      const ready = fresh(key);
      if (ready) return ready.value;
      const value = await load(key);
      // Every picked range is its own key, so drop what has expired.
      for (const [old, entry] of entries) {
        if (clock() - entry.at >= ttlMs) entries.delete(old);
      }
      entries.set(key, { value, at: clock() });
      return value;
    });
    queue = run.catch(() => undefined);
    return run;
  };
}
