// Waterfalls. Where a mountain drops sixty metres or a hundred straight into a lake, water comes down it: a torrent breaks out where the cliff begins,
// finds its way as rain would, by the steepest ground to the water, parts round the rock, leaps where it falls away and strikes where it is met again. Nothing is
// cut into the land for it and nothing touches it, so a world has the falls its own cliffs make, the same for everybody in it. Pure.
import { Box3, CatmullRomCurve3, MathUtils, Sphere, Vector3 } from 'three';
import { SEA_LEVEL } from './oceanProfile.ts';
import { landOf } from './worldSeed.ts';

type GroundAt = (x: number, z: number) => number;
/** A point of a strand, about a metre after the one before: `wide` metres across; `air` 1 where it falls free; `strikes` 1 where it hits; `along` metres of water so far. */
export interface WayPoint { x: number; y: number; z: number; wide: number; air: number; strikes: number; along: number }
/** `spray`: where it throws up mist, and how much, metres across. The first strand is the greatest, the others leave it on the way. */
export interface Torrent { strands: WayPoint[][]; top: number; spray: { x: number; y: number; z: number; size: number }[] }

/** Those round the eye, by their square of land: what draws them (render/TorrentsView.tsx) finds them and lets them go. */
export const falls = new Map<string, Torrent>();
/** The side of the square of land that may have one, metres. */
export const CELL = 400;
const TRIES = 44, HIGH = 66, DROP = 32, STEP = 3, STEPS = 60, SHEER = 1.3;
/** Water leaves a lip at this pace, metres a second, and falls as things do. */
const LEAP = 3.2, G = 9.8;

const dice = (n: number) => { const v = Math.sin(n * 12.9898) * 43758.5453; return v - Math.floor(v); };
/** A smooth wander between -1 and 1. */
const wander = (t: number, own: number) => { const i = Math.floor(t), f = t - i, s = f * f * (3 - 2 * f); return (dice(i + own) * (1 - s) + dice(i + 1 + own) * s) * 2 - 1; };
const smooth = MathUtils.smoothstep;

interface Way { way: { x: number; z: number; y: number }[]; sheer: number }
/** The way down from (x, z), a point every STEP metres from where the cliff begins, or null where it does not come to the water; and how far of its fall is sheer. */
function descend(at: GroundAt, x: number, z: number): Way | null {
  let y = at(x, z), dx = 0, dz = 0, sheer = 0;
  const way = [{ x, z, y }];
  for (let k = 0; k < STEPS; k++) {
    const gx = at(x + STEP, z) - at(x - STEP, z), gz = at(x, z + STEP) - at(x, z - STEP), g = Math.hypot(gx, gz);
    if (g < 0.2) return null;
    dx = dx * 0.45 - (gx / g) * 0.55; dz = dz * 0.45 - (gz / g) * 0.55;
    const l = Math.hypot(dx, dz) || 1;
    x += (dx / l) * STEP; z += (dz / l) * STEP;
    const next = at(x, z);
    if (next > y + 0.8) return null; // no water runs up
    if (y - next > STEP * SHEER) sheer += y - next;
    else if (!sheer) way.length = 0; // still on the mountain's round top: water breaks out lower
    y = Math.min(y, next);
    way.push({ x, z, y });
    if (y < SEA_LEVEL - 0.6) return way.length > 5 ? { way, sheer } : null;
  }
  return null;
}

/** One strand of water along a line in plan: a point a metre, thrown clear of the rock where it drops away, and laid out over the lake at its foot. */
function pour(at: GroundAt, line: readonly { x: number; z: number }[], size: number, own: number, spray: Torrent['spray']): WayPoint[] {
  const way: WayPoint[] = [];
  let y = at(line[0]!.x, line[0]!.z) + 0.3, down = 0, along = 0, hit = 0;
  line.forEach((p, i) => {
    const rock = Math.max(at(p.x, p.z) + 0.45, SEA_LEVEL + 0.05), was = y;
    if (i) {
      const free = y - (down / LEAP + G / LEAP / LEAP / 2); // where it would be a metre on, were there no rock
      if (free > rock + 0.35) { down += G / LEAP; y = free; } else {
        const fell = (down * down) / G / 2;
        if (fell > 5) { hit = 1; spray.push({ x: p.x, y: rock, z: p.z, size: Math.min(26, (5 + fell * 0.28) * (0.6 + size * 0.07)) }); }
        down = 0; y = Math.max(Math.min(y, rock), rock - 1); // over a low sill it is drawn, not under it
      }
    }
    along += Math.hypot(1, was - y);
    way.push({ x: p.x, y, z: p.z, wide: 0, air: down > 0 ? 1 : 0, strikes: hit, along });
    hit = Math.max(0, hit - 0.28);
  });
  // What strikes is thrown a little up and down from there, not in one line.
  const struck = way.map((w) => w.strikes);
  way.forEach((w, i) => { w.strikes = Math.max(struck[i]!, (struck[i + 1] ?? 0) * 0.6, (struck[i + 2] ?? 0) * 0.25); });
  // Narrow where it leaves the rock, spread where it strikes, and never the same width for long.
  for (const w of way) w.wide = size * (0.5 + 0.8 * Math.sqrt(w.along / along)) * (0.35 + 0.65 * smooth(w.along, 0, 9)) * (1 + w.strikes * 0.15) * (1 + 0.34 * wander(w.along / 8, own));
  way.slice(-9).forEach((w, i) => { w.wide *= 1 + i * 0.16; });
  return way;
}

