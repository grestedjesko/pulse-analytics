export async function register() {
  // The positive check lets the bundler drop the Node-only code from the edge build.
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    if (process.env.NEXT_PHASE !== 'phase-production-build') {
      const { startReplayRetention } = await import('@/lib/replay-retention');

      startReplayRetention();
    }
  }
}
