// captains.ts: the captains who come into whatever bay one sails, one after another, each with a trick of their own, and then all over again a little harder. Pure: who comes next, how she
// fights, and where she is first seen. raid.ts sails them.
import type { Line } from '../../i18n/i18n.ts';
import type { Flat } from '../../types/place.ts';
import { headway, type Hull } from '../sail.ts';
import { clearest, lookOut, roomAhead, yawTo, type Course, type Mark } from './helm.ts';

/** What one does that no other does: nothing yet; rams; leaves the water burning; wears plates everywhere but at the stern; fires twice; and the last of them, who is nobody, all that hurts. */
type Trick = 'plain' | 'ram' | 'tar' | 'plates' | 'twice' | 'all';
export interface Captain {
  name: Line; text: Line; /** What to do about them, on the line at the top. */ tip: Line;
  trick: Trick; /** Blows that sink her. */ whole: number; /** Shots in a volley. */ shots: number; /** Seconds from one to the next. */ rest: number; /** What her timbers are painted; the last of them is a ghost. */ paint?: string;
}
export const CAPTAINS: readonly Captain[] = [
  { name: 'raid.custard', text: 'raid.custard.text', tip: 'raid.tip', trick: 'plain', whole: 5, shots: 3, rest: 5.5, paint: '#ffe08c' },
  { name: 'raid.bash', text: 'raid.bash.text', tip: 'raid.tip.bash', trick: 'ram', whole: 6, shots: 3, rest: 6, paint: '#d8665a' },
  { name: 'raid.sid', text: 'raid.sid.text', tip: 'raid.tip.sid', trick: 'tar', whole: 7, shots: 4, rest: 5, paint: '#6a5a62' },
  { name: 'raid.rivet', text: 'raid.rivet.text', tip: 'raid.tip.rivet', trick: 'plates', whole: 6, shots: 4, rest: 5, paint: '#b6d4ec' },
  { name: 'raid.double', text: 'raid.double.text', tip: 'raid.tip.double', trick: 'twice', whole: 9, shots: 4, rest: 6.5, paint: '#5fd0c6' },
  { name: 'raid.nobody', text: 'raid.nobody.text', tip: 'raid.tip.nobody', trick: 'all', whole: 11, shots: 5, rest: 5.5 },
];
/** How often one comes back harder before she stops getting harder. */
const HARDEST = 5;

/** The `n`th of them, and which time round it is, 0 for the first. */
export const foeOf = (n: number): { who: Captain; round: number } => ({ who: CAPTAINS[n % CAPTAINS.length], round: Math.min(HARDEST, Math.floor(n / CAPTAINS.length)) });
/** Blows that sink her this time; the share of a player's whole health that one shot of hers takes, and her bow; and what she leaves. */
export const wholeOf = (n: number) => { const { who, round } = foeOf(n); return who.whole + 2 * round; };
export const hurtOf = (n: number) => 0.05 + 0.008 * (n % CAPTAINS.length) + 0.02 * foeOf(n).round;
export const purseOf = (n: number) => ({ coins: 80 + 40 * (n % CAPTAINS.length) + 120 * foeOf(n).round, xp: 160 + 60 * n });
/** The suits of sails past the five that the islands hide (sailClothPicture.ts DYES): each captain's own. */
export const FIRST_SUIT = 6;
/** Which of them a ship may wear whose crew has sunk `n`. */
export const suitsWon = (n: number): number[] => CAPTAINS.slice(0, n).map((_, i) => FIRST_SUIT + i);

/** What is kept of them: how many were sunk, and which of their sails is up, 0 for none of theirs. */
export interface Raids { n: number; suit: number }
export function readRaids(v: unknown): Raids {
  const { n, suit } = (v ?? {}) as Partial<Record<keyof Raids, unknown>>, many = Number.isInteger(n) ? Math.max(0, Math.min(9999, n as number)) : 0;
  return { n: many, suit: suitsWon(many).includes(suit as number) ? suit as number : 0 };
}
/** The suit her sails are now, of all there are. */
export const suitUp = (missions: Readonly<Record<string, unknown>> | undefined): number =>
  readRaids(missions?.captains).suit || ((missions?.maps as { sail?: number } | undefined)?.sail ?? 0);