/** The height of the top that stands over (x, z). */
function peakOver(at: GroundAt, x: number, z: number) {
  let y = at(x, z);
  for (let k = 0; k < 24; k++) {
    const gx = at(x + 4, z) - at(x - 4, z), gz = at(x, z + 4) - at(x, z - 4), g = Math.hypot(gx, gz) || 1, next = at(x + (gx / g) * 4, z + (gz / g) * 4);
    if (next <= y) break;
    x += (gx / g) * 4; z += (gz / g) * 4; y = next;
  }
  return y;
}

/** All the strands of the water that comes down `whole`. */
function strandsOf(at: GroundAt, { way: whole, sheer }: Way, own: number): Torrent | null {
  // No water stands on a peak: it breaks out of the rock a good way under it.
  const spring = SEA_LEVEL + (peakOver(at, whole[0]!.x, whole[0]!.z) - SEA_LEVEL) * (0.78 + 0.1 * dice(own + 6)), rough = whole.slice(Math.min(whole.length - 6, Math.max(0, whole.findIndex((p) => p.y < spring))));
  // The way, bent softly, a point a metre, and at every point which way is aside and how far down the mountain it is.
  const curve = new CatmullRomCurve3(rough.map((p) => new Vector3(p.x, p.y, p.z))), top = rough[0]!.y, flat = rough.length * STEP, n = Math.max(10, Math.round(flat));
  const spine = Array.from({ length: n + 1 }, (_, i) => curve.getPoint(i / n)), a = spine.at(-2)!, b = spine.at(-1)!, out = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  for (let i = 1; i <= 10; i++) spine.push(new Vector3(b.x + ((b.x - a.x) / out) * i, SEA_LEVEL, b.z + ((b.z - a.z) / out) * i));
  const size = 4.5 + Math.min(8, sheer * 0.07), spray: Torrent['spray'] = [];
  const line = (from: number, aside: number, bend: number, wild = 1) => spine.slice(from).map((p, i) => {
    const q = spine[Math.min(spine.length - 1, from + i + 2)]!, o = spine[Math.max(0, from + i - 2)]!, l = Math.hypot(q.x - o.x, q.z - o.z) || 1, far = (top - p.y) / 13;
    const off = wander(far, own + bend) * 2.6 * wild * smooth(i, 0, 14) + aside * smooth(spine[from]!.y - p.y, 0, Math.abs(aside) * 3.4);
    return { x: p.x - ((q.z - o.z) / l) * off, z: p.z + ((q.x - o.x) / l) * off };
  });
  const side = dice(own + 5) < 0.5 ? -1 : 1, strands: WayPoint[][] = [];
  /** A strand, unless its way leads up over a rib of the rock. */
  const run = (from: number, aside: number, bend: number, wide: number, wild?: number) => {
    const struck: Torrent['spray'] = [], way = pour(at, line(Math.round(n * from), aside, bend, wild), wide, own + bend, struck);
    if (way.some((p, i) => i > 7 && p.y > way[i - 8]!.y + 0.5)) return false;
    strands.push(way); spray.push(...struck);
    return true;
  };
  if (!run(0, 0, 0, size) && !run(0, 0, 0, size, 0.3) && !run(0, 0, 0, size, 0)) return null;
  // One to either side, or both to one where a rib of the rock is in the way.
  const beside = (from: number, aside: number, bend: number, wide: number) => { if (!run(from, aside, bend, wide)) run(from, -aside * 1.2, bend, wide); };
  if (sheer > 42) beside(0.12 + 0.2 * dice(own + 1), side * size * (0.95 + 0.4 * dice(own + 2)), 31, size * 0.5);
  if (sheer > 60) beside(0.3 + 0.25 * dice(own + 3), -side * size * (0.8 + 0.4 * dice(own + 4)), 57, size * 0.36);
  return { strands, top, spray };
}

