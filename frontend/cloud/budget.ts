// budget.ts: what the server may cost in a day and in a month, in dollars, and which world a newcomer goes to. Pure: cloud/hall.ts keeps it.
// This is where the bill ends. Past the worlds' share whoever comes plays alone, past the heroes' share saves wait for tomorrow on their
// own device, past the friends' share two friends meet by Vercel's address or not at all. All of that costs nothing.

/** What each thing costs past the paid plan's own share, dollars: a millisecond of one object awake (128 MB), a word that comes in by a
 *  socket (twenty are one request), a row written, a row read, a request to an object, a byte kept, paid a quarter of a year ahead.
 *  (developers.cloudflare.com/durable-objects/platform/pricing, read 2026-12-24) */
export const PRICE = { ms: (0.128 / 1000) * 12.5e-6, words: 0.15e-6 / 20, rows: 1e-6, reads: 1e-9, asks: 0.15e-6, bytes: 3 * 0.2e-9 };
export type Use = Partial<Record<keyof typeof PRICE, number>>;
export const cost = (use: Use) => (Object.keys(PRICE) as (keyof typeof PRICE)[]).reduce((sum, k) => sum + (use[k] ?? 0) * PRICE[k], 0);

/** Who spends it: people in the open worlds, AI agents there and at their own door, kept heroes, friends' private worlds, and the villages that friends
 *  keep on the server. */
export type Purse = 'worlds' | 'agents' | 'heroes' | 'friends' | 'villages';
/** The most each may spend in a day, and all of them in a month. */
export const DAY_USD: Record<Purse, number> = { worlds: 4.5, agents: 1, heroes: 1, friends: 1, villages: 0.5 };
export const MONTH_USD = 50;
/** Of a month, what all others leave to those who play with friends or keep a hero: strangers' play closes nothing of theirs. */
export const KEPT_USD: Partial<Record<Purse, number>> = { friends: 10, heroes: 12 };
/** And of the month, the most that agents take, a day's part of it each day; less of it when people will want the rest (agentsMonth below). */
export const AGENTS_MONTH_USD = 8;
/** The most of a month that villages take: they shut neither a friend's door nor the open worlds much sooner. */
export const VILLAGES_MONTH_USD = 10;
/** The most of a purse's day that goes to one household, and of the agents' to all of one home's: of the worlds', some thirty hours of play for eight. */
export const HOUSE_USD: Record<Purse, number> = { worlds: 0.2, agents: 0.1, heroes: 0.3, friends: 0.1, villages: 0.1 };
/** A server takes this much of a purse at once and spends it from its own memory (cloud/purse.ts). What it does not use counts as used. */
export const SHARE_USD = 0.0002;
/** What a household used is written down once it comes to this: a row for less would cost more than it says. */
export const WORTH_A_ROW = 2e-5;

/** Kept heroes take room in blocks, which are counted, and there are so many for all of them together: fifty gigabytes, ten dollars a month,
 *  beside MONTH_USD. A hero takes two for itself, its passkeys and its codes, and more as its saves grow. */
export const BLOCK = 65_536, A_HERO = 2, BLOCKS = Math.floor(50e9 / BLOCK);

/** A world is full to a newcomer at this many: the last seats are for who comes back to it. */
export const FILLED = 18;
/** Everybody a world has room for (src/open/leader.ts). */
export const SEATS = 24;
/** Friends' own villages: worlds that nobody is sent to, and only who has the name finds. It is as long as two codes, so nobody guesses one.
 *  A household makes so many in a day, all together so many; and so many are awake at once. */
export const OWN = /^own-[CDFHJKMNPQRTVWXY2346789]{12}$/;
export const isOwn = (name: string) => name.startsWith('own-');
export const OWN_A_HOUSE = 3, OWN_A_DAY = 1000, MOST_OWN = 150;
/** The most worlds awake at once: about 700 people. */
export const MOST_WORLDS = 40;
/** How many may come from one address into one world, and into all of them; and from one net, which phones of strangers may share, into all:
 *  a tenth of the seats there are. */
