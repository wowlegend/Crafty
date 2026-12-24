// strike.ts: a blow lands. Whether it is taken, guarded, turned away or slipped; how long it holds the two who meet; how the struck body
// answers. Everything that shows or sounds a blow listens to `events`: nothing is drawn or played from here.
import { BACK_MS, HOLD_MS, begin, hold, inBody, toBody, type Fighter } from './fighter.ts';
import { readOne } from './track.ts';
import type { Meeting } from './contact.ts';
import type { Answer, Blow, Move, Reaction, Vec3 } from './types.ts';

/** A guard raised no longer ago than this turns the blow away. */
export const PARRY_MS = 240;
/** A guard covers this much to each side, radians. */
const GUARD_ARC = 1.25;
/** How far a body goes for a blow of each force, metres, on top of the move's own push; and for how long it is out of the fight. */
const ANSWER: Record<Reaction, { ms: number; rank: number }> = {
  flinch: { ms: 260, rank: 0 }, stagger: { ms: 720, rank: 1 }, reel: { ms: 1500, rank: 2 }, launch: { ms: 1100, rank: 3 }, knockdown: { ms: 1500, rank: 3 }, crumple: { ms: 2000, rank: 4 },
};

export interface Landed { blow: Blow; answer: Answer; by: Fighter; to: Fighter; hold: number; reaction: Reaction | null }
type Hear = (l: Landed) => void;
const hears = new Set<Hear>();
/** Everything that lands, whoever struck. */
export const onBlow = (f: Hear) => { hears.add(f); return () => { hears.delete(f); }; };
/** Tells the lights and the sounds of something no edge did. */
export const tell = (l: Landed) => { for (const h of hears) h(l); };

/** What the struck one can take, and what a blow costs it: the game's own books, or a film's. */
export interface Rules {
  /** Poise it breaks at. */
  poise(f: Fighter): number;
  /** Takes the blow off its health, and says if that killed it, broke its footing by the game's own books, or did nothing to it at all. */
  hurt(blow: Blow, to: Fighter): 'killed' | 'broke' | 'immune' | null;
}
/** Whatever can bend to a blow: a body of ours, or the give laid on a recorded one. */
interface Bends { strike(dir: Vec3, at: Vec3, force: number, fling?: 'L' | 'R'): void }

/** Which way a blow going `own` (its own body space) sends the one it struck: named for the side it came from. */
function sideOf(own: Vec3) {
  if (Math.abs(own.x) > Math.abs(own.z) * 1.5) return own.x < 0 ? 'L' : 'R';
  return own.z > 0 ? 'B' : 'F';
}
const NAMES: Record<Reaction, readonly string[]> = { flinch: ['flinch'], stagger: ['stagger', 'reel'], reel: ['reel', 'stagger'], launch: ['knock'], knockdown: ['knock'], crumple: ['knock'] };
/** `f` gives way: the move its body has for that, and what comes after it. How far that move takes it is given back. */
export function react(f: Fighter, kind: Reaction, own: Vec3, ms = ANSWER[kind].ms): number {
  const { answers } = f;
  let side = sideOf(own), m: Move | undefined;
  for (const n of NAMES[kind]) {
    if (n === 'knock' && side !== 'B') side = 'F';
    m = answers?.[n + side] ?? answers?.[`${n}F`];
    if (m) break;
  }
  f.move = null;
  const then = NAMES[kind][0] === 'knock' ? answers?.rise : kind === 'reel' ? answers?.daze : undefined;
  f.reaction = { kind, ms: 0, for: Math.max(ms, m ? m.end + (then && kind !== 'reel' ? then.end : 0) : 0), then: m && then };
  if (!m) return 0;
  begin(f, m, null);
  return Math.hypot(readOne(m.step, m.end), m.aside ? readOne(m.aside, m.end) : 0);
}

/** What counts is overdone: a great blow throws a body much further than its push alone, a light one no further. */
const FARTHER = { 1: 1, 2: 1.1, 3: 1.5, 4: 1.9, 5: 2.3 } as const;

const near = (a: number) => Math.abs(a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI)));
const HARD = new Set(['stone', 'metal']);

/** How much body stands behind a blow that is caught on a blade: 1 a person's, 2.2 at most. */
export const behind = (by: Fighter) => Math.max(1, Math.min(2.2, (by.shape[1].b[1] + by.shape[1].r) / 1.8));

/** The arm that swings. */
const armOf = (by: Fighter) => ((by.move?.path[0][1] ?? 0) < 0 ? 'R' : 'L');

