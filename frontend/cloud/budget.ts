// budget.ts: what the open worlds may use in a day, all together, and which world a newcomer goes to. Pure: cloud/hall.ts keeps it.
// This is where the bill ends. Past any of these whoever comes plays alone, which costs nothing.

/** A world is full to a newcomer at this many: the last seats are for friends of those inside, and for who comes back. */
export const FILLED = 18;
/** The most worlds awake at once: about 700 people. */
export const MOST_WORLDS = 40;
/** A world tells the hall that it is awake at least this often. */
export const AWAKE_MS = 5 * 60_000;
/** An object is still paid for this long after it has nothing more to do. */
export const STILL_MS = 10_000;
/** The most a day may use, and what that costs past the paid plan's own share, dollars. An hour of one world is 461 GB-s; twenty words that
 *  come in are one request (developers.cloudflare.com/durable-objects/platform/pricing, read 2026-12-24). */
export const A_DAY = { ms: 300 * 3_600_000, words: 300e6, rows: 3e6 };
export const PRICE = { ms: (0.128 / 1000) * 12.5e-6, words: 0.15e-6 / 20, rows: 1e-6 };

export interface Known { people: number; at: number }
export interface Use { ms: number; words: number; rows: number }
export interface Used extends Use { day: string }

export const dayOf = (now: number) => new Date(now).toISOString().slice(0, 10);
const today = (used: Used | undefined, now: number): Used => (used?.day === dayOf(now) ? used : { day: dayOf(now), ms: 0, words: 0, rows: 0 });
/** What is counted when a world has said what it used. */
export function count(used: Used | undefined, { ms, words, rows }: Use, now: number): Used {
  const u = today(used, now);
  return { day: u.day, ms: u.ms + ms, words: u.words + words, rows: u.rows + rows };
}
export function spent(used: Used | undefined, now: number) {
  const u = today(used, now);
  return u.ms >= A_DAY.ms || u.words >= A_DAY.words || u.rows >= A_DAY.rows;
}
/** The world for whoever comes, or null when the house is full. The fullest that has room: one alone is dull, and costs as much as a full one. */
export function pick(worlds: ReadonlyMap<string, Known>, now: number): string | null {
  const people = (w: Known) => (now - w.at > AWAKE_MS * 2.5 ? 0 : w.people); // one that has said nothing for two of its turns is asleep
  const open = [...worlds].filter(([, w]) => people(w) > 0 && people(w) < FILLED).sort((a, b) => b[1].people - a[1].people)[0];
  if (open) return open[0];
  if ([...worlds.values()].filter((w) => people(w) > 0).length >= MOST_WORLDS) return null;
  return [...worlds].find(([, w]) => people(w) === 0)?.[0] ?? `open-${worlds.size + 1}`; // an old world wakes before a new one is made
}