export const A_HOUSE = 8, A_HOUSE_IN_ALL = 16, A_NET_IN_ALL = 64;
/** A world tells the hall that it is awake at least this often. */
export const AWAKE_MS = 60_000;
/** An object is counted for this long after it has nothing more to do. */
export const STILL_MS = 10_000;
/** The most agents in one world (src/open/leader.ts) and in all of them. */
export const AGENTS_A_WORLD = 6, MOST_AGENTS = 60;
/** And of one home (`~` and its mark, cloud/agents.ts): a key costs nothing to make, and six of one owner's would be a pack. */
export const AGENTS_A_HOME = 1, AGENTS_A_HOME_IN_ALL = 2;

/** `people`: every seat that is taken; `agents`: those of them that a program has; `houses`: how many of them each address has. */
export interface Known { people: number; at: number; agents?: number; houses?: Record<string, number>; /** So much was dug and built there that somebody new could do little more of either. */ crowded?: boolean }
export interface Used {
  day: string;
  /** Dollars today, by purse, and what is left of `day` in them. */
  usd: Partial<Record<Purse, number>>;
  /** Dollars this month up to yesterday, by purse. */
  past: Partial<Record<Purse, number>>;
}

export const dayOf = (now: number) => new Date(now).toISOString().slice(0, 10);
const PURSES = Object.keys(DAY_USD) as Purse[];
/** What a purse has spent this month, and what all have. */
const inMonth = (u: Used, p: Purse) => (u.past[p] ?? 0) + (u.usd[p] ?? 0), total = (u: Used) => PURSES.reduce((sum, p) => sum + inMonth(u, p), 0);
/** Whether the month is over for a purse: each leaves the others what is kept for them. */
const monthIsSpent = (u: Used, purse: Purse) => (purse === 'villages' && inMonth(u, purse) >= VILLAGES_MONTH_USD) || total(u) + PURSES.reduce((sum, p) => sum + (p === purse ? 0 : Math.max(0, (KEPT_USD[p] ?? 0) - inMonth(u, p))), 0) >= MONTH_USD;
const DAY_MS = 86_400_000;
/** What agents may have spent of this month by now: what people leave over at the rate they play, so that no agent brings forward the day on which people's worlds
 *  shut; and a day's part of it each day, for people may come later in the month. */
export function agentsMonth(u: Used, now: number) {
  const d = new Date(now), from = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1), days = (Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) - from) / DAY_MS, gone = Math.max(0.25, (now - from) / DAY_MS);
  const theirs = PURSES.reduce((sum, p) => sum + (p === 'worlds' || p === 'agents' ? 0 : Math.max(KEPT_USD[p] ?? 0, inMonth(u, p))), 0);
  return Math.min(AGENTS_MONTH_USD, MONTH_USD - theirs - inMonth(u, 'worlds') / gone * days) * Math.ceil(gone) / days;
}
export function today(kept: Used | undefined, now: number): Used {
  const day = dayOf(now), used = kept?.past ? kept : undefined; // one from before it was counted by purse says nothing: only friends had met by then
  if (used?.day === day) return used;
  return { day, usd: {}, past: used?.day.slice(0, 7) === day.slice(0, 7) ? Object.fromEntries(PURSES.map((p) => [p, inMonth(used, p)])) : {} };
}
/** `used`, and these dollars more out of `purse`. */
export function count(used: Used | undefined, purse: Purse, usd: number, now: number): Used {
  const u = today(used, now);
  return { ...u, usd: { ...u.usd, [purse]: (u.usd[purse] ?? 0) + usd } };
}
export function spent(used: Used | undefined, purse: Purse, now: number) {
  const u = today(used, now);
  return (u.usd[purse] ?? 0) >= DAY_USD[purse] || monthIsSpent(u, purse) || (purse === 'agents' && inMonth(u, purse) >= agentsMonth(u, now));
}
/** When a purse that is empty now is filled again. */
export function fullAgain(used: Used | undefined, now: number, purse: Purse = 'worlds') {
  const u = today(used, now), d = new Date(now);
  return monthIsSpent(u, purse) ? Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) : Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
}

