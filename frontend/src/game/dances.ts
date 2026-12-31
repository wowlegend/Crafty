// dances.ts: what a hero can dance (scripts/art/motion/moves/dances.py), who is dancing in this browser's world now, and since when each tune plays. Everybody
// who does the same dance does it in step, on every screen, since each screen counts them all from when it first saw one.
import { nightsSurvived } from './bloodMoon.ts';

/** `from`: how many nights have to have been held before the fire teaches it. `beats`: in one round of the clip. */
export const DANCES = [
  { id: 'jig', from: 0, beats: 4 }, { id: 'twist', from: 0, beats: 14 }, { id: 'hen', from: 0, beats: 8 },
  { id: 'shuffle', from: 1, beats: 12 }, { id: 'roof', from: 2, beats: 8 }, { id: 'fox', from: 3, beats: 4 },
  { id: 'golem', from: 4, beats: 28 }, { id: 'floor', from: 6, beats: 4 }, { id: 'top', from: 8, beats: 2 },
] as const;
export type DanceId = (typeof DANCES)[number]['id'];
/** What a dancer's body does, by the name of its clip. */
export type Dancing = `dance.${DanceId}`;

const LEARNT = 'crafty.dances';
const kept = (): string[] => { try { return (localStorage.getItem(LEARNT) ?? '').split(','); } catch { return []; } };
/** Those that are this player's: anybody's, and what the nights of this world or of one before it have taught. */
export const dancesKnown = () => { const had = kept(); return DANCES.filter((d) => !d.from || had.includes(d.id)); };
/** What the nights held in this world teach that is new. In a friend's world only a night they were there for counts, and it teaches the next one (`guest`: such a night is over). */
export function learnDances(s: Parameters<typeof nightsSurvived>[0], guest: boolean | null = null): DanceId[] {
  const had = kept(), next = DANCES.find((d) => d.from && !had.includes(d.id)), held = guest === null ? nightsSurvived(s) : guest ? next?.from ?? 0 : 0;
  const now = DANCES.filter((d) => d.from && (had.includes(d.id) || (guest === null ? d.from <= held : d === next && held > 0))).map((d) => d.id), fresh = now.filter((id) => !had.includes(id));
  if (fresh.length) try { localStorage.setItem(LEARNT, now.join(',')); } catch { return []; }
  return fresh;
}
/** The next that this player has still to learn, or null; and learning it out of turn, from somebody who dances it. */
export const nextDance = (): DanceId | null => { const had = kept(); return DANCES.find((d) => d.from && !had.includes(d.id))?.id ?? null; };
export function takeDance(id: DanceId): boolean {
  try { localStorage.setItem(LEARNT, DANCES.filter((d) => d.from && (d.id === id || kept().includes(d.id))).map((d) => d.id).join(',')); return true; } catch { return false; }
}
export const isDancing = (doing: string | undefined): doing is Dancing => !!doing?.startsWith('dance.');
export const danceOf = (doing: Dancing): DanceId => doing.slice(6) as DanceId;

/** Someone not seen for this long is gone, ms: longer than the hitches of a slow machine, which would else begin every tune anew. Who only stops says so (rests). */
const GONE_MS = 1500;
interface Dancer { id: DanceId; x: number; z: number; seen: number }
const floor = new Map<string | number, Dancer>(), since = new Map<DanceId, number>();
/** Who sings on the road, among the dancers: this and an id (settlers.ts). */
export const SINGER = 'singer ';
/** This player among the dancers. */
export const OWN = 'own';

let own: DanceId | null = null;
export const ownDance = (): DanceId | null => own;
export function dance(id: DanceId | null) { own = id; if (!id) floor.delete(OWN); }
/** `who` does not dance. */
export function rests(who: string | number) { if (floor.size) floor.delete(who); }

/** `who` dances `id` here in this frame. Returns how long its tune has played, ms. */
export function dances(who: string | number, id: DanceId, at: { x: number; z: number }, now: number): number {
  let going = false;
  for (const d of floor.values()) if (d.id === id && now - d.seen < GONE_MS) going = true;
  if (!going) since.set(id, now);
  let d = floor.get(who);
  if (!d) floor.set(who, d = { id, x: 0, z: 0, seen: 0 });
  d.id = id; d.x = at.x; d.z = at.z; d.seen = now;
  return now - since.get(id)!;
}

/** How long the tune of `id` has played by now, ms: for one who joins in. */
export const inTune = (id: DanceId, now: number): number => now - (since.get(id) ?? now);

/** Who dances where, as it is answered: the one object of every asker, good till the next asks. */
export interface Danced { who: string | number; id: DanceId; far: number; ms: number }
const found: Danced = { who: '', id: 'jig', far: 0, ms: 0 };
/** The dancer nearest to (x, z), no further than `most` metres off: what they dance, how far they are, and how long their tune has played. `keeps`: what is danced
 *  there already stays the answer until another is nearer by three metres. `first`: who counts before anybody. */
export function dancerBy(x: number, z: number, most: number, now: number, keeps: DanceId | null = null, first?: string): Danced | null {
  if (!floor.size) return null;
  let best: Dancer | null = null, whose: string | number = '', least = Infinity, far = 0;
  for (const [who, d] of floor) {
    if (now - d.seen > GONE_MS) { floor.delete(who); continue; }
    const m = Math.hypot(d.x - x, d.z - z), cost = who === first ? -Infinity : m - (d.id === keeps ? KEEPS_M : 0);
    if (m < most && (cost < least || !best)) { least = cost; far = m; best = d; whose = who; }
  }
  if (!best) return null;
  found.who = whose; found.id = best.id; found.far = far; found.ms = now - since.get(best.id)!;
  return found;
}
const KEEPS_M = 3;

/** How long one round of each lasts, ms: told by its clip as the dances come (motion/heroMoves.ts). */
const rounds = new Map<DanceId, number>();
export const setRound = (id: DanceId, ms: number) => { rounds.set(id, ms); };
export const roundMs = (id: DanceId): number | null => rounds.get(id) ?? null;
export const beatMs = (id: DanceId): number => (rounds.get(id) ?? 4000) / DANCES.find((d) => d.id === id)!.beats;

/** What a creature beside a dancer does with its body: up on every beat, a lean to one side and the other, and once in eight beats all the way round. */
export function hops(ms: number, each: number, out: { up: number; lean: number; turn: number }) {
  const b = ms / Math.max(280, each < 280 ? each * 2 : each), bar = b % 8, k = Math.max(0, bar - 6) / 2;
  out.up = Math.abs(Math.sin(b * Math.PI)); out.lean = Math.sin(b * Math.PI) * (Math.floor(b) % 2 ? -1 : 1) * 0.5 + Math.cos(b * Math.PI) * 0.5;
  out.turn = k * k * (3 - 2 * k) * Math.PI * 2;
  return out;
}