/** The one waterfall of the square of land (cx, cz), if its ground has the cliff for it. */
export function torrentIn(cx: number, cz: number, at: GroundAt, seed: number): Torrent | null {
  let best: (Way & { score: number; own: number }) | null = null;
  for (let i = 0; i < TRIES; i++) {
    const own = cx * 71.3 + cz * 137.9 + i * 17.17 + (landOf(seed) % 9973) * 0.731, x = (cx + dice(own)) * CELL, z = (cz + dice(own + 0.5)) * CELL, y = at(x, z);
    if (y < HIGH) continue;
    const found = descend(at, x, z);
    if (!found || found.sheer < DROP) continue;
    const score = found.sheer - found.way.length * STEP * 0.25;
    if (!best || score > best.score) best = { ...found, score, own };
  }
  return best && strandsOf(at, best, best.own);
}

/** What is drawn of one, ready for the card: by name, its numbers and how many of them a corner has; and the ball round it all. */
export interface Shape { data: [name: string, numbers: Float32Array, size: number][]; index: Uint32Array; ball: [x: number, y: number, z: number, radius: number] }
const shape = (data: readonly (readonly [string, number[], number])[], index: number[], box: Box3): Shape => {
  const { center: { x, y, z }, radius } = box.getBoundingSphere(new Sphere());
  return { data: data.map(([name, numbers, size]) => [name, new Float32Array(numbers), size]), index: new Uint32Array(index), ball: [x, y, z, radius] };
};

const ACROSS = 8;
/** Its sheets of water as one shape: `uv` metres across from a strand's middle and metres along, `flow` how free it falls, how hard it strikes, how far down it is (0 to 1), half its width. */
export function sheetOf({ strands }: Torrent, at: GroundAt): Shape {
  const place: number[] = [], out: number[] = [], uv: number[] = [], flow: number[] = [], index: number[] = [];
  strands.forEach((way, s) => {
    const total = way.at(-1)!.along, first = place.length / 3;
    way.forEach((p, i) => {
      const a = way[Math.max(0, i - 2)]!, b = way[Math.min(way.length - 1, i + 2)]!, l = Math.hypot(b.x - a.x, b.z - a.z) || 1, dx = (b.x - a.x) / l, dz = (b.z - a.z) / l, steep = Math.min(1, Math.max(0, (a.y - b.y) / l / 1.5));
      const up = new Vector3(dx * steep, 1 - steep * 0.8, dz * steep).normalize();
      for (let j = 0; j <= ACROSS; j++) {
        const u = ((j / ACROSS) * 2 - 1) * p.wide / 2, x = p.x - dz * u, z = p.z + dx * u;
        // Its edges lie on the rock they run over, as far as that is near.
        const y = p.air ? p.y : Math.max(SEA_LEVEL + 0.05, MathUtils.clamp(at(x, z) + 0.4, p.y - 0.9, p.y + 0.9));
        place.push(x, y, z); out.push(up.x, up.y, up.z); uv.push(u + s * 37, p.along + s * 11); flow.push(p.air, p.strikes, p.along / total, ((j / ACROSS) * 2 - 1));
        if (i && j) { const v = first + i * (ACROSS + 1) + j, w = v - ACROSS - 1; index.push(w - 1, v - 1, w, w, v - 1, v); }
      }
    });
  });
  return shape([['position', place, 3], ['normal', out, 3], ['uv', uv, 2], ['flow', flow, 4]], index, new Box3().setFromArray(place));
}

/** Its spray as one shape: quads that stand about each place it strikes and rise; `about` a puff's middle and size, `own` its time and how thick it is. */
export function sprayOf({ spray }: Torrent): Shape {
  const place: number[] = [], about: number[] = [], own: number[] = [], index: number[] = [];
  spray.forEach((s, k) => {
    const many = Math.min(9, 3 + Math.round(s.size / 3));
    for (let i = 0; i < many; i++) {
      const r = (n: number) => dice(k * 31.7 + i * 7.3 + n + s.x), a = r(1) * Math.PI * 2, far = Math.sqrt(r(2)) * s.size * 0.42, v = place.length / 3;
      for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) { place.push(x, y, 0); about.push(s.x + Math.cos(a) * far, s.y + s.size * 0.12, s.z + Math.sin(a) * far, s.size * (0.34 + r(3) * 0.3)); own.push(r(4), 0.55 + r(5) * 0.45); }
      index.push(v, v + 1, v + 2, v, v + 2, v + 3);
    }
  });
  const box = new Box3();
  for (const s of spray) box.expandByPoint(new Vector3(s.x, s.y, s.z));
  return shape([['position', place, 3], ['about', about, 4], ['own', own, 2]], index, box.expandByScalar(26));
}
