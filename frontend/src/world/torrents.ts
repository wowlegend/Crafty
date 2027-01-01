// Waterfalls. Where a mountain drops sixty metres or a hundred straight into a lake, water comes down it: a torrent breaks out where the cliff begins,
// finds its way as rain would, by the steepest ground to the water, parts round the rock, leaps where it falls away and strikes where it is met again. Nothing is
// cut into the land for it and nothing touches it, so a world has the falls its own cliffs make, the same for everybody in it. Pure.
import { Box3, CatmullRomCurve3, IcosahedronGeometry, MathUtils, Sphere, Vector3 } from 'three';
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

/** `line` without its corners, a point a metre: water turns in a curve, and a sheet of it that turned on a point was a folded paper ribbon. */
function eased(line: readonly { x: number; z: number }[]) {
  let way = line.map(({ x, z }) => ({ x, z }));
  for (let k = 0; k < 10; k++) way = way.map((p, i) => { const a = way[i - 1], b = way[i + 1]; return a && b ? { x: (a.x + 2 * p.x + b.x) / 4, z: (a.z + 2 * p.z + b.z) / 4 } : p; });
  const out = [way[0]!];
  let left = 1;
  for (let i = 1; i < way.length; i++) {
    const a = way[i - 1]!, b = way[i]!, l = Math.hypot(b.x - a.x, b.z - a.z);
    for (; left <= l; left += 1) out.push({ x: a.x + ((b.x - a.x) * left) / l, z: a.z + ((b.z - a.z) * left) / l });
    left -= l;
  }
  return out;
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
    const struck: Torrent['spray'] = [], way = pour(at, eased(line(Math.round(n * from), aside, bend, wild)), wide, own + bend, struck);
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

const ACROSS = 10;
/** How much of a brook water is that has come down `drop` metres in one along the ground: 1 where the ground is nearly level, 0 where it is steep. */
export const brook = (drop: number) => 1 - smooth(drop, 0.45, 1.15);
/** How sharply a way turns at its point `i`, as the radius of the turn, metres. */
const turnsBy = (way: readonly WayPoint[], i: number) => {
  const a = way[Math.max(0, i - 4)]!, p = way[i]!, b = way[Math.min(way.length - 1, i + 4)]!, ab = Math.hypot(b.x - a.x, b.z - a.z), area = Math.abs((p.x - a.x) * (b.z - a.z) - (p.z - a.z) * (b.x - a.x)) / 2;
  return area < 1e-3 ? 99 : (Math.hypot(p.x - a.x, p.z - a.z) * Math.hypot(b.x - p.x, b.z - p.z) * ab) / (4 * area);
};
/** A strand as it is drawn: which way it goes, how fast it drops there, how much of a brook it is and how wide, at points no more than a pace apart in the air. */
interface Row { x: number; y: number; z: number; dx: number; dz: number; drop: number; air: number; strikes: number; along: number; calm: number; wide: number }
/** The rows of a strand. A point a metre in plan was four metres of a fall, and where the water went over a ledge it broke like a sheet of card: between two of them it runs in a curve. */
function rowsOf(way: readonly WayPoint[]): Row[] {
  const rows = way.map((p, i): Row => {
    const a = way[Math.max(0, i - 3)]!, b = way[Math.min(way.length - 1, i + 3)]!, l = Math.hypot(b.x - a.x, b.z - a.z) || 1, drop = (a.y - b.y) / l;
    // Over ground that is nearly level it runs clear between its stones, narrower, until it comes to the lake; and it is never so wide that it would fold where it turns.
    const calm = p.air ? 0 : brook(drop) * (1 - p.strikes) * smooth(p.y, SEA_LEVEL + 0.5, SEA_LEVEL + 2);
    return { ...p, dx: (b.x - a.x) / l, dz: (b.z - a.z) / l, drop, calm, wide: Math.min(p.wide * (1 - calm * Math.min(0.62, Math.max(0, 1 - 3.4 / p.wide))), turnsBy(way, i) * 1.5) };
  });
  const out = [rows[0]!];
  for (let i = 1; i < rows.length; i++) {
    const o = rows[Math.max(0, i - 2)]!, a = rows[i - 1]!, b = rows[i]!, c = rows[Math.min(rows.length - 1, i + 1)]!, n = Math.min(6, Math.ceil(Math.hypot(1, b.y - a.y) / 1.1)), foot = Math.min(a.y, b.y);
    for (let k = 1; k < n; k++) {
      const t = k / n, on = (key: keyof Row) => MathUtils.lerp(a[key], b[key], t), bent = (key: 'x' | 'y' | 'z') => ((2 * a[key]) + (b[key] - o[key]) * t + (2 * o[key] - 5 * a[key] + 4 * b[key] - c[key]) * t * t + (3 * a[key] - o[key] - 3 * b[key] + c[key]) * t ** 3) / 2;
      out.push({ x: bent('x'), y: Math.max(foot, bent('y')), z: bent('z'), dx: on('dx'), dz: on('dz'), drop: on('drop'), air: on('air'), strikes: on('strikes'), along: on('along'), calm: on('calm'), wide: on('wide') });
    }
    out.push(b);
  }
  return out;
}

/** Its sheets of water as one shape: `uv` metres across from a strand's middle and metres along (over 500 across: the sheet that falls behind the first), `flow` how free it falls (under 0, how much of a brook it is),
 *  how hard it strikes, how far down it is (0 to 1), and -1 to 1 across it. */
export function sheetOf({ strands }: Torrent, at: GroundAt): Shape {
  const place: number[] = [], out: number[] = [], uv: number[] = [], flow: number[] = [], index: number[] = [];
  strands.forEach((way, s) => {
    const total = way.at(-1)!.along, rows = rowsOf(way);
    for (const behind of [1, 0]) {
      const first = place.length / 3;
      rows.forEach(({ dx, dz, ...p }, i) => {
        const steep = Math.min(1, Math.max(0, p.drop / 1.5)), wide = p.wide * (behind ? 0.8 : 1), up = new Vector3(dx * steep, 1 - steep * 0.8, dz * steep).normalize(), falls = MathUtils.lerp(steep * steep, 1, p.air);
        for (let j = 0; j <= ACROSS; j++) {
          const q = (j / ACROSS) * 2 - 1, u = (q * wide) / 2, x = p.x - dz * u, z = p.z + dx * u;
          // Its edges lie on the rock they run over, as far as that is near; where it is calm they come down to the grass: a hand's breadth over it they were the rim of a pane.
          const y = p.air > 0.99 ? p.y : MathUtils.lerp(Math.max(SEA_LEVEL + 0.05, MathUtils.clamp(at(x, z) + 0.26 - p.calm * (0.12 + 0.26 * q ** 4), p.y - 0.8, p.y + 1.2)), p.y, p.air);
          // Falling it is round, thick in its middle, and there is more of it behind.
          const thick = falls * ((1 - q * q) * wide * 0.16 - behind * (0.5 + wide * 0.05)), n = new Vector3(up.x - dz * q * falls * 0.9, up.y, up.z + dx * q * falls * 0.9).normalize();
          place.push(x + up.x * thick, y + up.y * thick * 0.3, z + up.z * thick); out.push(n.x, n.y, n.z); uv.push(u + s * 37 + behind * 600, p.along + s * 11 + behind * 5.3); flow.push(p.air > 0.5 ? p.air : -p.calm, p.strikes, p.along / total, q);
          if (i && j && !(behind && falls < 0.3)) { const v = first + i * (ACROSS + 1) + j, w = v - ACROSS - 1; index.push(w - 1, v - 1, w, w, v - 1, v); }
        }
      });
    }
  });
  return shape([['position', place, 3], ['normal', out, 3], ['uv', uv, 2], ['flow', flow, 4]], index, new Box3().setFromArray(place));
}

/** A round stone of forty-two corners. */
const cobble = (() => {
  const g = new IcosahedronGeometry(1, 1).getAttribute('position'), known = new Map<string, number>(), corners: Vector3[] = [];
  const faces = Array.from({ length: g.count }, (_, i) => {
    const v = new Vector3().fromBufferAttribute(g, i), key = v.toArray().map((n) => n.toFixed(3)).join();
    return known.get(key) ?? (known.set(key, corners.length), corners.push(v) - 1);
  });
  return { corners, faces };
})();
/** The stones it has brought down with it, as one shape: along both banks where it runs over the ground, some in the middle, and the greater ones where it strikes. Dark where they are wet, and moss on some.
 *  None is higher than a knee: one walks among them. */
export function stonesOf({ strands }: Torrent, at: GroundAt): Shape {
  const place: number[] = [], out: number[] = [], colour: number[] = [], index: number[] = [];
  const lay = (x: number, z: number, size: number, own: number, wet: number) => {
    const ground = at(x, z), r = (n: number) => dice(own * 13.7 + n);
    if (ground < SEA_LEVEL - 0.7) return;
    // Broken once and rolled since: a ball with some flat faces.
    const cuts = [0, 1, 2, 3].map((k) => ({ way: new Vector3(r(k) - 0.5, r(k + 10) * 0.9 - 0.25, r(k + 20) - 0.5).normalize(), deep: 0.55 + r(k + 30) * 0.3 }));
    const turned = r(5) * Math.PI * 2, c = Math.cos(turned), s = Math.sin(turned), long = 0.85 + r(6) * 0.5, high = 0.42 + r(7) * 0.2, first = place.length / 3;
    const corners = cobble.corners.map((v) => {
      const p = v.clone();
      for (const { way, deep } of cuts) { const over = p.dot(way) - deep; if (over > 0) p.addScaledVector(way, -over * 0.85); }
      return p.set((p.x * long * c - p.z * s) * size, p.y * high * size, (p.x * long * s + p.z * c) * size);
    });
    const faces = corners.map(() => new Vector3()), a = new Vector3(), b = new Vector3();
    for (let i = 0; i < cobble.faces.length; i += 3) {
      const [k, l, m] = [cobble.faces[i]!, cobble.faces[i + 1]!, cobble.faces[i + 2]!], n = a.subVectors(corners[l]!, corners[k]!).cross(b.subVectors(corners[m]!, corners[k]!));
      faces[k]!.add(n); faces[l]!.add(n); faces[m]!.add(n); index.push(first + k, first + l, first + m);
    }
    const tone = 0.62 + r(8) * 0.5, warm = r(9) * 0.16, mossy = r(11) < 0.5 ? r(12) : 0;
    corners.forEach((p, i) => {
      const n = faces[i]!.normalize(), dry = smooth(p.y / size, 0.05 + wet * 0.35, 0.3 + wet * 0.4), dark = tone * (0.42 + 0.58 * dry), moss = mossy * smooth(n.y, 0.35, 0.8);
      place.push(x + p.x, ground + size * high * 0.45 + p.y, z + p.z); out.push(n.x, n.y, n.z);
      colour.push(...[dark * (1 + warm), dark, dark * (1 - warm)].map((v, k) => MathUtils.lerp(v, [0.3, 0.42, 0.09][k]!, moss)));
    });
  };
  strands.forEach((way, s) => rowsOf(way).forEach((p, i) => {
    if (i % 2) return;
    const own = i * 7.31 + s * 91.7 + way[0]!.x, struck = p.strikes > 0.7;
    if ((p.air > 0.01 && !struck) || (p.drop > 0.95 && !struck)) return;
    for (const side of [-1, 1]) for (let k = 0; k < (struck ? 3 : 2); k++) {
      if (dice(own + side + k * 3.3) > (struck ? 0.8 : 0.5)) continue;
      const u = side * (p.wide / 2) * (0.8 + 0.36 * dice(own + side * 2 + k)), on = dice(own + side * 5 + k * 1.9) - 0.5, big = dice(own + side * 3 + k * 7.7) ** 2.2;
      lay(p.x - p.dz * u + p.dx * on, p.z + p.dx * u + p.dz * on, 0.24 + 0.52 * big, own + side * 9 + k, 0.35);
    }
    if (dice(own + 41) < 0.6) { const u = (dice(own + 42) - 0.5) * p.wide * 0.75; lay(p.x - p.dz * u, p.z + p.dx * u, 0.3 + 0.35 * dice(own + 43) ** 2, own + 44, 0.7); }
  }));
  return shape([['position', place, 3], ['normal', out, 3], ['color', colour, 3]], index, place.length ? new Box3().setFromArray(place) : new Box3(new Vector3(), new Vector3()));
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
