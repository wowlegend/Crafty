// wanderer.ts: the way of the Wanderer round the valley, and how it walks. A giant of stones with gold in its joints and a garden on its back, taller than any wood, that has gone
// round the Hearth since the mountain broke; it is out of sight behind a hill, or wades through the bay, or stands over the trees at the end of a lane. Where it is and where each of
// its feet stands follows from the world's clock alone, so friends see it in one place. It is solid to nobody. Pure.
import * as THREE from 'three';
import { BONES, type Bone } from '../render/wanderer/sculpt.ts';
import { SEA_LEVEL } from './oceanProfile.ts';
import { SIZE } from './wandererSize.ts';

export { SIZE };

type GroundAt = (x: number, z: number) => number;
/** Units of the clock that it walks in one round, how often it lies down on the way and for how long, and so how long a round is: a little over two days, so that each day finds it
 *  elsewhere. A new world begins with it in sight, and on its first two evenings it lies down with the sun. */
export const WALKS = 1800, RESTS = 2, REST = 400, ROUND = WALKS + RESTS * REST;
/** Of that rest: how long it takes to come to a stand, to go down, and to get up again. */
const STOPS = 24, DOWN = 34, UP = 34;
/** Where on its round a new world finds it: a bearing from the Hearth, 0 in the north and a quarter turn in the east. */
const BEGINS = -0.62;
/** How near to the Hearth it comes and how far off it goes, metres; in the north it keeps nearer, where whoever comes into the world looks first. */
const LANE = 12, USUAL = { near: 200, lanes: 13 }, ROUNDABOUT = { near: 128, lanes: 25 }, KEEPS = (a: number) => 272 - 40 * Math.max(0, Math.cos(a + 0.6));
/** No deeper than this under the land's usual height does it care to wade. */
const DEEP = 9;

export interface Walk { /** Once round, metres. */ long: number; /** x, z, the way it goes and the land's height there, smoothed, for each metre. */ path: Float32Array; /** Where it lies down: metres from where its round begins, and how high the land is there. */ rests: readonly { at: number; y: number }[]; groundAt: GroundAt; /** What players built and dug in it: nothing of theirs is stepped on or lain on. */ made?: Made }
/** How much of the land within `reach` metres of a place players changed, in cells they dug; one they built counts for ten. */
type Made = (x: number, z: number, reach: number) => number;

/** Lays its way: round the Hearth, by the gentlest ground there is. `taken`: whether something of the world's own stands at a place, which it does not lie down on.
 *  What is `barred` it goes round, nearer to the village or farther off than else. */
