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
/** Of those hours, the most that agents may have with no person there, so that people always find a world awake. */
export const ALONE_MS = 60 * 3_600_000;
/** The most agents in one world (src/open/leader.ts) and in all of them. */
export const AGENTS_A_WORLD = 6, MOST_AGENTS = 60;
export const PRICE = { ms: (0.128 / 1000) * 12.5e-6, words: 0.15e-6 / 20, rows: 1e-6 };

/** `people`: every seat that is taken; `agents`: those of them that a program has. */
export interface Known { people: number; at: number; agents?: number }
export interface Use { ms: number; words: number; rows: number }
export interface Used extends Use { day: string; /** Hours with only agents in them, ms. */ alone?: number }

export const dayOf = (now: number) => new Date(now).toISOString().slice(0, 10);
const today = (used: Used | undefined, now: number): Used => (used?.day === dayOf(now) ? used : { day: dayOf(now), ms: 0, words: 0, rows: 0 });
/** What is counted when a world has said what it used. */
export function count(used: Used | undefined, { ms, words, rows }: Use, now: number, alone = false): Used {
  const u = today(used, now);
  return { day: u.day, ms: u.ms + ms, words: u.words + words, rows: u.rows + rows, alone: (u.alone ?? 0) + (alone ? ms : 0) };
}
export function spent(used: Used | undefined, now: number) {
  const u = today(used, now);
  return u.ms >= A_DAY.ms || u.words >= A_DAY.words || u.rows >= A_DAY.rows;
}
export const aloneSpent = (used: Used | undefined, now: number) => (today(used, now).alone ?? 0) >= ALONE_MS;
type Worlds = ReadonlyMap<string, Known>;
const people = (w: Known, now: number) => (now - w.at > AWAKE_MS * 2.5 ? 0 : w.people); // one that has said nothing for two of its turns is asleep
const agents = (w: Known, now: number) => (people(w, now) ? w.agents ?? 0 : 0);
const awake = (worlds: Worlds, now: number) => [...worlds.values()].filter((w) => people(w, now) > 0).length;
const tooMany = (worlds: Worlds, now: number) => [...worlds.values()].reduce((n, w) => n + agents(w, now), 0) >= MOST_AGENTS;

/** The world for whoever comes, or null when the house is full. The fullest that has room: one alone is dull, and costs as much as a full one.
 * An `agent` goes where people are, and wakes a world for itself only while agents have some of the day left to be alone in. */
export function pick(worlds: Worlds, now: number, agent: null | { mayWake: boolean } = null): string | null {
  if (agent && tooMany(worlds, now)) return null;
  const fits = (w: Known) => people(w, now) < FILLED && (!agent || (agents(w, now) < AGENTS_A_WORLD && (agent.mayWake || people(w, now) > agents(w, now))));
  const open = [...worlds].filter(([, w]) => people(w, now) > 0 && fits(w)).sort((a, b) => b[1].people - a[1].people)[0];
  if (open) return open[0];
  if ((agent && !agent.mayWake) || awake(worlds, now) >= MOST_WORLDS) return null;
  return [...worlds].find(([, w]) => people(w, now) === 0)?.[0] ?? `open-${worlds.size + 1}`; // an old world wakes before a new one is made
}
/** Whether an agent may go back into `name`. The one it asks for may count it already. */
export function takesAgent(worlds: Worlds, name: string, now: number, mayWake: boolean): boolean {
  const w = worlds.get(name), there = w ? people(w, now) : 0;
  if (there > (w?.agents ?? 0)) return !tooMany(worlds, now);
  return mayWake && !tooMany(worlds, now) && (there > 0 || awake(worlds, now) < MOST_WORLDS);
}