const FAR_M = [170, 145, 120, 95], ROUND = 24, DEEP_M = 5, FLOATS_M = 3.4;
/** Where she is first seen by a ship at `h`: a long way off over open water, deep all the way between, and before her bow rather than behind her; or null where there is no such water. */
export function horizon(h: Readonly<Flat & { yaw: number }>, deep: (x: number, z: number) => number): { x: number; z: number; yaw: number } | null {
  let best: { x: number; z: number; yaw: number } | null = null, most = -Infinity;
  for (let i = 0; i < ROUND; i++) {
    const a = (i / ROUND) * Math.PI * 2, dx = Math.sin(a), dz = Math.cos(a), ahead = -(Math.sin(h.yaw) * dx + Math.cos(h.yaw) * dz);
    let far = 0;
    for (let d = 8; d <= FAR_M[0] + 8 && deep(h.x + dx * d, h.z + dz * d) >= FLOATS_M; d += 8) far = d;
    const d = FAR_M.find((m) => m <= far - 8);
    if (!d) continue;
    const x = h.x + dx * d, z = h.z + dz * d;
    if ([[0, 0], [12, 0], [-12, 0], [0, 12], [0, -12]].some(([u, v]) => deep(x + u, z + v) < DEEP_M)) continue;
    const score = d * 0.4 + ahead * 40;
    if (score > most) { most = score; best = { x, z, yaw: yawTo(-dx, -dz) }; }
  }
  return best;
}

/** From further off than this she makes all the sail she can. */
const HUNTS_M = 62, HUNT_MPS = 19;
/** With a rock this near before her bow she goes astern, or she would lie there. */
const NOSE_M = 12, ASTERN_MPS = -5;
/** Her course for the rest: the helm's own, and no dawdling on the way. */
export function hunt(h: Readonly<Hull>, prey: Mark, deep: (x: number, z: number) => number): Course {
  const c = lookOut(h, prey, prey, deep);
  if (c.ahead < NOSE_M) return { ...c, pace: ASTERN_MPS };
  return c.ahead >= 42 && Math.hypot(prey.x - h.x, prey.z - h.z) > HUNTS_M ? { ...c, pace: HUNT_MPS } : c;
}

/** One that rams goes round for so long, then comes, seconds. */
const ROUNDS_S = 7, COMES_S = 5.5, RUSH_MPS = 23;
/** How far into a charge she is at `t` seconds of the fight, 0 to 1, or -1 when she is going round. */
export const charging = (t: number) => { const u = t % (ROUNDS_S + COMES_S) - ROUNDS_S; return u < 0 ? -1 : u / COMES_S; };
/** Her course in one: at where the mark will be, round what stands between. */
export function rush(h: Readonly<Hull>, prey: Mark, deep: (x: number, z: number) => number): Course {
  const d = Math.hypot(prey.x - h.x, prey.z - h.z), s = Math.min(3, d / Math.max(12, headway(h))) * 0.7;
  const yaw = clearest(h, yawTo(prey.x + prey.vx * s - h.x, prey.z + prey.vz * s - h.z), deep), ahead = roomAhead(h, h.yaw, deep);
  return { yaw, pace: ahead < NOSE_M ? ASTERN_MPS : ahead < 25 && ahead < d - 10 ? 8 : RUSH_MPS, ahead: Math.max(26, ahead) };
}
/** Whether a place is at her stern, where no plate is. */
export const atStern = (h: Readonly<Flat & { yaw: number }>, p: Flat) => (p.x - h.x) * Math.sin(h.yaw) + (p.z - h.z) * Math.cos(h.yaw) > 3.4;