export function layWalk(groundAt: GroundAt, taken: (x: number, z: number) => boolean = () => false, barred?: (x: number, z: number) => boolean): Walk {
  const { near: NEAR, lanes: LANES } = barred ? ROUNDABOUT : USUAL, FAR = USUAL.near + (USUAL.lanes - 1) * LANE;
  const N = 96, lie = Array.from({ length: N }, (_, i) => Array.from({ length: LANES }, (_, j) => {
    const a = BEGINS + (i / N) * Math.PI * 2, r = NEAR + j * LANE, at = (da: number, dr: number) => groundAt(Math.sin(a + da) * (r + dr), -Math.cos(a + da) * (r + dr)), all = [at(0, 0), at(0.045, 0), at(-0.045, 0), at(0, 25), at(0, -25), at(0, 12), at(0, -12)];
    return { mean: all.reduce((p, q) => p + q, 0) / 7, cost: Math.max(0, Math.max(...all) - Math.min(...all) - 7) * 0.3 + Math.max(0, DEEP - Math.min(...all)) * 4 + Math.abs(r - KEEPS(a)) * 0.03 + (barred?.(Math.sin(a) * r, -Math.cos(a) * r) ? 400 : 0) + Math.max(0, USUAL.near - r, r - FAR) * 0.1 };
  }));
  // The cheapest way round that ends in the lane it began in.
  let best = { cost: Infinity, lanes: [] as number[] };
  for (let first = 0; first < LANES; first += 2) {
    let cost = Array.from({ length: LANES }, (_, j) => (j === first ? lie[0]![j]!.cost : Infinity));
    const from: number[][] = [];
    for (let i = 1; i <= N; i++) {
      const row = lie[i % N]!, was = lie[i - 1]!, back = new Array<number>(LANES).fill(0);
      cost = row.map((q, j) => {
        let least = Infinity;
        for (let k = Math.max(0, j - 2); k <= Math.min(LANES - 1, j + 2); k++) { const c = cost[k]! + (q.mean - was[k]!.mean) ** 2 * 0.05 + (j - k) ** 2 * 0.35; if (c < least) { least = c; back[j] = k; } }
        return least + (i < N ? q.cost : 0);
      });
      from.push(back);
    }
    if (cost[first]! >= best.cost) continue;
    const lanes = [first];
    for (let i = N - 1; i >= 0; i--) lanes.unshift(from[i]![lanes[0]!]!);
    best = { cost: cost[first]!, lanes };
  }
  const r = Array.from({ length: N }, (_, i) => { let sum = 0, w = 0; for (let k = -5; k <= 5; k++) { const g = Math.exp(-((k / 2.6) ** 2)); sum += g * (NEAR + best.lanes[(i + k + N) % N]! * LANE); w += g; } return sum / w; });
  const FINE = 24, place = (f: number) => { const i = Math.floor(f), k = f - i, of = (n: number) => r[((n % N) + N) % N]!, [a, b, c, d] = [of(i - 1), of(i), of(i + 1), of(i + 2)] as const, q = 0.5 * (2 * b + (c - a) * k + (2 * a - 5 * b + 4 * c - d) * k * k + (3 * b - a - 3 * c + d) * k ** 3), t = BEGINS + (f / N) * Math.PI * 2; return [Math.sin(t) * q, -Math.cos(t) * q] as const; };
  const xs: number[] = [], zs: number[] = [], run = [0];
  for (let i = 0; i <= N * FINE; i++) { const [x, z] = place(i / FINE); if (i) run.push(run[i - 1]! + Math.hypot(x - xs[i - 1]!, z - zs[i - 1]!)); xs.push(x); zs.push(z); }
  const long = Math.floor(run[N * FINE]!), path = new Float32Array(long * 4), high: number[] = [];
  for (let m = 0, i = 0; m < long; m++) { const s = (m / long) * run[N * FINE]!; while (run[i + 1]! < s) i++; const k = (s - run[i]!) / (run[i + 1]! - run[i]!), x = xs[i]! + (xs[i + 1]! - xs[i]!) * k, z = zs[i]! + (zs[i + 1]! - zs[i]!) * k; path[m * 4] = x; path[m * 4 + 1] = z; }
  for (let m = 0; m < long; m++) {
    const a = ((m + 6) % long) * 4, b = ((m - 6 + long) % long) * 4, way = path[m * 4 + 2] = Math.atan2(path[a]! - path[b]!, path[a + 1]! - path[b + 1]!), x = path[m * 4]!, z = path[m * 4 + 1]!, sides = [-24, 0, 24].map((d) => groundAt(x + Math.cos(way) * d, z - Math.sin(way) * d));
    high.push((sides[0]! + sides[1]! + sides[2]!) / 6 + Math.max(...sides) / 2); // over the higher of its two sides, or it would walk with that arm folded
  }
  for (let m = 0; m < long; m++) { let sum = 0; for (let k = -24; k <= 24; k += 3) sum += high[(m + k + long) % long]!; path[m * 4 + 3] = sum / 17; }
  return { long, path, groundAt, rests: BEDS.map(([from, to]) => bedOf(path, long, groundAt, taken, from, to)) };
}
/** For what shares of its round a bed is looked for. */
const BEDS = [[0.12, 0.46], [0.56, 0.92]] as const;
/** The most level dry land on its way between two shares of it that nothing stands on. */
function bedOf(path: Float32Array, long: number, groundAt: GroundAt, taken: (x: number, z: number) => boolean, from: number, to: number) {
  let best = { at: 0, y: 0, cost: Infinity };
  for (let m = Math.round(from * long); m < to * long; m += 9) {
    const [x, z, way] = [path[m * 4]!, path[m * 4 + 1]!, path[m * 4 + 2]!], high: number[] = [], under: number[] = [];
    for (const f of [-34, -17, 0, 17, 34, 48]) for (const l of [-26, -13, 0, 13, 26]) {
      const y = groundAt(x + Math.sin(way) * f + Math.cos(way) * l, z + Math.cos(way) * f - Math.sin(way) * l);
      high.push(y); if (Math.abs(l) < 20 && Math.abs(f) < 20) under.push(y);
    }
    const low = Math.min(...high);
    let cost = Math.max(...high) - low + Math.max(0, SEA_LEVEL + 1 - low) * 6;
    for (let f = -42; f <= 54 && cost < best.cost; f += 6) for (let l = -30; l <= 30; l += 6) if (taken(x + Math.sin(way) * f + Math.cos(way) * l, z + Math.cos(way) * f - Math.sin(way) * l)) cost += 5;
    if (cost < best.cost) best = { at: m, y: under.reduce((p, q) => p + q, 0) / under.length, cost };
  }
  return { at: best.at, y: best.y };
}

