// glass.ts: the tower's hourglasses.
//
// A glass is a gold-and-travertine frame, a real glass vessel and a body of golden sand that is reshaped as it runs: a
// heap at the end that is down, a hollow at the end that is up, a thin stream between. The small ones stand on a face;
// the great one is a pillar from floor to ceiling, the same from both ends, because it is used both ways up.
import * as THREE from 'three';
import { cast, shaped } from './clay.ts';
import { surface, surroundings } from './surfaces.ts';
import { GLASS_H } from './plan.ts';
import { turned, bar, soup, put, mesh, around, ball } from './shapes.ts';
import type { Ring, V3 } from './shapes.ts';
import { TAU, clamp01, smooth } from '../../utils/maths.ts';

/** Clear glass: its own colour only dims what is behind it, and what it mirrors comes at full strength, so its rim and
 *  highlights stay bright however clear it is (plain opacity would fade them with the rest). */
const clearGlass = () => new THREE.MeshPhysicalMaterial({
  color: '#1d2f30', emissive: '#ffb04a', emissiveIntensity: 0, roughness: 0.04, metalness: 0, ior: 1.75, envMap: surroundings(), envMapIntensity: 1.5,
  transparent: true, opacity: 0.2, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
});

/** A vessel: its middle's height, half its own, its radius at the belly and the neck, how far the sand keeps off the glass,
 *  the stream's radius, its sides, and the ring of light at its waist (0: none). */
interface Vessel { mid: number; half: number; wide: number; neck: number; gap: number; stream: number; seg: number; halo: number }
const SMALL: Vessel = { mid: 1.03, half: 0.6, wide: 0.275, neck: 0.03, gap: 0.012, stream: 0.011, seg: 18, halo: 0.17 };
const GREAT: Vessel = { mid: 3, half: 1.3, wide: 0.9, neck: 0.075, gap: 0.03, stream: 0.03, seg: 28, halo: 0 };
/** The vessel's radius `d` metres from its neck: a long throat, a full belly, a round shoulder. */
const bellyAt = (v: Vessel, d: number) => {
  const s = clamp01(d / v.half), k = clamp01(s / 0.6);
  return s < 0.6 ? v.neck + (v.wide - v.neck) * k * k * (3 - 2 * k) : v.wide * Math.sqrt(1 - 0.68 * ((s - 0.6) / 0.4) ** 2);
};

