// purse.ts: every request that wakes an object is paid for first, out of what its kind may spend in a day (budget.ts), and one household has
// only a part of that. A server takes a share of a purse at once, so that most requests ask nobody; what it forgets with its memory is
// counted as spent, so no day costs more.
import { DAY_USD, HOUSE_USD, SHARE_USD, WORTH_A_ROW, type Purse } from './budget.ts';
import type { Env } from './env.ts';

/** An empty purse is not asked again for this long; a household that had its part is not until the day ends. */
const EMPTY_MS = 30_000, DAY_MS = 86_400_000;
/** Households one server remembers. */
const MANY = 20_000;
const left = new Map<Purse, number>(), empty = new Map<string, number>(), asking = new Map<Purse, Promise<void>>();
/** Households this server has asked the hall about today, and those it is to ask about. One address is answered by many servers, and each would
 *  give it a part of its own. */
const met = new Set<string>(), wondering = new Map<Purse, Set<string>>();
/** What each household used here: all of it, and what the hall has not heard of. */
const used = new Map<string, { all: number; told: number }>();
let day = 0;

/** A purse, or a household's part of it, is empty for now. */
export const isShut = (purse: Purse, house = '') => (empty.get(`${purse} ${house}`) ?? 0) > Date.now();
export function shut(purse: Purse, house = '', ms = EMPTY_MS) { if (empty.size > MANY) empty.clear(); empty.set(`${purse} ${house}`, Date.now() + ms); }

/** More of `purse` in hand, and the hall hears who used what there was. */
async function refill(env: Env, purse: Purse, usd: number) {
  const more = (left.get(purse) ?? 0) < usd ? Math.max(SHARE_USD, usd) : 0, who = [...wondering.get(purse) ?? []], front = `${purse} `, tell: Record<string, number> = {};
  for (const [key, u] of used) if (key.startsWith(front) && u.all - u.told >= WORTH_A_ROW) { tell[key.slice(front.length)] = u.all - u.told; u.told = u.all; }
  wondering.delete(purse); // who comes from now on is asked about the next time
  let said;
  try { said = await env.HALLS.get(env.HALLS.idFromName('open')).share(purse, more, tell, who); } catch (err) { // nobody can count it now: nothing is spent for a moment
    console.error('a purse was not reached', err);
    // Who is known here and has money in hand goes on; who was asked about waits.
    if (more) shut(purse, '', 2000); else for (const house of who) shut(purse, house, 2000);
    return;
  }
  const { ok, over } = said;
  if (met.size > MANY) met.clear();
  for (const house of who) met.add(`${purse} ${house}`);
  for (const house of over) shut(purse, house, DAY_MS - Date.now() % DAY_MS);
  if (ok) left.set(purse, (left.get(purse) ?? 0) + more); else { console.warn('a purse is empty for today', { purse }); shut(purse); }
}

/** Whether there is `usd` left for it, which is spent then. `house`: whose it is. */
export async function pay(env: Env, purse: Purse, usd: number, house = ''): Promise<boolean> {
  const today = Math.floor(Date.now() / 86_400_000), key = `${purse} ${house}`;
  if (today !== day) { day = today; used.clear(); empty.clear(); met.clear(); }
  const open = () => !isShut(purse) && !(house && (isShut(purse, house) || (used.get(key)?.all ?? 0) >= HOUSE_USD[purse]));
  if (usd > DAY_USD[purse]) return false;
  const isNew = () => !!house && !met.has(key);
  while (open() && (isNew() || (left.get(purse) ?? 0) < usd)) {
    // One question at a time, however many wait for its answer.
    if (isNew()) wondering.set(purse, (wondering.get(purse) ?? new Set()).add(house));
    if (!asking.has(purse)) asking.set(purse, refill(env, purse, usd).finally(() => asking.delete(purse)));
    await asking.get(purse);
  }
  if (!open()) return false;
  left.set(purse, left.get(purse)! - usd);
  if (house) {
    if (used.size > MANY) used.clear();
    const u = used.get(key) ?? { all: 0, told: 0 };
    u.all += usd;
    used.set(key, u);
  }
  return true;
}