/** What it is about at a moment. `gone`: metres it has walked since the world began. `lies`: 0 on its feet to 1 lying down, on the land at `bed`. `wakes`: units of the clock since it began to get up, or under 0. */
export interface Doing { gone: number; lies: number; bed: number; wakes: number }
/** Metres made while a pace rises from 0 to 1 as smoothstep does, over one. */
const gathers = (u: number) => (u <= 0 ? 0 : u >= 1 ? u - 0.5 : u * u * u - 0.5 * u * u * u * u);
/** What it settled on, for as long as it goes there: whether it lies down at a rest, and how far aside of its usual print a foot is set. */
const settled = new WeakMap<Walk, { beds: Map<number, boolean>; prints: Map<number, readonly [number, number]> }>();
const settledOf = (walk: Walk) => { let s = settled.get(walk); if (!s) settled.set(walk, s = { beds: new Map(), prints: new Map() }); return s; };
function keep<K, V>(m: Map<K, V>, key: K, v: V) { if (m.size > 48) m.delete(m.keys().next().value!); m.set(key, v); return v; }
/** How far from its middle it covers the land as it lies, metres, and how much players may have changed of that. Where they did more it only stands still, over what they made. */
const COVERS = 36 * SIZE, MINDS = 40;
function hasBed(walk: Walk, rest: number, at: number) {
  if (!walk.made) return true;
  const { beds } = settledOf(walk);
  return beds.get(rest) ?? keep(beds, rest, walk.made(on(walk, at, 0), on(walk, at, 1), COVERS) < MINDS);
}
export function doingAt(clock: number, walk: Walk, out: Doing): Doing {
  const n = Math.floor(clock / ROUND), t = clock - n * ROUND, pace = walk.long / WALKS;
  let walked = t; out.lies = 0; out.bed = 0; out.wakes = -1;
  walk.rests.forEach(({ at, y }, i) => {
    const from = at / pace + i * REST;
    walked -= STOPS * (gathers((t - from) / STOPS + 0.5) - gathers((t - from - REST) / STOPS + 0.5));
    const down = t - from - STOPS / 2, up = t - (from + REST - STOPS / 2 - UP);
    if (down <= -STOPS || up >= UP || !hasBed(walk, n * RESTS + i, at)) return;
    if (down > 0) { out.lies = smooth(down / DOWN) * (1 - smooth(up / UP)); out.bed = y; }
    if (up >= 0 && up < UP * 2) out.wakes = up;
  });
  out.gone = n * walk.long + walked * pace;
  return out;
}

/** Metres from one print of a foot to the next, and for what share of that the foot is in the air. */
export const STRIDE = 30 * SIZE, SWINGS = 0.3;
/** What it stands on: when in its stride each comes forward, how far before its middle and how far to its side it is set down, how high its joint with the limb is over the sole, and
 *  how high it is lifted, all in its own measure. The first two hang from the chest, the others from the pelvis. */
