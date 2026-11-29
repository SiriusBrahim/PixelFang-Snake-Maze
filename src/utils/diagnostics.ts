/**
 * Development-only diagnostics for the Game Over pipeline.
 *
 * Production users get no console noise: every helper is a no-op unless the
 * bundle was built in dev mode. Marks are named so a profiler timeline can
 * correlate the terminal trigger, the loop stop, the first Game Over paint and
 * the deferred post-game stages.
 */

const PREFIX = 'pf:game-over:';

export function diagnosticsEnabled(): boolean {
  try {
    return import.meta.env.DEV === true;
  } catch {
    return false;
  }
}

export function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

export function gameOverMark(name: string): void {
  if (!diagnosticsEnabled() || typeof performance === 'undefined') return;
  try {
    performance.mark(`${PREFIX}${name}`);
  } catch {
    // Diagnostics must never interfere with the transition they measure.
  }
}

/** Marks `end` and returns the elapsed milliseconds since `startedAt`. */
export function gameOverMeasure(name: string, startedAt: number): number {
  const elapsed = nowMs() - startedAt;
  if (!diagnosticsEnabled()) return elapsed;
  try {
    performance.mark(`${PREFIX}${name}`);
    performance.measure(
      `${PREFIX}${name}`,
      { start: startedAt, end: nowMs() }
    );
  } catch {
    // performance.measure with absolute times is not available everywhere.
  }
  return elapsed;
}

export function logGameOverDiagnostics(
  message: string,
  details: Record<string, unknown>
): void {
  if (!diagnosticsEnabled()) return;
  console.info(`[Pixelfang] ${message}`, details);
}