const WALL = 7, TOP = 4, CELLS = 64, HEAP = 0.52, HOLLOW = 0.62;
/** The sand as one body reshaped in place: two chambers, the stream, and (small glasses) the ring of light at the waist. */
function sandBody(v: Vessel) {
  const rings = WALL + TOP, side = v.seg + 1, SR = 5, SS = 6, HR = v.halo ? 28 : 0, HS = 5;
  const streamAt = 2 * rings * side, haloAt = streamAt + SR * (SS + 1), count = haloAt + (HR ? (HR + 1) * (HS + 1) : 0);
  const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), uv = new Float32Array(count * 2), index: number[] = [];
  const cos = Float32Array.from({ length: side }, (_, i) => Math.cos((i / v.seg) * TAU)), sin = Float32Array.from({ length: side }, (_, i) => Math.sin((i / v.seg) * TAU));
  const grid = (from: number, rows: number, cols: number, flip: boolean) => { for (let j = 0; j + 1 < rows; j++) for (let i = 0; i + 1 < cols; i++) { const a = from + j * cols + i, b = a + cols; index.push(...(flip ? [a, b + 1, b, a, a + 1, b + 1] : [a, b, b + 1, a, b + 1, a + 1])); } };
  grid(0, rings, side, false); grid(rings * side, rings, side, true); grid(streamAt, SR, SS + 1, false);
  if (HR) grid(haloAt, HR + 1, HS + 1, true);
  for (let i = 0; i < streamAt; i++) { uv[i * 2] = ((i % side) / v.seg) * TAU * v.wide; uv[i * 2 + 1] = (Math.floor(i / side) / rings) * v.half; }

  // How much sand lies under each level, so that what leaves one end is what heaps at the other.
  const wall = (d: number) => Math.max(bellyAt(v, d) - v.gap, v.neck * 0.5);
  const over = new Float32Array(CELLS), under = new Float32Array(CELLS), foot = wall(v.half);
  const cone = (r: number) => (Math.PI * r * r * r * HEAP) / 3;
  const footAt = (k: number): number => (k < CELLS / 4 ? foot * (k / (CELLS / 4)) : wall(v.half - deepAt(k)));
  const deepAt = (k: number) => (k < CELLS / 4 ? 0 : ((k - CELLS / 4) / (CELLS * 0.75)) * v.half * 0.8);
  let a = 0, b = 0;
  for (let k = 0; k < CELLS; k++) {
    const step = (v.half * 0.96) / CELLS;
    a += Math.PI * wall(k * step) ** 2 * step; over[k] = a;
    if (deepAt(k) > 0) b += Math.PI * wall(v.half - deepAt(k)) ** 2 * (deepAt(k) - deepAt(k - 1));
    under[k] = b + cone(footAt(k));
  }
  const all = over[CELLS - 1] * 0.6;
  const levelOf = (table: Float32Array, amount: number) => { let k = 0; while (k < CELLS - 1 && table[k] < amount) k++; const lo = k ? table[k - 1] : 0; return k - 1 + clamp01((amount - lo) / (table[k] - lo || 1)); };

  const ring = (at: number, r: number, y: number, nr: number, ny: number) => {
    for (let i = 0, o = at * 3; i < side; i++, o += 3) { pos[o] = r * cos[i]; pos[o + 1] = y; pos[o + 2] = r * sin[i]; nor[o] = nr * cos[i]; nor[o + 1] = ny; nor[o + 2] = nr * sin[i]; }
  };
  const wallRing = (at: number, d: number, way: number) => { const slope = (wall(d + 0.01) - wall(d - 0.01)) / 0.02, l = Math.hypot(1, slope); ring(at, wall(d), v.mid + way * d, 1 / l, (-slope / l) * way); };
  const slopeRing = (at: number, r: number, d: number, way: number, rise: number, face: number) => { const l = Math.hypot(1, rise); ring(at, r, v.mid + way * d, (rise * -face) / l, (face * way) / l); };
  const upper = (from: number, way: number, left: number) => { // what is still to run: level to its wall, a hollow over the neck
    if (left < 1e-4) { for (let j = 0; j < rings; j++) ring(from + j * side, 0, v.mid + way * v.neck, 0, way); return; }
    const flat = Math.max(0.01, (levelOf(over, all * left) + 1) * ((v.half * 0.96) / CELLS)), wideAt = wall(flat);
    const dip = Math.min(HOLLOW * wideAt * smooth((1 - left) * 7), flat * 0.9), top = Math.min(flat + dip / 3, v.half * 0.97), r = wall(top);
    for (let j = 0; j < WALL; j++) wallRing(from + j * side, (top * j) / (WALL - 1), way);
    for (let j = 0; j < TOP; j++) { const q = 1 - j / (TOP - 1); slopeRing(from + (WALL + j) * side, r * q, top - dip * (1 - q), way, dip / r, 1); }
  };
  const lower = (from: number, way: number, fallen: number) => { // what has run: a heap on the plate; returns how far under the neck its peak is
    if (fallen < 1e-4) { for (let j = 0; j < rings; j++) ring(from + j * side, 0, v.mid + way * v.half, 0, -way); return v.half; }
    const k = Math.max(0, levelOf(under, all * fallen)), whole = Math.floor(k), part = k - whole, next = Math.min(CELLS - 1, whole + 1);
    const deep = deepAt(whole) + (deepAt(next) - deepAt(whole)) * part, r = footAt(whole) + (footAt(next) - footAt(whole)) * part, edge = v.half - deep, peak = Math.max(v.neck, edge - r * HEAP);
    for (let j = 0; j < TOP; j++) { const q = j / (TOP - 1); slopeRing(from + j * side, r * q, peak + (edge - peak) * q, way, (edge - peak) / (r || 1), -1); }
    for (let j = 0; j < WALL; j++) { const d = edge + (deep * j) / (WALL - 1); if (deep > 0) wallRing(from + (TOP + j) * side, d, way); else ring(from + (TOP + j) * side, r, v.mid + way * v.half, 1, 0); }
    return peak;
  };

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(index);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, v.mid, 0), v.half * 1.3);
  let lastRun = -1, lastDown = 0, lastReady = -1;
  const shape = (t: number, down: number, run: number, ready: number) => {
    const falls = run > 0.0005 && run < 0.9995;
    if (!falls && run === lastRun && down === lastDown && Math.abs(ready - lastReady) < 0.004 && (ready > 0) === (lastReady > 0)) return;
    lastRun = run; lastDown = down; lastReady = ready;
    const high = down > 0 ? 0 : rings * side, low = down > 0 ? rings * side : 0;
    upper(high, down, 1 - run);
    const peak = lower(low, -down, run);
    for (let j = 0; j < SR; j++) {
      const q = j / (SR - 1), y = v.mid + down * (v.neck * 1.5 - (v.neck * 1.5 + peak) * q);
      const r = falls ? v.stream * (0.75 + 0.5 * q + 0.22 * Math.sin(t * 31 + q * 17)) * smooth(Math.min(run, 1 - run) * 40) : 0;
      for (let i = 0; i <= SS; i++) {
        const o = (streamAt + j * (SS + 1) + i) * 3, a2 = (i / SS) * TAU * -down;
        nor[o] = Math.cos(a2); nor[o + 1] = 0; nor[o + 2] = Math.sin(a2);
        pos[o] = nor[o] * r; pos[o + 1] = y; pos[o + 2] = nor[o + 2] * r;
      }
    }
    for (let j = 0; HR && j <= HR; j++) for (let i = 0; i <= HS; i++) {
      const o = (haloAt + j * (HS + 1) + i) * 3, a2 = (j / HR) * TAU, c = Math.cos((i / HS) * TAU), r = 0.013 * smooth(ready);
      nor[o] = c * Math.cos(a2); nor[o + 1] = Math.sin((i / HS) * TAU); nor[o + 2] = c * Math.sin(a2);
      const wide = r > 0 ? v.halo : 0;
      pos[o] = (wide + c * r) * Math.cos(a2); pos[o + 1] = v.mid + nor[o + 1] * r; pos[o + 2] = (wide + c * r) * Math.sin(a2);
    }
    g.attributes.position.needsUpdate = true; g.attributes.normal.needsUpdate = true;
  };
  return { g, shape };
}