export const LIMBS = [
  { bones: ['upperL', 'foreL', 'fistL'], when: 0.25, ahead: 12, side: 18.5, sole: 8.2, lifts: 8 }, { bones: ['upperR', 'foreR', 'fistR'], when: 0.75, ahead: 12, side: -18.5, sole: 8.2, lifts: 8 },
  { bones: ['thighL', 'shinL', 'footL'], when: 0, ahead: -14, side: 9, sole: 5.3, lifts: 6 }, { bones: ['thighR', 'shinR', 'footR'], when: 0.5, ahead: -14, side: -9, sole: 5.3, lifts: 6 },
] as const satisfies readonly { bones: readonly [Bone, Bone, Bone]; when: number; ahead: number; side: number; sole: number; lifts: number }[];
const big = <T extends readonly number[]>(v: T) => v.map((n) => n * SIZE) as { -readonly [K in keyof T]: number };
/** Its two halves over the land, before and behind its middle; the joints in each half's own space; how long the bones of an arm and of a leg are. */
const CHEST = { up: 38 * SIZE, ahead: 8 * SIZE }, PELVIS = { up: 26.5 * SIZE, ahead: -13 * SIZE }, ARM = big([17, 15.6]), LEG = big([11.6, 10.6]);
/** In its own measure. */
const SHOULDER = [18.5, 1, 3.5] as const, HIP = [8.5, -3.8, -1] as const, NECK = [0, 3, 19] as const;
/** Lying down, in its own measure: how high its halves are over the land, how far its neck gives, and where its hands and feet lie, before its middle and to its side: its hands before
 *  it and its elbows and knees out to its sides, low, as a cat lies. */
const LIES = { chest: 11.4, pelvis: 7, neck: -4, limbs: [[34, 16], [34, -16], [-19, 16], [-19, -16]] } as const;
const LEANS = Math.atan2(CHEST.up - PELVIS.up, CHEST.ahead - PELVIS.ahead);
const NUMBER = Object.fromEntries(BONES.map((b, i) => [b, i])) as Record<Bone, number>;

export interface Gait { bones: THREE.Matrix4[]; /** What it is about. */ doing: Doing; /** Metres it has gone, its middle on the land, and the way it goes. */ gone: number; x: number; z: number; y: number; heads: number; /** Of each limb: metres it has gone since that foot came down, and where it did. */ down: { since: number; at: THREE.Vector3 }[]; chest: THREE.Vector3 }
export const newGait = (): Gait => ({ bones: BONES.map(() => new THREE.Matrix4()), doing: { gone: 0, lies: 0, bed: 0, wakes: -1 }, gone: 0, x: 0, z: 0, y: 0, heads: 0, down: LIMBS.map(() => ({ since: 0, at: new THREE.Vector3() })), chest: new THREE.Vector3() });

const on = (walk: Walk, s: number, c: number) => { const f = ((s % walk.long) + walk.long) % walk.long, i = Math.floor(f), k = f - i, a = walk.path[i * 4 + c]!, b = walk.path[((i + 1) % walk.long) * 4 + c]!; return c === 2 ? a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k : a + (b - a) * k; };
const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _p = new THREE.Vector3(), front = new THREE.Vector3(), left = new THREE.Vector3(), turn = new THREE.Euler(0, 0, 0, 'YXZ'), whole = new THREE.Vector3(SIZE, SIZE, SIZE), quat = new THREE.Quaternion();
const wrists = LIMBS.map(() => new THREE.Vector3()), tips = LIMBS.map(() => 0);
const smooth = (t: number) => { const c = Math.min(1, Math.max(0, t)); return c * c * c * (c * (c * 6 - 15) + 10); };
/** The lower of two, without a corner where they cross. */
const lower = (a: number, b: number, k: number) => { const h = Math.max(0, k - Math.abs(a - b)) / k; return Math.min(a, b) - (h * h * k) / 4; };

/** A bone from `a` down to `b`, its front the way it goes. */
function hang(out: THREE.Matrix4, a: THREE.Vector3, b: THREE.Vector3) { _y.subVectors(a, b).normalize(); _x.crossVectors(_y, front).normalize(); _z.crossVectors(_x, _y); out.makeBasis(_x, _y, _z).scale(whole).setPosition(a); }

