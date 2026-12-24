// budget.ts: what the open worlds may use in a day, all together, and which world a newcomer goes to. Pure: cloud/hall.ts keeps it.
// This is where the bill ends. Past any of these whoever comes plays alone, which costs nothing.

/** A world is full to a newcomer at this many: the last seats are for friends of those inside, and for who comes back. */
export const FILLED = 18;
/** The most worlds awake at once: about 700 people. */
export const MOST_WORLDS = 40;
/** Worlds tell the hall that they are awake this often. */
export const AWAKE_MS = 5 * 60_000;
/** The most a day may use. An hour of one world is 461 GB-s, $0.0058; twenty words that come in are one request, $0.15 a million
 *  (developers.cloudflare.com/durable-objects/platform/pricing, read 2026-12-24). So at most $1.73 and $2.25, four dollars. */
export const A_DAY = { hours: 300, words: 300e6 };

export interface Known { people: number; at: number }
export interface Used { day: string; turns: number; words: number }

export const dayOf = (now: number) => new Date(now).toISOString().slice(0, 10);
const today = (used: Used | undefined, now: number): Used => (used?.day === dayOf(now) ? used : { day: dayOf(now), turns: 0, words: 0 });
/** What is counted when a world has said that it was awake for another turn and heard `words`. */
export function count(used: Used | undefined, words: number, now: number): Used {
  const u = today(used, now);
  return { ...u, turns: u.turns + 1, words: u.words + words };
}
export function spent(used: Used | undefined, now: number) {
  const u = today(used, now);
  return (u.turns * AWAKE_MS) / 3_600_000 >= A_DAY.hours || u.words >= A_DAY.words;
}
/** The world for whoever comes, or null when the house is full. The fullest that has room: one alone is dull, and costs as much as a full one. */
export function pick(worlds: ReadonlyMap<string, Known>, now: number): string | null {
  const people = (w: Known) => (now - w.at > AWAKE_MS * 2.5 ? 0 : w.people); // one that has said nothing for two of its turns is asleep
  const open = [...worlds].filter(([, w]) => people(w) > 0 && people(w) < FILLED).sort((a, b) => b[1].people - a[1].people)[0];
  if (open) return open[0];
  if ([...worlds.values()].filter((w) => people(w) > 0).length >= MOST_WORLDS) return null;
  return [...worlds].find(([, w]) => people(w) === 0)?.[0] ?? `open-${worlds.size + 1}`; // an old world wakes before a new one is made
}