function smallFrame() {
  const v = SMALL, foot = v.mid - v.half, top = v.mid + v.half;
  const trim = [turned([[0, 0], [0.42, 0], [0.43, 0.02], [0.43, 0.075], [0.41, 0.095], [0.34, 0.1]], 24),
    turned([[0.35, 0.1], [0.364, 0.135, 0.038], [0.362, 0.18, 0.048], [0.338, 0.225, 0.038], [0.3, 0.262, 0.01]], 48, { lobes: 12, crease: 1 }),
    turned([[0.3, 0.255], [0.33, 0.27], [0.335, 0.3], [0.31, 0.32], [0.3, 0.35]], 20)];
  const plate: Ring[] = [[0, 0], [0.365, 0], [0.39, 0.018], [0.388, 0.045], [0.345, 0.058], [0.325, 0.08], [0, 0.085]];
  const post: Ring[] = [[0.02, 0], [0.036, 0.015], [0.036, 0.05], [0.02, 0.085], [0.032, 0.115], [0.018, 0.15], [0.028, 0.36], [0.033, 0.46], [0.022, 0.52], [0.045, 0.565], [0.047, 0.6]];
  const posts = around(3, (k, a) => put(turned([...post, ...post.slice(0, -1).reverse().map(([r, y]): Ring => [r, 1.2 - y])].map(([r, y]) => [r, y * (2 * v.half) / 1.2]), 7), 0.335 * Math.cos(a), foot, 0.335 * Math.sin(a)), 0.5);
  const gold = [put(turned(plate, 26), 0, foot - 0.085, 0), put(turned(plate, 26), 0, top + 0.085, 0, Math.PI), ...posts,
    turned([[0.41, 0.1], [0.423, 0.104], [0.423, 0.116], [0.38, 0.122]], 28),
    turned([[0.034, v.mid - 0.035], [0.05, v.mid - 0.02], [0.054, v.mid], [0.05, v.mid + 0.02], [0.034, v.mid + 0.035]], 14),
    turned([[0.2, top + 0.08], [0.19, top + 0.1], [0.12, top + 0.14, 0.02], [0.05, top + 0.165], [0.028, top + 0.18]], 18, { lobes: 6, crease: 1 }),
    put(ball(0.045, 8), 0, GLASS_H - 0.045, 0)];
  return { trim, gold };
}