/** Where a foot of limb `i` stands for the `k`th time. */
export function printOf(walk: Walk, i: number, k: number, out: THREE.Vector3) {
  const { when, ahead, side } = LIMBS[i]!, s = (k + when + SWINGS + (1 - SWINGS) / 2) * STRIDE + ahead * SIZE, a = on(walk, s, 2), x = on(walk, s, 0) + Math.cos(a) * side * SIZE, z = on(walk, s, 1) - Math.sin(a) * side * SIZE;
  const [dx, dz] = walk.made ? asideOf(walk, walk.made, k * LIMBS.length + i, x, z, a) : NO;
  return out.set(x + dx, walk.groundAt(x + dx, z + dz), z + dz);
}
const NO = [0, 0] as const, FOOT = 5.5 * SIZE;
/** How far from where it would stand a foot is put, not to stand on what players made: the nearest place that is free of it, along its way before it is to a side. */
function asideOf(walk: Walk, made: Made, print: number, x: number, z: number, way: number) {
  const { prints } = settledOf(walk), known = prints.get(print);
  if (known) return known;
  let best = made(x, z, FOOT), to: readonly [number, number] = NO;
  for (const off of [6, 11]) for (const turn of [0, Math.PI, Math.PI / 2, -Math.PI / 2]) {
    if (!best) break;
    const dx = Math.sin(way + turn) * off, dz = Math.cos(way + turn) * off, much = made(x + dx, z + dz, FOOT);
    if (much < best) { best = much; to = [dx, dz]; }
  }
  return keep(prints, print, to);
}