/** The edge of `by`'s move met `to`: settles it, holds both and bends the struck body. */
export function strike(by: Fighter, to: Fighter, move: Move, hit: Meeting, rules: Rules, bodies: { by?: Bends; to?: Bends }, turned: Move | null = null): Landed {
  const blow: Blow = { ...move.blow, by: by.id, to: to.id, at: hit.at, dir: hit.dir, move: move.id };
  const face = near(Math.atan2(by.x - to.x, by.z - to.z) - to.yaw);
  let answer: Answer = 'hit', reaction: Reaction | null = null, ms: number = HOLD_MS[blow.force];
  const inGuard = to.guard.up && face < GUARD_ARC && blow.guard !== 'no';
  const own = inBody(to, hit.dir), at = toBody(to, hit.at);
  const slip = to.move?.safe;
  if (slip && to.ms >= slip[0] && to.ms < slip[1]) {
    // It went where they had been.
    const l: Landed = { blow, answer: 'dodged', by, to, hold: 0, reaction: null };
    for (const h of hears) h(l);
    return l;
  }
  if (inGuard && to.guard.since <= PARRY_MS) {
    // Turned away: the one who swung is thrown open.
    answer = 'parried'; ms = 170;
    const arm = armOf(by), back = Math.hypot(by.x - to.x, by.z - to.z) || 1; // which arm, before the move is taken from them
    const far = Math.max(0, 0.95 - react(by, 'reel', { x: 0, y: 0, z: -1 }, 1700));
    by.slide.x += ((by.x - to.x) / back) * far; by.slide.z += ((by.z - to.z) / back) * far;
    bodies.by?.strike(inBody(by, { x: -hit.dir.x, y: 0.5, z: -hit.dir.z }), { x: 0, y: by.shape[1].a[1], z: 0.4 }, 3.4, arm);
    if (turned) begin(to, turned, by); // and the guard stays: another's blow may come in the same moment
  } else if (inGuard && blow.guard !== 'heavy') {
    // Caught: the heels plough back, further the more stands behind it.
    const w = behind(by);
    answer = 'guarded'; ms = 70 * w;
    push(to, by, Math.min(2, Math.max(0.35, (blow.push ?? 0.5) * 0.6) * w ** 3));
    bodies.to?.strike({ x: own.x * 0.35, y: 0, z: own.z * 0.5 - 0.3 }, { x: 0, y: 1.2, z: 0.4 }, blow.force * 0.55 * w);
    // What struck the blade springs off it: a man's arm far, a giant's hardly.
    bodies.by?.strike(inBody(by, { x: -hit.dir.x, y: 0.4, z: -hit.dir.z }), { x: 0, y: by.shape[1].a[1], z: 0.4 }, 2 / w ** 2, armOf(by));
  } else {
    if (inGuard) { answer = 'guardBroke'; to.guard.up = false; ms *= 1.2; }
    to.poise += blow.poise;
    const steel = HARD.has(to.material) && blow.force < 3;
    reaction = steel ? null : 'flinch';
    if (to.poise >= rules.poise(to) || inGuard) { to.poise = 0; reaction = inGuard ? 'stagger' : 'reel'; answer = inGuard ? answer : 'broke'; }
    if (blow.least && (!reaction || ANSWER[blow.least].rank > ANSWER[reaction].rank) && !steel) reaction = blow.least;
    const end = rules.hurt(blow, to);
    if (end === 'killed') { answer = 'killed'; to.dead = true; if (blow.force < 4) ms = Math.min(185, ms * 1.5); }
    const slid = end === 'immune'; // off a crust or a shell: the blade comes back, and what it met stands as it stood
    if (slid) { answer = 'immune'; reaction = null; ms = 80; }
    if (end === 'broke') { answer = 'broke'; if (!reaction || ANSWER[reaction].rank < ANSWER.reel.rank) reaction = 'reel'; }
    // A light blow does not stop a heavy one on its way, held back for or let go, nor any that is already landing. Once it has swung, it is open.
    const m = to.move, swings = m && !to.back && (m.clip === 'charge' || to.ms < (m.live[m.live.length - 1]?.[1] ?? 0) && (m.tell === 'heavy' || to.ms > m.live[0][0] - 60));
    // One already out on its feet is not brought back by a lighter blow: it only bends.
    const out = reaction && to.reaction && ANSWER[to.reaction.kind].rank > ANSWER[reaction].rank;
    let gone = 0;
    if (reaction && !out && !to.dead && !(reaction === 'flinch' && swings)) gone = react(to, reaction, own);
    if (!slid) {
      push(to, by, Math.max(0, ((blow.push ?? 0.4) * FARTHER[blow.force] * behind(by) ** 1.5) / to.mass - gone), hit);
      bodies.to?.strike(own, at, blow.force / Math.sqrt(to.mass));
    }
    if (steel || slid) { by.slide.x -= hit.dir.x * 0.2; by.slide.z -= hit.dir.z * 0.2; }
    if (slid && move === by.move && move.clip !== 'fall' && move.live.length === 1) { by.back = BACK_MS; push(by, to, 0.3); }
  }
  // Only these two stop. One who meets several at once is not stopped by each in full.
  const share = by.met.size > 1 ? 0.55 : 1;
  hold(by, ms * share);
  hold(to, ms, answer === 'guarded' ? 0.15 : 0.02);
  const landed: Landed = { blow, answer, by, to, hold: ms, reaction };
  for (const h of hears) h(landed);
  return landed;
}

/** Drives `to` back from `by`, bent a little the way the edge went. */
function push(to: Fighter, by: Fighter, metres: number, hit?: Meeting) {
  const dx = to.x - by.x, dz = to.z - by.z, d = Math.hypot(dx, dz) || 1;
  let x = dx / d, z = dz / d;
  if (hit) { x += hit.dir.x * 0.35; z += hit.dir.z * 0.35; const n = Math.hypot(x, z) || 1; x /= n; z /= n; }
  to.slide.x += x * metres; to.slide.z += z * metres;
}
