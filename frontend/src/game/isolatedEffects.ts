// isolatedEffects.ts: a list of named effects, each run whatever the others do: a sound that is missing must never cost the player what they won.

export type Effect = readonly [name: string, fn: (() => unknown) | null | undefined];

/** Says that one threw: in a dev build on the console, where a play spec reads it (tests/e2e/_isolatedFailures.js). The players' build has no console calls
 *  (vite.config.js): there it goes where an uncaught error goes, to the robots that play that build (tests/robot/run.mjs) and the diary (render/DiaryKeeper.tsx). */
export function reportIsolatedFailure(where: string, error: unknown) {
  if (import.meta.env.DEV) { console.error(`isolated failure in ${where}:`, error); return; }
  const told = new Error(`${where}: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
  if (error instanceof Error) told.stack = `${told}\n${error.stack}`;
  globalThis.reportError?.(told);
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