/** How it stands at `clock`: every bone in the world. `looks`: how far its head is turned, to its left and up. */
export function gaitAt(clock: number, walk: Walk, out: Gait, looks: readonly [number, number] = [0, 0]): Gait {
  const { gone: s, lies, bed } = doingAt(clock, walk, out.doing), a = on(walk, s, 2), step = s / STRIDE, wave = (at: number) => Math.cos((step - at) * Math.PI * 2);
  out.gone = s; out.x = on(walk, s, 0); out.z = on(walk, s, 1); out.y = on(walk, s, 3); out.heads = a;
  front.set(Math.sin(a), 0, Math.cos(a)); left.set(Math.cos(a), 0, -Math.sin(a));
  let sinks = 0;
  LIMBS.forEach(({ when, sole, lifts }, i) => {
    const u = step - when, k = Math.floor(u), f = u - k, w = wrists[i]!, down = out.down[i]!;
    printOf(walk, i, k, w);
    if (f < SWINGS) { // it is slow to leave the ground and falls the last of the way
      printOf(walk, i, k - 1, down.at); down.since = (f + 1 - SWINGS) * STRIDE;
      const t = f / SWINGS, over = smooth(t ** 1.1), up = Math.sin(Math.PI * Math.min(1, t) ** 1.25) * lifts * SIZE;
      w.x = down.at.x + (w.x - down.at.x) * over; w.z = down.at.z + (w.z - down.at.z) * over; w.y = down.at.y + (w.y - down.at.y) * smooth(t) + up + Math.max(0, Math.abs(w.y - down.at.y) - 3) * Math.sin(Math.PI * t) * 0.4;
      tips[i] = Math.sin(Math.PI * t) * (i < 2 ? 0.55 : 0.35);
    } else { down.at.copy(w); down.since = (f - SWINGS) * STRIDE; tips[i] = i < 2 ? 0 : 0.32 * smooth((f - 0.86) / 0.14); sinks += Math.exp(-(((down.since / SIZE - 1.3) / 1.2) ** 2)); }
    w.y += (sole + Math.max(0, tips[i]!) * (i < 2 ? 0 : 1.6)) * SIZE;
    if (lies > 0) {
      const [f0, l0] = LIES.limbs[i]!, x = out.x + (front.x * f0 + left.x * l0) * SIZE, z = out.z + (front.z * f0 + left.z * l0) * SIZE;
      w.lerp(_a.set(x, walk.groundAt(x, z) + sole * SIZE, z), lies); tips[i]! *= 1 - lies;
    }
  });
  // Its weight goes over to the side that stands. Neither half is ever higher than its limbs reach.
  const half = (which: typeof CHEST, joint: readonly number[], limbs: readonly [number, number], bones: readonly number[], sways: number, at: number, low: number, to: THREE.Vector3) => {
    const lie = on(walk, s + which.ahead, 3), swing = -wave(at) * sways * SIZE;
    to.set(on(walk, s + which.ahead, 0), 0, on(walk, s + which.ahead, 1)).addScaledVector(left, swing);
    let y = lie + which.up + (0.35 * wave(at * 2) - sinks * 0.55) * SIZE;
    for (const i of limbs) { const m = i % 2 ? -1 : 1, w = wrists[i]!, jx = to.x + (left.x * joint[0]! * m + front.x * joint[2]!) * SIZE, jz = to.z + (left.z * joint[0]! * m + front.z * joint[2]!) * SIZE, long = bones[0]! + bones[1]! - 1.1 * SIZE, off = Math.hypot(w.x - jx, w.z - jz); y = lower(y, w.y + Math.sqrt(Math.max(4, long * long - off * off)) - joint[1]! * SIZE, 2); }
    to.y = Math.max(y, lie + which.up - 8 * SIZE); // where the land falls away under it a foot hangs, rather than that it goes down on its belly
    for (const i of limbs) wrists[i]!.y = lower(wrists[i]!.y, to.y + joint[1]! * SIZE - (0.45 - lies) * (bones[0]! + bones[1]!), 4 * SIZE); // and where a cliff stands beside it the hand goes into the rock: no arm is lifted over its own shoulder
    to.y += (bed + (low + 0.22 * Math.sin(clock * 0.21)) * SIZE - to.y) * lies; // it breathes in its sleep
  };
  const chest = out.chest, pelvis = _c;
  half(CHEST, SHOULDER, [0, 1], ARM, 1.7, 0.4, LIES.chest, chest); half(PELVIS, HIP, [2, 3], LEG, 1.5, 0.15, LIES.pelvis, pelvis);
  const lean = LEANS - Math.atan2(chest.y - pelvis.y, Math.hypot(chest.x - pelvis.x, chest.z - pelvis.z));
  out.bones[NUMBER.chest]!.compose(chest, quat.setFromEuler(turn.set(lean, a + 0.05 * wave(0.65), 0.035 * wave(0.4))), whole);
  out.bones[NUMBER.pelvis]!.compose(pelvis, quat.setFromEuler(turn.set(lean, a - 0.05 * wave(0.4), 0.04 * wave(0.15))), whole);
  _p.set(NECK[0]!, NECK[1]! + LIES.neck * lies, NECK[2]!).applyMatrix4(out.bones[NUMBER.chest]!);
  out.bones[NUMBER.head]!.compose(_p, quat.setFromEuler(turn.set(lean * 0.5 + 0.06 + 0.05 * Math.sin(clock * 0.047) - looks[1] + sinks * 0.02 + 0.2 * lies, a + 0.16 * Math.sin(clock * 0.021) + looks[0], 0.03 * Math.sin(clock * 0.034))), whole);
  LIMBS.forEach(({ bones: [upper, fore, end] }, i) => {
    const arm = i < 2, m = i % 2 ? -1 : 1, joint = arm ? SHOULDER : HIP, [l1, l2] = (arm ? ARM : LEG) as [number, number], w = wrists[i]!;
    _a.set(joint[0]! * m, joint[1]!, joint[2]!).applyMatrix4(out.bones[arm ? NUMBER.chest : NUMBER.pelvis]!);
    // Two bones between two places: elbows go back and out, knees forward.
    const d = _b.subVectors(w, _a), reach = l1 + l2 - 0.4 * SIZE, long = lower(d.length(), reach, 6 * SIZE), along = (l1 * l1 - l2 * l2 + long * long) / (2 * long), high = Math.sqrt(Math.max(0, l1 * l1 - along * along));
    d.normalize();
    _p.set(0, 0.55 - 0.6 * lies, 0).addScaledVector(front, arm ? -0.7 + 0.9 * lies : 0.95 - 0.5 * lies).addScaledVector(left, m * (arm ? 0.65 + 0.2 * lies : 0.3 + 0.9 * lies)); _p.addScaledVector(d, -_p.dot(d)).normalize();
    const mid = _p.multiplyScalar(high).addScaledVector(d, along).add(_a), foot = d.multiplyScalar(long).add(_a);
    hang(out.bones[NUMBER[upper]]!, _a, mid); hang(out.bones[NUMBER[fore]]!, mid, foot);
    out.bones[NUMBER[end]]!.compose(foot, quat.setFromEuler(turn.set(tips[i]!, a, 0)), whole);
  });
  return out;
}
