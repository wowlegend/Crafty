// isolatedEffects.ts: a list of named effects, each run whatever the others do: a sound that is missing must never cost the player what they won.

export type Effect = readonly [name: string, fn: (() => unknown) | null | undefined];
declare global { interface Window { __isolatedFailures?: { count: number; last: string } } }

let failureCount = 0;
// Set at load, so that a page with no failure can be told from one that never counted.
if (typeof window !== 'undefined' && import.meta.env.DEV) window.__isolatedFailures = { count: 0, last: '' };

/** Says that one threw, in a dev build: on the console, where a play spec reads it (tests/e2e/_isolatedFailures.js), and in a counter. */
export function reportIsolatedFailure(where: string, error: unknown) {
  if (!import.meta.env.DEV) return;
  failureCount++;
  console.error(`isolated failure in ${where}:`, error);
  if (typeof window !== 'undefined') {
    window.__isolatedFailures = { count: failureCount, last: `${where}: ${error instanceof Error ? error.message : String(error)}` };
  }
}

/** Runs each in turn. Returns the ones that threw. */
export function runIsolatedEffects(effects: Iterable<Effect>) {
  const failed: { name: string; error: unknown }[] = [];
  const isolate = (name: string, fn: Effect[1]) => {
    try { fn?.(); } catch (error) { failed.push({ name, error }); reportIsolatedFailure(name, error); }
  };
  for (const [name, fn] of effects) isolate(name, fn);
  return failed;
}
