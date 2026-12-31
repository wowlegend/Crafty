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
/** What the nights held in this world teach that is new. */
export function learnDances(s: Parameters<typeof nightsSurvived>[0]): DanceId[] {
  const held = nightsSurvived(s), had = kept(), now = DANCES.filter((d) => d.from && (had.includes(d.id) || d.from <= held)).map((d) => d.id), fresh = now.filter((id) => !had.includes(id));
  if (fresh.length) try { localStorage.setItem(LEARNT, now.join(',')); } catch { return []; }
  return fresh;
}
export const isDancing = (doing: string | undefined): doing is Dancing => !!doing?.startsWith('dance.');
export const danceOf = (doing: Dancing): DanceId => doing.slice(6) as DanceId;

/** Someone not seen for this long has stopped, ms. */
const GONE_MS = 350;
interface Dancer { id: DanceId; x: number; y: number; z: number; seen: number }
const floor = new Map<string | number, Dancer>(), since = new Map<DanceId, number>();

let own: DanceId | null = null;
export const ownDance = (): DanceId | null => own;
export function dance(id: DanceId | null) { own = id; if (!id) floor.delete('own'); }

/** `who` dances `id` here in this frame. Returns how long its tune has played, ms. */
export function dances(who: string | number, id: DanceId, at: { x: number; y: number; z: number }, now: number): number {
  let going = false;
  for (const d of floor.values()) if (d.id === id && now - d.seen < GONE_MS) going = true;
  if (!going) since.set(id, now);
  const was = floor.get(who);
  if (was) Object.assign(was, { id, x: at.x, y: at.y, z: at.z, seen: now }); else floor.set(who, { id, x: at.x, y: at.y, z: at.z, seen: now });
  return now - since.get(id)!;
}

/** The dancer nearest to (x, z), no further than `most` metres off: what they dance, how far they are, and how long their tune has played. */
export function dancerBy(x: number, z: number, most: number, now: number): { id: DanceId; far: number; ms: number } | null {
  let best: Dancer | null = null, far = most;
  for (const [who, d] of floor) {
    if (now - d.seen > GONE_MS) { floor.delete(who); continue; }
    const m = Math.hypot(d.x - x, d.z - z);
    if (m < far) { far = m; best = d; }
  }
  return best && { id: best.id, far, ms: now - since.get(best.id)! };
}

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
