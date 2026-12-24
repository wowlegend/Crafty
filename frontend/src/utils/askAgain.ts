/** What a download that failed waits before it is asked for once more: a phone goes from wifi to its own network, a train
 *  into a tunnel. Without it one lost request is a creature drawn as a box, or a house missing, until the next visit. */
export const WAITS_MS: readonly number[] = [1000, 3000, 8000, 20000];

/** `ask`, asked again after each of `waits` while it fails; the last failure is the caller's. */
export async function askAgain<T>(ask: () => Promise<T>, waits: readonly number[] = WAITS_MS): Promise<T> {
  for (const ms of waits) {
    try { return await ask(); } catch { await new Promise((r) => { setTimeout(r, ms); }); }
  }
  return ask();
}

/** `ask`, asked for until it comes: for what nobody would ask for a second time. */
export const untilItComes = <T>(ask: () => Promise<T>): Promise<T> => askAgain(ask).catch(() => untilItComes(ask));