/** A carved leaf standing at the origin and leaning out toward +z, `w` wide and `h` tall, its tip curled over. */
function leaf(w: number, h: number, lean: number, curl: number) {
  const pos: number[] = [], uv: number[] = [], U = 4, V = 4;
  const at = (i: number, j: number): V3 => {
    const u = (i / U) * 2 - 1, q = j / V, wide = (w / 2) * Math.sqrt(Math.max(0, 1 - ((q - 0.3) / 0.7) ** 2)) ** (q > 0.3 ? 1 : 0.4);
    return [u * wide, h * (q - curl * q ** 4), lean * q * q + curl * h * q ** 5 + 0.22 * w * (1 - u * u) * (1 - 0.6 * q) + (i === U / 2 ? 0.05 * w : 0)];
  };
  for (let j = 0; j < V; j++) for (let i = 0; i < U; i++) for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) { const p = at(i + a, j + b); pos.push(...p); uv.push(p[0], p[1]); }
  return soup(pos, uv, 0.9);
}

function greatFrame() {
  const end = () => ({ // one end, from the floor to the vessel; the other is the same turned over
    trim: [turned([[0.985, 0], [1, 0.015], [1, 0.13], [0.975, 0.16], [0.92, 0.165], [0.96, 0.21], [0.95, 0.26], [0.86, 0.3]], 32),
      turned([[0.8, 0.355], [0.73, 0.42], [0.77, 0.46], [0.75, 0.51], [0.58, 0.52]], 28),
      turned([[0.68, 0.51], [0.665, 0.6, -0.06], [0.615, 1.06, -0.055]], 48, { lobes: 16, crease: 1 }),
      turned([[0.6, 1.12], [0.61, 1.3], [0.72, 1.47]], 18, { crease: 1 }),
      ...around(12, (_, a) => put(leaf(0.37, 0.37, 0.19, 0.12), 0.59 * Math.cos(a), 1.115, 0.6 * Math.sin(a), 0, Math.PI / 2 - a))],
    gold: [turned([[0.86, 0.3], [0.88, 0.328], [0.8, 0.355]], 28), turned([[0.6, 1.05], [0.68, 1.07], [0.68, 1.11], [0.6, 1.13]], 28),
      turned([[0.78, 1.465], [1.01, 1.47], [1.035, 1.5], [1.03, 1.555], [0.95, 1.585], [0.91, 1.65], [0.7, 1.67], [0, 1.7]], 34)],
  });
  const a = end(), b = end(), over = (g: THREE.BufferGeometry) => put(g, 0, 6, 0, Math.PI);
  const post: Ring[] = [[0.05, 1.57], [0.072, 1.6], [0.072, 1.68], [0.045, 1.73], [0.062, 1.78], [0.04, 1.83], ...Array.from({ length: 7 }, (_, i): Ring => [0.04, 1.88 + i * 0.15, 0.03]), [0.055, 2.86], [0.085, 2.93], [0.09, 3]];
  const posts = around(4, (k, w) => put(turned([...post, ...post.slice(0, -1).reverse().map(([r, y, c]): Ring => [r, 6 - y, c])], 6, { lobes: 2, twist: 7, crease: 1.3 }), 0.97 * Math.cos(w), 0, 0.97 * Math.sin(w)), 0.4);
  const spokes = around(4, (k, w) => bar([[0.1 * Math.cos(w), 3, 0.1 * Math.sin(w)], [0.93 * Math.cos(w), 3, 0.93 * Math.sin(w)]], (q) => 0.022 + 0.018 * Math.abs(q - 0.5), 5, 3), 0.4);
  const hoop = put(new THREE.TorusGeometry(0.97, 0.03, 5, 36).toNonIndexed(), 0, 3, 0, Math.PI / 2);
  return { trim: [...a.trim, ...b.trim.map(over)], gold: [...a.gold, ...b.gold.map(over), ...posts, ...spokes, hoop,
    turned([[0.08, 2.9], [0.125, 2.94], [0.14, 3], [0.125, 3.06], [0.08, 3.1]], 16)] };
}

