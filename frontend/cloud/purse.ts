// purse.ts: every request that wakes an object is paid for first, out of what its kind may spend in a day (budget.ts). A server takes a
// share of a purse at once, so that most requests ask nobody; what it forgets with its memory is counted as spent, so no day costs more.
import { DAY_USD, SHARE_USD, type Purse } from './budget.ts';
import type { Env } from './env.ts';

/** An empty purse is not asked again for this long. */
const EMPTY_MS = 30_000;
const left = new Map<Purse, number>(), empty = new Map<Purse, number>();

/** Whether there is `usd` left for it, which is spent then. */
export async function pay(env: Env, purse: Purse, usd: number): Promise<boolean> {
  if ((empty.get(purse) ?? 0) > Date.now()) return false;
  while ((left.get(purse) ?? 0) < usd) {
    if (usd > DAY_USD[purse]) return false;
    if (!await env.HALLS.get(env.HALLS.idFromName('open')).share(purse)) {
      console.warn('a purse is empty for today', { purse });
      empty.set(purse, Date.now() + EMPTY_MS);
      return false;
    }
    left.set(purse, (left.get(purse) ?? 0) + SHARE_USD);
  }
  left.set(purse, left.get(purse)! - usd);
  return true;
}