type Worlds = ReadonlyMap<string, Known>;
const people = (w: Known | undefined, now: number) => (!w || now - w.at > AWAKE_MS * 2.5 ? 0 : w.people); // one that has said nothing for two of its turns is asleep
const agents = (w: Known, now: number) => (people(w, now) ? w.agents ?? 0 : 0);
const ofHouse = (w: Known | undefined, house: string, now: number) => (people(w, now) ? w!.houses?.[house] ?? 0 : 0);
/** Whether a household, or its net (cloud/keep.ts houseOf), has all the seats it may have. */
const hasAll = (worlds: Worlds, house: string, now: number) => {
  const net = house.split('.')[0];
  let its = 0, nets = 0;
  for (const w of worlds.values()) if (people(w, now)) for (const [h, n] of Object.entries(w.houses ?? {})) { if (h === house) its += n; if (h.startsWith(net)) nets += n; }
  return house[0] === '~' ? its >= AGENTS_A_HOME_IN_ALL : its >= A_HOUSE_IN_ALL || nets >= A_NET_IN_ALL;
};
const awake = (worlds: Worlds, now: number) => [...worlds.values()].filter((w) => people(w, now) > 0).length;
export const tooMany = (worlds: Worlds, now: number) => [...worlds.values()].reduce((n, w) => n + agents(w, now), 0) >= MOST_AGENTS;

/** Who asks for a world: an `agent`, or somebody at an address, who may name the one they were last in, and those that just had no
 *  place for somebody new from there. */
export interface Asks { agent?: boolean; house?: string; wants?: string; not?: readonly string[] }
/** Whether `wants` seems to have no seat for somebody at `house`: it is asked then, for what it last said may be long over. */
export const seemsFull = (worlds: Worlds, wants: string, house: string, now: number) => {
  const w = worlds.get(wants);
  return !!w && now - w.at > 1000 && (people(w, now) >= SEATS || (!!house && (ofHouse(w, house, now) >= A_HOUSE || hasAll(worlds, house, now))));
};
/** The world for whoever comes, or null when there is no room: the one they were in, for what they built is there, and else the fullest
 * that has room, for one alone is dull, and costs as much as a full one. */
export function pick(worlds: Worlds, now: number, { agent, house = '', wants, not = [] }: Asks = {}): string | null {
  if (agent && tooMany(worlds, now)) return null;
  if (house && hasAll(worlds, house, now)) return null;
  const more = awake(worlds, now) < MOST_WORLDS, roomFor = (w: Known) => ofHouse(w, house, now) < (agent ? AGENTS_A_HOME : A_HOUSE);
  const was = wants === undefined ? undefined : worlds.get(wants);
  if (was && !not.includes(wants!) && people(was, now) < SEATS && roomFor(was) && (more || people(was, now) > 0)) return wants!;
  // Whoever built something in a crowded one asks for it by name, and is there already.
  // Programs never go to bed: a newcomer goes to where most people are, and a world is not full to them for the agents in it.
  const folk = (w: Known) => people(w, now) - agents(w, now);
  // The last three seats are for who comes back, whoever has the others.
  const fits = (w: Known) => people(w, now) < (agent ? FILLED : SEATS - 3) && folk(w) < FILLED && roomFor(w) && (!agent || agents(w, now) < AGENTS_A_WORLD);
  const open = [...worlds].filter(([name, w]) => people(w, now) > 0 && fits(w) && !not.includes(name)).sort((a, b) => folk(b[1]) - folk(a[1]) || b[1].people - a[1].people), quiet = open.find(([, w]) => !w.crowded);
  if (quiet) return quiet[0];
  if (!more) return open[0]?.[0] ?? null; // a crowded one is better than none
  return [...worlds].find(([name, w]) => people(w, now) === 0 && !w.crowded && !not.includes(name))?.[0] ?? `open-${worlds.size + 1}`; // an old world wakes before a new one is made
}
/** Whether an agent of `home` may go back into `name`. The one it asks for may count it already. */
export const takesAgent = (worlds: Worlds, name: string, now: number, home = '') => !tooMany(worlds, now) && !(home && hasAll(new Map([...worlds].filter(([n]) => n !== name)), home, now)) && (people(worlds.get(name), now) > 0 || awake(worlds, now) < MOST_WORLDS);
