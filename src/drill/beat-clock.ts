type Clocked = { currentTime: number; getOutputTimestamp?: () => { contextTime?: number; performanceTime?: number } };

/**
 * A time on the metronome's audio clock (seconds) as a time on the performance.now() clock (ms), where the
 * microphone measures plucks. getOutputTimestamp includes the output latency the browser knows of.
 */
export function ctxToPerfMs(ctx: Clocked, ctxTime: number, nowPerf?: number): number {
  const ts = ctx.getOutputTimestamp?.();
  // a fresh context reports zeros until its output runs: only a real timestamp counts
  if (ts && ts.contextTime !== undefined && ts.performanceTime) return ts.performanceTime + (ctxTime - ts.contextTime) * 1000;
  return (nowPerf ?? performance.now()) + (ctxTime - ctx.currentTime) * 1000;
}