export interface GlassState { t?: number; down?: number; run?: number; ready?: number; struck?: number }
/** What of an hourglass stands still: its frame, its vessel and, on the great one, the ring of light that rides up and down it. */
export function glassClay(great = false) {
  const v = great ? GREAT : SMALL, vessel: Ring[] = [];
  for (let i = 9, n = i; i >= -n; i--) { // closer together where the shoulder bends most
    const d = v.half * (1 - (1 - Math.abs(i) / n) ** 1.35);
    vessel.push([bellyAt(v, d), v.mid - Math.sign(i) * d]);
  }
  return cast({ ...(great ? greatFrame() : smallFrame()), vessel: [turned(vessel, great ? 32 : 22, { crease: 1.5 })],
    halo: great ? [put(new THREE.TorusGeometry(0.44, 0.012, 5, 36).toNonIndexed(), 0, 0, 0, Math.PI / 2)] : [new THREE.BufferGeometry()] });
}
/** `n` hourglasses of a kind, which share every shape but their sand. */
export function buildGlasses(n: number, great = false, made = glassClay(great)) {
  const shapes = { trim: shaped(made.trim), gold: shaped(made.gold), vessel: shaped(made.vessel), halo: shaped(made.halo) };
  return Array.from({ length: n }, () => buildGlass(shapes, great));
}
/**
 * An hourglass on y = 0. Small: GLASS_H tall. Great: a pillar from y = 0 to 6, its vessel's middle at y = 3.
 * set({ t, down, run, ready, struck }): game seconds; 1 when gravity pulls toward y = 0, -1 toward the other end; how much
 * has run since the last turn; how ready it is for the next blow; how fresh the last blow is. All but `down` 0..1.
 */
function buildGlass(shapes: Record<'trim' | 'gold' | 'vessel' | 'halo', THREE.BufferGeometry>, great: boolean): { group: THREE.Group; set: (state: GlassState) => void } {
  const v = great ? GREAT : SMALL;
  const group = new THREE.Group(), body = new THREE.Group();
  group.add(body);
  const glass = mesh([shapes.vessel], clearGlass(), { cast: false, receive: false });
  glass.renderOrder = 2;
  const sand = sandBody(v), grain = surface('sand').clone();
  grain.color.set('#FFCB52'); grain.emissive.set('#FFB236'); grain.emissiveMap = grain.map;
  const heap = new THREE.Mesh(sand.g, grain);
  body.add(mesh([shapes.trim], surface('trim', great ? { side: THREE.DoubleSide } : null)), mesh([shapes.gold], surface('gold')), heap, glass);
  let halo: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | null = null;
  if (great) {
    halo = mesh([shapes.halo], new THREE.MeshBasicMaterial({ color: '#FFC05A', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), { cast: false, receive: false });
    body.add(halo);
  }
  const set = ({ t = 0, down = 1, run = 1, ready = 0, struck = 0 }: GlassState) => {
    sand.shape(t, down < 0 ? -1 : 1, clamp01(run), clamp01(ready));
    const breath = 0.86 + 0.14 * Math.sin(t * 1.7);
    grain.emissiveIntensity = 0.24 + 0.55 * ready * breath + 2.2 * struck;
    glass.material.emissiveIntensity = 0.03 * ready + 0.7 * struck;
    if (halo) {
      halo.visible = ready > 0.01;
      halo.material.opacity = ready * breath;
      halo.position.y = v.mid + 0.42 * Math.sin(t * 0.8);
      halo.scale.setScalar(1 + 0.25 * Math.abs(Math.sin(t * 0.8)));
    }
    const shake = struck * struck * (great ? 0.02 : 0.03);
    body.rotation.set(Math.sin(t * 71) * shake, 0, Math.sin(t * 83 + 1) * shake);
  };
  set({});
  return { group, set };
}
