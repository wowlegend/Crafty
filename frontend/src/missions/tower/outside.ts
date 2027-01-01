// outside.ts: the tower as it is seen from the land: honey sandstone, pale trims, a broken blue roof, and the disc of
// its own hill still on its foot. Built upright in the tower's own frame (plan.ts), and only ever drawn in the copy that
// stands on its head, so "hangs", "drips" and "leans" below mean toward +n: that is the way things have fallen since.
// The walls stand clear of the stone cells of plan.ts, whose stair-stepped corners reach further out than their flats:
// hence the two distances, f to the four flats and d to the four slants.
import * as THREE from 'three';
import { clay, shaped, type Clay } from './clay.ts';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { looks, picture, plain, surface } from './surfaces.ts';
import { V, UP, at, bar, begin, block, clamp, eightWalls, finish, hull, moulding, mul, noise, put, ringOf, rnd, soup, stud, tri, turned, wallPanel } from './masonry.ts';
import type { Colour, Face, Stuff, Wall } from './masonry.ts';
import type { Solid } from './shapes.ts';
import { mix, smoothstep } from '../../utils/maths.ts';

const { PI, sin, cos, abs, min, max, floor, hypot, SQRT2 } = Math;
type Vec = THREE.Vector3;
const A = V(); // a corner being worked on

// ------------------------------------------------------------------------------------------------------- the stone

const HALL = eightWalls(11.5, 12.15), SHAFT = eightWalls(9.5, 10.1), ATTIC = eightWalls(8.5, 9.3);
const APSE = [[4.45, -10.6], [4.45, -17.25], [2.1, -19.6], [-2.1, -19.6], [-4.45, -17.25], [-4.45, -10.6]];
// Ledges keep the rain and the light off what is under them, as the tower hangs now: [n, how far the shade reaches].
const LEDGES = [[1.2, 2], [12.6, 3], [23.6, 1.6], [37.4, 1]];
const shade = (n: number) => LEDGES.reduce((s, [l, r]) => (n > l - 0.2 && n < l + r ? s * mix(0.62, 1, clamp((n - l) / r)) : s), 1);
const honey = (p: Vec): Colour => {
  const k = shade(p.y) * mix(1.6, 2.05, noise(p.x * 0.35 + 9, p.y * 0.22, p.z * 0.35)) * mix(0.92, 1.08, noise(p.x * 1.7, p.y * 1.5, p.z * 1.7));
  const damp = noise(p.x * 0.5, p.y * 0.12, p.z * 0.5 + 40);
  return [k * 1.08, k * mix(1.0, 0.94, damp), k * mix(1.02, 0.84, damp)];
};
const pale = (p: Vec): Colour => { const k = mix(0.9, 1.1, noise(p.x * 0.8, p.y * 0.8, p.z * 0.8 + 5)) * mix(0.75, 1, shade(p.y)); return [k * 0.88, k * 0.82, k * 0.72]; };
const GOLD: Colour = [1.25, 1.2, 1.1], LEAD: Colour = [0.07, 0.04, 0.02], PANES: Colour[] = [[0.92, 0.38, 0.06], [0.95, 0.45, 0.08], [0.9, 0.33, 0.05], [1, 0.58, 0.15], [0.75, 0.15, 0.03]];
const pick = <X>(list: readonly X[]): X => list[floor(rnd(list.length))];

const corbel = (w: number, h: number, l: number) => {
  const side = [[0, 0], [0.45 * l, 0.08 * h], [0.9 * l, 0.5 * h], [l, 0.75 * h], [l, h], [0, h]];
  const s = side.map(([z, y]) => [V(-w / 2, y - h / 2, z - l / 2), V(w / 2, y - h / 2, z - l / 2)]);
  return hull([...s.slice(0, -1).map((q, i) => [q[0], q[1], s[i + 1][1], s[i + 1][0]]), s.map((q) => q[0]), s.map((q) => q[1])]).translate(0, h / 2, l / 2);
};

/** An arched window on a wall: leaded panes with a fire behind them, in a splayed stone frame. u, n the middle of its sill. */
function arched(wall: Face, u: number, n: number, w: number, h: number, frame = 0.4) {
  const m = wall.m.clone().multiply(at(u, n, 0)), r = w / 2, path = [[-r, 0, -1, 0]];
  for (let i = 0; i <= 7; i++) { const a = PI - (i * PI) / 7; path.push([cos(a) * r, h - r + sin(a) * r, cos(a), sin(a)]); }
  path.push([r, 0, 1, 0]);
  const section = [[-0.05, 0.03], [0.14, 0.4], [frame - 0.06, 0.4], [frame, 0]], pos: number[] = [];
  for (let i = 0; i < path.length - 1; i++) for (let j = 0; j < section.length - 1; j++) {
    const q = (P: number[], S: number[]) => [P[0] + P[2] * S[0], P[1] + P[3] * S[0], S[1]];
    const [a, b, c, e] = [q(path[i], section[j]), q(path[i + 1], section[j]), q(path[i + 1], section[j + 1]), q(path[i], section[j + 1])];
    pos.push(...a, ...b, ...c, ...a, ...c, ...e);
  }
  put('trim', soup(pos), m, pale);
  put('trim', stud(w + frame * 2 + 0.3, 0.32, 0.56, 0.06), m.clone().multiply(at(0, -0.14, 0)), pale);
  const cols = max(2, Math.round(w / 0.5)), rows = max(3, Math.round(h / 0.62)), z = 0.15;
  const P = (x: number, y: number, k = z) => V(x, y, k).applyMatrix4(m), quad = (x0: number, x1: number, y0: number, y1: number, k: number, c: readonly [low: Colour, high: Colour]) => { const q = [P(x0, y0, k), P(x1, y0, k), P(x1, y1, k), P(x0, y1, k)]; tri('glow', q[0], q[1], q[2], wall.out, c[0], c[0], c[1]); tri('glow', q[0], q[2], q[3], wall.out, c[0], c[1], c[1]); };
  quad(-r, r, 0, h, 0.05, [LEAD, LEAD]);
  const heat = (y: number) => mix(1.25, 0.72, abs(y / h - 0.55) * 1.6);
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const x0 = -r + (i * w) / cols, y0 = (j * h) / rows, k = rnd(0.82, 1.15), c = pick(PANES);
    quad(x0 + 0.035, x0 + w / cols - 0.035, y0 + 0.035, y0 + h / rows - 0.035, z, [mul(c, k * heat(y0)), mul(c, k * heat(y0 + h / rows))]);
  }
}

/** One storey's walls: weathered stone, a few blocks standing proud of it, a round shaft up every corner. */
function storey(walls: readonly Wall[], n0: number, n1: number, column: number, open: number[] = [], turrets: number[] = []) {
  for (const w of walls) {
    if (!open.includes(w.k)) put('wall', wallPanel(-w.H, w.H, n0, n1), w.m, honey);
    for (let i = 0; i < 3; i++) {
      const u = Math.round(rnd(-w.H + 1.2, w.H - 1.2) / 0.55) * 0.55, n = Math.round(rnd(n0 + 1, n1 - 1) / 0.5) * 0.5;
      if (open.includes(w.k) && abs(u) < 3) continue;
      put('trim', stud(rnd(0.7, 1.3), 0.46, 0.08, 0.04), w.m.clone().multiply(at(u, n, 0)), mul([1, 0.86, 0.62], rnd(0.72, 1.0)));
    }
    if (!column || turrets.includes(w.k)) continue;
    const c = w.point(-w.H, 0, 0.05), r = column, h = n1 - n0;
    const outline = [[r * 1.5, 0], [r * 1.5, 0.4], [r * 1.25, 0.55], [r, 0.95], [r, h - 1.3], [r * 1.18, h - 1.2], [r, h - 1.05], [r * 1.5, h - 0.3], [r * 1.5, h]];
    put('trim', turned(outline, 8, w.a - PI / 8 - 2, 4), at(c.x, n0, c.z), pale, 'own');
  }
}
function corbels(walls: readonly Wall[], n: number, h: number, l: number) {
  const every = 1.2;
  for (const w of walls) {
    const c = floor((w.H * 2 - 1.2) / every);
    for (let i = 0; i <= c; i++) put('trim', corbel(0.42, h, l), w.m.clone().multiply(at((i - c / 2) * every, n, -0.02)), pale);
  }
}

// Four little stair turrets on the hall's flanks: with the tower on its head their spires point at the ground.
const TURRETS = [2, 3, 6, 7];
function turret(w: Wall) {
  const c = w.point(-w.H, 0, 0.3).addScaledVector(w.side, -0.3), a = w.a - 0.4, m = at(c.x, 0, c.z);
  put('trim', turned([[0.15, 1.5], [0.5, 1.9], [0.62, 2.5], [1.0, 2.9], [1.15, 3.5], [1.6, 4.0], [1.72, 4.5], [1.5, 4.7]], 14), m, pale, 'own');
  put('wall', turned([[1.5, 4.6], [1.5, 6.4], [1.5, 8.2], [1.5, 10.4]], 14), m, honey, 'own');
  put('trim', turned([[1.5, 9.9], [1.68, 10.1], [1.55, 10.3], [1.7, 10.6], [2.05, 11], [2.05, 11.4], [1.6, 11.6]], 14), m, pale, 'own');
  for (const t of w.k % 2 ? [-0.55, 0.65] : [-0.3, 0.9]) arched({ m: at(c.x, 0, c.z, a + t).multiply(at(0, 0, 1.42)), out: V(sin(a + t), 0, cos(a + t)) }, 0, 5.7, 0.62, 3, 0.2);
  slates((s, t) => { const r = mix(0.12, 2.25, t ** 1.12); return V(c.x + sin(s * 2 * PI) * r, mix(19.4, 11.35, t), c.z + cos(s * 2 * PI) * r); }, (t) => max(4.2, 14 * t), 11, () => rnd() > 0.02, 0.7, V(c.x, 0, c.z));
  put('slate', turned([[2.1, 11.4], [0.06, 19.3]], 12), m, FELT, 'own');
  put('gold', turned([[0.24, 19.1], [0.16, 19.4], [0.1, 19.7], [0.3, 20.0], [0.3, 20.15], [0.08, 20.45], [0.05, 20.9], [0, 21.6]], 8), m, GOLD, 'own');
}

function stonework() {
  // The great hall.
  storey(HALL, -0.6, 11.4, 0.72, [0], TURRETS);
  for (const [u0, u1, n0, n1] of [[-HALL[0].H, -2.2, -0.6, 11.4], [2.2, HALL[0].H, -0.6, 11.4], [-2.2, 2.2, 5.02, 11.4]]) put('wall', wallPanel(u0, u1, n0, n1), HALL[0].m, honey);
  for (const k of TURRETS) turret(HALL[k]);
  const foot = ringOf(HALL), D = HALL[0].D; // the plinth stops at the door
  moulding('trim', [[2.3, D], ...foot.slice(1), foot[0], [-2.3, D]], [[0, -0.6], [0.55, -0.6], [0.55, 0.75], [0.42, 0.95], [0.18, 1.25], [0, 1.3]], pale, false);
  corbels(HALL, 10.35, 0.95, 0.75);
  moulding('trim', ringOf(HALL), [[0, 11.2], [0.8, 11.25], [0.95, 11.5], [0.95, 11.8], [1.15, 11.95], [1.15, 12.3], [-0.2, 12.45]], pale);
  for (const k of [2, 6]) for (const u of [-1.75, 0, 1.75]) arched(HALL[k], u, 2.1, 1.25, u ? 6.1 : 7.4, 0.36);
  for (const k of [1, 3, 5, 7]) arched(HALL[k], 0, 2.1, 1.7, 7, 0.48);
  // The shaft: the works, a string course, the library.
  storey(SHAFT, 13.6, 23.4, 0.62);
  storey(SHAFT, 23.4, 35.4, 0.62);
  moulding('trim', ringOf(SHAFT), [[0, 22.7], [0.35, 22.8], [0.62, 23.05], [0.62, 23.45], [0.4, 23.55], [0.25, 23.8], [0, 23.85]], pale);
  corbels(SHAFT, 34.2, 0.8, 0.6);
  moulding('trim', ringOf(SHAFT), [[0, 34.9], [0.62, 35], [0.75, 35.2], [0.75, 35.6], [0.95, 35.75], [0.95, 36.3], [0.6, 36.6], [0.1, 37.3], [-1.3, 37.5]], pale);
  for (const k of [7, 0, 1]) for (let i = -4; i <= 4; i++) put('trim', new THREE.BoxGeometry(0.46, 0.5, 0.5), SHAFT[k].m.clone().multiply(at(i * SHAFT[k].H * 0.23, 36.85, 0.35)), pale);
  for (const w of SHAFT) {
    if (w.k % 2) { arched(w, 0, 16.2, 1.15, 5.2); arched(w, 0, 25.6, 1.15, 7.2); continue; }
    for (const u of w.k ? [-1.15, 1.15] : [-1.9, 0, 1.9]) arched(w, u, 16.2, 1.15, w.k || u ? 5 : 5.8, 0.36);
    if (w.k) for (const u of [-1.15, 1.15]) arched(w, u, 25.6, 1.15, 7, 0.36);
  }
  // The attic, its front wall broken open.
  storey(ATTIC, 36.6, 45, 0, [0]);
  for (const [u0, u1, n0, n1] of [[-ATTIC[0].H, -2.3, 36.6, 45], [2.3, ATTIC[0].H, 36.6, 45], [-2.3, 2.3, 36.6, 38.7]]) put('wall', wallPanel(u0, u1, n0, n1), ATTIC[0].m, honey);
  // The apse behind the treasure.
  for (let i = 0; i < 5; i++) {
    const [x, z] = APSE[i], [X, Z] = APSE[i + 1], l = hypot(X - x, Z - z), a = Math.atan2(-(Z - z), X - x);
    const w = { out: V(sin(a), 0, cos(a)), m: at((x + X) / 2, 0, (z + Z) / 2, a) };
    put('wall', wallPanel(-l / 2, l / 2, -0.6, 7.2), w.m, honey);
    arched(w, i === 0 ? -1.2 : i === 4 ? 1.2 : 0, 2, 0.9, 4, 0.3);
    if (i) put('trim', turned([[0.55, -0.6], [0.55, 0.6], [0.34, 1], [0.34, 6.2], [0.55, 6.8]], 10), at(x, 0, z), pale, 'own');
  }
  moulding('trim', APSE, [[0, 6.6], [0.45, 6.8], [0.6, 7.1], [0.6, 7.45], [-0.3, 7.6]], pale, false);
}

/** The gold hourglass on its dial, seven metres across: what tells the tower's secret from the far side of the valley. */
function emblem() {
  const face = SHAFT[0].m.clone().multiply(at(0, 29.3, 0, 0, 0, PI / 2)), flat = SHAFT[0].m.clone().multiply(at(0, 29.3, 0));
  put('trim', turned([[3.85, 0], [3.85, 0.3], [3.65, 0.5], [3.3, 0.55], [3.2, 0.4], [3.15, 0.3]], 44), face, pale, 'own');
  put('trim', turned([[3.0, 0.26], [1.5, 0.22], [0, 0.22]], 40), face, (p) => mul([0.08, 0.36, 0.95], mix(0.75, 1.15, noise(p.x * 2, p.y * 2))), 'own');
  put('gold', turned([[3.2, 0.3], [3.2, 0.56], [3.1, 0.62], [2.95, 0.62], [2.85, 0.54], [2.85, 0.25]], 44), face, GOLD, 'own');
  for (let i = 0; i < 12; i++) {
    const big = i % 3 === 0, a = (i * PI) / 6;
    put('gold', stud(big ? 0.28 : 0.14, big ? 0.62 : 0.4, 0.2, 0.04), flat.clone().multiply(at(sin(a) * 2.45, cos(a) * 2.45, 0.23, 0, -a)), GOLD);
  }
  const g = flat.clone().multiply(at(0, 0, 0.42));
  for (const s of [-1, 1]) {
    put('gold', turned([[0, -0.17], [1.15, -0.17], [1.25, -0.1], [1.25, 0.05], [1.1, 0.12], [0.95, 0.2], [0, 0.2]], 24), g.clone().multiply(at(0, s * 1.72, 0.1, 0, s > 0 ? PI : 0)), GOLD, 'own');
    put('gold', turned([[0.09, -1.6], [0.13, -0.9], [0.09, -0.75], [0.09, 0.75], [0.13, 0.9], [0.09, 1.6]], 10), g.clone().multiply(at(s * 1.0, 0, 0.1)), GOLD, 'own');
  }
  const bulb = [[0.62, -1.55], [0.8, -1.25], [0.8, -0.95], [0.6, -0.5], [0.24, -0.14], [0.13, 0], [0.24, 0.14], [0.6, 0.5], [0.8, 0.95], [0.8, 1.25], [0.62, 1.55]];
  // The sand has long since run to the bulb that is lowest now.
  put('glow', turned(bulb, 20), g.clone().multiply(at(0, 0, 0.12)), (p) => { const y = p.y - 29.3; return y > 0.45 ? [1, 0.5, 0.08] : y > -0.05 ? [0.95, 0.42, 0.06] : [0.8, 0.72, 0.52]; }, 'own');
}

// -------------------------------------------------------------------------------------------------------- the roof

const FELT: Colour = [1.1, 1.3, 1.25]; // what lies under the slates, seen where one is gone
const slate = (): Colour => { const k = rnd(2.9, 4.7), h = rnd(); return [k * mix(0.72, 1.15, h), k * mix(1.22, 1.1, h), k * 1.12]; };
/** Slates in overlapping rows over a surface S(s, t), t = 1 at the eaves; `keep` leaves out the ones that are gone. */
function slates(S: (s: number, t: number) => Vec, width: (t: number) => number, rows: number, keep: (s: number, t: number, gone: number) => boolean = () => true, size = 0.74, axis = V(0, 0, 0), edges = false) {
  for (let r = 0; r < rows; r++) {
    const c = max(1, Math.round(width((r + 0.5) / rows) / size));
    for (let i = 0; i <= c; i++) {
      const s0 = clamp((i - (r % 2) * 0.5) / c), s1 = clamp((i + 1 - (r % 2) * 0.5) / c - 0.035 / c), t0 = r / rows, t1 = min(1.03, (r + 1.18) / rows);
      if (s1 - s0 < 0.12 / c || !keep((s0 + s1) / 2, (t0 + t1) / 2, 0.035)) continue;
      const q = [S(s0, t0), S(s1, t0), S(s1, t1), S(s0, t1)];
      const n = q[1].clone().sub(q[0]).cross(q[3].clone().sub(q[0])).normalize();
      const x = q[3].x - axis.x, z = q[3].z - axis.z; if (n.dot(V(x, hypot(x, z) * 0.5, z)) < 0) n.negate();
      const lift = rnd(0.08, 0.17), low = q.map((p) => p.clone()), tone = slate();
      q[0].addScaledVector(n, 0.03); q[1].addScaledVector(n, 0.03); q[2].addScaledVector(n, lift + rnd(-0.03, 0.03)); q[3].addScaledVector(n, lift);
      const down = q[3].clone().sub(q[0]).normalize(), dark = mul(tone, 0.8);
      tri('slate', q[0], q[1], q[2], n, dark, dark, tone); tri('slate', q[0], q[2], q[3], n, dark, tone, tone);
      if (edges) { tri('slate', q[3], q[2], low[2], down, tone); tri('slate', q[3], low[2], low[3], down, tone); }
    }
  }
}
const timber = (k = 1) => (p: Vec) => mul([1.5, 1.32, 1.1], k * mix(0.75, 1.2, noise(p.x * 2, p.y * 2, p.z * 2)));

function roof() {
  // The great roof: it flares like a bell toward its eaves, and stands in the sand like the cup of a flower.
  const out = (t: number) => 0.2 + 4.6 * t ** 1.8, up = (t: number) => 45.2 - 7.7 * t ** 0.9;
  for (const w of ATTIC) {
    const H = (t: number) => w.H + out(t) * (SQRT2 - 1);
    const S = (s: number, t: number, lift = 0) => w.point(mix(-H(t), H(t), s), up(t) - lift * 0.5, out(t) + lift);
    const eave = (s: number) => 1.02 - 0.3 * noise(w.k * 5 + s * 3.2, 3) ** 1.5 - 0.22 * (noise(w.k * 9 + s * 9, 8) > 0.62 ? 1 : 0);
    const keep = (s: number, t: number, gone = 0) => up(t) < 43.6 && t < eave(s) && rnd() > gone + (t > eave(s) - 0.12 ? 0.3 : 0)
      && (w.k !== 0 || abs(mix(-H(t), H(t), s)) > 3.9 + 0.9 * noise(t * 6, s > 0.5 ? 4 : 9));
    slates(S, (t) => 2 * H(t), 12, keep, 0.92, undefined, true);
    for (let i = 0; i < 7; i++) for (let j = 2; j < 10; j++) {
      if (!keep((i + 0.5) / 7, (j + 2.2) / 10) || (w.k === 0 && i > 0 && i < 6)) continue;
      const q = [S(i / 7, j / 10, -0.1), S((i + 1) / 7, j / 10, -0.1), S((i + 1) / 7, (j + 1) / 10, -0.1), S(i / 7, (j + 1) / 10, -0.1)], c = mul([1.3, 1.1, 0.9], rnd(0.55, 0.85));
      for (const n of [w.out.clone().setY(0.4), w.out.clone().negate().setY(-0.4)]) { tri('beam', q[0], q[1], q[2], n, c); tri('beam', q[0], q[2], q[3], n, c); }
    }
    const count = Math.round((H(1) * 2) / 1.5);
    for (let i = 0; i <= count; i++) {
      const u = mix(-H(1) + 0.12, H(1) - 0.12, i / count), s1 = i / count;
      if (w.k === 0 && abs(u) < 4.6) continue;
      let t0 = 0.35; while (H(t0) < abs(u) && t0 < 1) t0 += 0.05;
      const t1 = min(1.06, eave(s1) + rnd(-0.02, 0.16)), p = (t: number) => w.point(u, up(t) + 0.12, out(t) - 0.3), steps = 2;
      if (t1 - t0 > 0.08) for (let j = 0; j < steps; j++) bar('beam', p(mix(t0, t1, j / steps)), p(mix(t0, t1, (j + 1) / steps)), 0.2, 0.24, timber(rnd(0.8, 1.1)), 0);
    }
  }
  // Where the hall grows wider than the shaft, a lean-to of the same slate; and the apse's.
  moulding('slate', ringOf(SHAFT), [[3.1, 12.35], [0, 15.3]], FELT);
  for (const [i, w] of SHAFT.entries()) {
    const e = HALL[i];
    slates((s, t) => w.point(mix(-w.H, w.H, s), 15.4).lerp(e.point(mix(-e.H - 0.5, e.H + 0.5, s), 12.35, 1.2), t), (t) => 2 * mix(w.H, e.H, t), 4, () => rnd() > 0.03, 0.95);
  }
  for (let i = 0; i < 5; i++) {
    const e = (j: number) => V(APSE[j][0] * 1.14, 7.5, j === 0 || j === 5 ? -10.6 : APSE[j][1] - 0.5), r = (j: number) => V(0, 10.4, j === 0 || j === 5 ? -10.6 : -16.9);
    const [a, b, c, d] = [r(i), r(i + 1), e(i), e(i + 1)];
    const under = [a, b, d, c].map((q) => q.clone().setY(q.y - 0.05)), n = V(c.x + d.x, 4, c.z + d.z + 27.5).normalize(); // out from the middle of the ridge
    tri('slate', under[0], under[1], under[2], n, FELT); tri('slate', under[0], under[2], under[3], n, FELT);
    slates((s, t) => a.clone().lerp(b, s).lerp(c.clone().lerp(d, s), t), (t) => mix(a.distanceTo(b), c.distanceTo(d), t), 5, () => rnd() > 0.03, 0.95);
  }
  // What broke off: slates and rafters standing in the sand, clear of the way in.
  for (let i = 0; i < 38; i++) {
    const a = rnd(PI * 2), r = rnd(10.5, 17), x = sin(a) * r, z = cos(a) * r;
    if (z > 0 && abs(x) < 3.4) continue;
    put('slate', block(rnd(0.5, 0.95), rnd(0.6, 1.1), 0.07, 0.015), at(x, 43 - rnd(-0.05, 0.3), z, rnd(6), rnd(-0.5, 0.5), rnd() < 0.5 ? rnd(-0.4, 0.4) : 1.57 + rnd(-0.15, 0.15)), slate(), 'face', 0.2);
  }
  for (const [a, r, l, lean] of [[0.62, 14.2, 3.4, 0.5], [0.95, 12.6, 2.2, -0.3], [-0.55, 13.6, 2.7, -0.55], [-1.0, 15, 3.6, 0.35], [2.2, 14, 3, 0.4], [-2.4, 13.5, 3.4, -0.4], [3.4, 15, 2.4, 0.3]]) {
    const p = V(sin(a) * r, 43.6, cos(a) * r); bar('beam', p, V(p.x + lean * l, 43.4 - l, p.z + lean * 0.7 * l), 0.26, 0.3, timber());
  }
}

// ------------------------------------------------------------------------------------------------------- the ways in

/** Light on stone near the way in, brighter where it faces the opening. */
const warmed = (p: Vec): Colour => { const k = 1 - smoothstep(1.8, 4.6, hypot(p.x, (p.y - 41.4) * 0.9)), c = honey(p); return [c[0] * (1 + 0.75 * k), c[1] * (1 + 0.4 * k), c[2] * (1 + 0.06 * k)]; };

function lantern(x: number, n: number, z: number) {
  const m = at(x, n, z, 0, PI), dark = mul(GOLD, 0.7), post = (a: number, y: number) => V(x + sin(a) * 0.24, y, z + cos(a) * 0.24);
  put('gold', turned([[0, 0.28], [0.31, 0.28], [0.34, 0.33], [0.22, 0.42], [0.07, 0.56], [0.04, 0.78], [0, 0.8]], 14), m, dark, 'own');
  put('gold', turned([[0, -0.4], [0.08, -0.39], [0.3, -0.29], [0.3, -0.21], [0, -0.21]], 14), m, dark, 'own');
  put('glow', turned([[0.17, -0.22], [0.22, -0.05], [0.22, 0.14], [0.17, 0.29]], 12), m, [1.05, 0.46, 0.07], 'own');
  for (let i = 0; i < 4; i++) bar('gold', post(i * PI / 2 + 0.4, n - 0.3), post(i * PI / 2 + 0.4, n + 0.23), 0.04, 0.04, dark, 0);
  bar('gold', V(x, n - 1.5, z), V(x, n - 0.7, z), 0.04, 0.04, dark, 0);
  halo(V(x, n, z + 0.05), 1.5, 1.5, V(0, 0, 1), [0.3, 0.14, 0.035]);
}
/** Light in the air or on the ground, seen from its front only: bright in the middle, nothing at its edge. */
function halo(mid: Vec, w: number, h: number, n: Vec, c: Colour) {
  const u = abs(n.y) > 0.5 ? V(1, 0, 0) : V(n.z, 0, -n.x), v = n.clone().cross(u), at2 = (i: number, r: number) => mid.clone().addScaledVector(u, cos((i * PI) / 12) * w * r).addScaledVector(v, sin((i * PI) / 12) * h * r);
  const rings = [[0, 1], [0.25, 0.68], [0.55, 0.24], [1, 0]];
  for (let j = 0; j < 3; j++) for (let i = 0; i < 24; i++) {
    const [r0, a] = rings[j], [r1, b] = rings[j + 1];
    tri('spill', at2(i, r0), at2(i, r1), at2(i + 1, r1), n, mul(c, a), mul(c, b), mul(c, b));
    if (j) tri('spill', at2(i, r0), at2(i + 1, r1), at2(i + 1, r0), n, mul(c, a), mul(c, b), mul(c, a));
  }
}

/** The blocks that lie in the sand before the way in: x, z and how big. */
const FALLEN = [[3.9, 12.6, 1], [-4.4, 11.9, 1.3], [-3.7, 14.1, 0.7], [5.2, 14.4, 0.8], [4.4, 16.4, 0.5]];
function entry() {
  // The passage through the broken wall, lined a hand's breadth inside the stone cells so none of them shows.
  for (const s of [-1, 1]) {
    put('rough', wallPanel(-1.35, 1.35, 39, 43, 0.7), at(s * 1.98, 0, 7.3, -s * PI / 2), (p) => mul([2.1, 1.45, 0.85], mix(1.15, 0.7, (p.z - 6) / 2.7)));
    let n = 43.2;
    for (let i = 0; i < 7; i++) {
      const h = rnd(0.55, 0.85), w = rnd(0.9, 1.7), x = 2.12 + (i % 2) * 0.18 + rnd(0.1), l = rnd(0.8, 1.15);
      put('trim', block(w, h - 0.03, l, 0.07, 0.05), at(s * (x + w / 2), n - h / 2, 8.45 + rnd(-0.08, 0.22), rnd(-0.05, 0.05), rnd(-0.05, 0.05)), (p) => mul(warmed(p), 0.62));
      n -= h;
    }
  }
  put('rough', wallPanel(-2, 2, -1.35, 1.35, 0.7), at(0, 39.02, 7.3, 0, 0, -PI / 2), [1.7, 1.15, 0.65]);
  for (const [u0, u1, n0, n1] of [[-3, -1.98, 38.4, 43.2], [1.98, 3, 38.4, 43.2], [-1.98, 1.98, 38.4, 39.02]]) put('rough', wallPanel(u0, u1, n0, n1, 1), at(0, 0, 8.07), warmed);
  for (let i = 0; i < 6; i++) {
    const w = 0.92, h = [0.5, 0.95, 0.62, 0.8, 1.0, 0.55][i];
    put('trim', block(w, h, rnd(0.85, 1.2), 0.07, 0.06), at(-2.35 + i * 0.94, 38.92 - h / 2 + [0.02, 0, -0.1, -0.06, 0, 0.03][i], 8.5 + rnd(-0.05, 0.2), 0, rnd(-0.08, 0.08)), (p) => mul(warmed(p), 0.62));
  }
  put('floor', wallPanel(-2.05, 2.05, -1.75, 1.75, 1), at(0, 42.965, 7.7, 0, 0, PI / 2), (p) => mul([1.5, 1.2, 0.85], mix(1.1, 0.75, (p.z - 6) / 3.4)));
  // Two great beams lean on the wall, a third lies across them.
  for (const s of [-1, 1]) bar('beam', V(s * 3.5, 43.5, 11.3 + s * 0.4), V(s * 2.75, 37.2 + s * 0.25, 8.95), 0.42, 0.48, (p) => mul(timber()(p), 1.25), 0.05);
  bar('beam', V(-4.6, 38.0, 10.15), V(4.5, 38.4, 10.0), 0.4, 0.36, (p) => mul(timber()(p), 1.2), 0.05);
  for (const s of [-1, 1]) lantern(s * 3.95, 39.75 + (s > 0 ? 0.3 : 0), 10.1);
  halo(V(0, 42.93, 9.6), 4.6, 6.4, V(0, -1, 0), [0.14, 0.07, 0.018]);
  halo(V(0, 41, 7.2), 3, 2.6, V(0, 0, 1), [0.36, 0.18, 0.05]);
  for (const [x, z, k] of FALLEN) put('trim', block(1.1 * k, 0.8 * k, 0.85 * k, 0.08, 0.08), at(x, 43 - 0.18 * k, z, rnd(3), rnd(-0.3, 0.3), rnd(-0.3, 0.3)), [0.98, 0.86, 0.66]);
}

function porch() {
  const front = HALL[0].D;
  for (const s of [-1, 1]) {
    for (const [x, r, w] of [[2.5, 0.27, 0.62], [3.15, 0.31, 0.4]]) {
      put('trim', turned([[r * 1.5, 0], [r * 1.5, 0.3], [r * 1.2, 0.5], [r, 0.62], [r, 4], [r * 1.2, 4.1], [r * 1.05, 4.2], [r * 1.6, 4.75], [r * 1.6, 5]], 13), at(s * x, 0, front + w), pale, 'own');
    }
    put('trim', block(1.0, 5.1, 0.8, 0.08), at(s * 3.95, 2.5, front + 0.3), pale);
    put('trim', block(0.6, 5.1, 0.7, 0.05), at(s * 2.28, 2.5, front), pale);
    put('trim', wallPanel(-1, 1, 0, 5, 1), at(s * 1.985, 0, 10.7, -s * PI / 2), pale);
    // A great scroll carries the slab at each side.
    const side = []; for (let i = 0; i <= 8; i++) { const a = (i * PI) / 16; side.push([4.1 * (1 - sin(a)), 3.4 * (1 - cos(a))]); }
    const g = new THREE.ExtrudeGeometry(new THREE.Shape([[0, 0], ...side.slice(0, -1).map(([z, y]) => [z, y + 0.35]), [0, 3.9]].map((q) => new THREE.Vector2(...q))), { depth: 0.5, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 1 });
    put('trim', g, at(s * 3.95 + 0.25, 6.1, front, -PI / 2), pale);
  }
  // Over it the arch, with the sun the tower was built to count.
  const sill = HALL[0].m.clone().multiply(at(0, 6.3, 0, 0, 0, PI / 2));
  for (const [r0, r1, w] of [[2.75, 3.3, 0.55], [2.3, 2.8, 0.38]]) put('trim', turned([[r1, 0], [r1, w - 0.06], [r1 - 0.06, w], [r0 + 0.06, w], [r0, w - 0.08], [r0, 0.1]], 24, PI / 2, PI), sill, pale, 'own');
  put('trim', turned([[2.35, 0.12], [0, 0.16]], 24, PI / 2, PI), sill, [0.08, 0.36, 0.95], 'own');
  put('gold', turned([[0.75, 0.1], [0.75, 0.3], [0.6, 0.42], [0, 0.48]], 24, PI / 2, PI), sill, GOLD, 'own');
  for (let i = 0; i < 9; i++) { const a = -PI / 2 + ((i + 0.5) * PI) / 9; put('gold', stud(0.14, 0.95 - (i % 2) * 0.3, 0.18, 0.04), HALL[0].m.clone().multiply(at(sin(a) * (1.45 - (i % 2) * 0.12), 6.3 + cos(a) * (1.45 - (i % 2) * 0.12), 0.12, 0, -a)), GOLD); }
  // The slab, its walked face (n = 5) paved, and what is left of its balustrade.
  put('trim', block(8.44, 1.2, 4.9, 0.1), at(0, 5.61, 13.8), pale);
  put('trim', block(8.0, 0.4, 4.5, 0.12), at(0, 6.35, 13.6), pale);
  put('floor', wallPanel(-4.1, 4.1, -3.2, 3.2, 1), at(0, 4.975, 12.9, 0, 0, PI / 2), (p) => mul([1.15, 1.05, 0.92], mix(0.85, 1.1, noise(p.x, p.z))));
  const baluster = (x: number, z: number, h = 0.66) => put('trim', turned([[0.13, 0], [0.07, 0.09], [0.12, 0.2], [0.12, 0.29], [0.065, 0.5], [0.11, 0.6], [0.11, 0.66]].filter((q) => q[1] <= h + 0.01), 8), at(x, 4.97, z, 0, PI), pale, 'own');
  const rail = (a: Vec, b: Vec) => bar('trim', a, b, 0.3, 0.17, pale, 0.04);
  for (const [x, z] of [[-3.95, 15.95], [3.95, 15.95], [-1.72, 15.95], [1.72, 15.95], [-3.95, 12.5], [3.95, 12.5]]) {
    put('trim', block(0.38, 1.0, 0.38, 0.05), at(x, 4.5, z), pale);
    put('trim', turned([[0.13, 0], [0.09, 0.06], [0.16, 0.12], [0.2, 0.23], [0.16, 0.34], [0.09, 0.4], [0, 0.42]], 10), at(x, 4.0, z, 0, PI), pale, 'own');
  }
  for (let i = 0; i < 7; i++) { const z = 12.95 + i * 0.43; baluster(3.95, z); if (i < 3 || i > 5) baluster(-3.95, z, i === 2 ? 0.28 : 0.66); }
  for (let i = 0; i < 4; i++) { const x = 2.15 + i * 0.44; baluster(-x, 15.95); if (i !== 1) baluster(x, 15.95, i === 0 ? 0.3 : 0.66); }
  rail(V(3.95, 4.24, 12.6), V(3.95, 4.24, 15.85)); rail(V(-3.95, 4.24, 12.6), V(-3.95, 4.24, 13.9));
  rail(V(-1.8, 4.24, 15.95), V(-3.85, 4.24, 15.95)); rail(V(3.85, 4.24, 15.95), V(2.75, 4.24, 15.95));
  rail(V(-3.4, 4.88, 14.5), V(-3.0, 4.88, 15.4));
}

// --------------------------------------------------------------------------------------------------------- the hill

const rim = (a: number) => 22.3 + 1.7 * (noise(sin(a) * 2.2 + 3, cos(a) * 2.2 + 3) * 2 - 1) + 0.5 * sin(a * 9) + 1.6 * smoothstep(0.4, 1, -cos(a));
const lawn = (x: number, z: number) => { const r = hypot(x, z); return -0.55 * smoothstep(12.5, 19, r) * noise(x * 0.22 + 8, z * 0.22) - 0.03; };
const rockTone = (p: Vec): Colour => { const k = mix(2.4, 5.6, noise(p.x * 0.12, p.y * 1.3 + p.x * 0.05, p.z * 0.12)) * mix(0.5, 1.25, clamp((-p.y - 3) / 6)); return [k * 1.02, k * 1.0, k * 0.9]; };
const earthTone = (p: Vec) => mul([1.35, 1.12, 0.9], mix(0.75, 1.2, noise(p.x * 0.6, p.y, p.z * 0.6)));
const grassTone = (p: Vec) => { const k = noise(p.x * 0.3, p.z * 0.3, 2), j = noise(p.x * 1.1, p.z * 1.1, 6); return mul([mix(1.0, 1.75, k), mix(1.15, 1.5, k), mix(0.7, 0.9, j)], mix(0.9, 1.12, j)); };

function lump(r: number, detail: number, squash = 1, rough = 0.35) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, o = rnd(100);
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  for (let i = 0; i < p.count; i++) {
    A.fromBufferAttribute(p, i); const k = r * (1 - rough / 2 + rough * noise(A.x * 1.7 + o, A.y * 1.7, A.z * 1.7) + rough * 0.4 * abs(noise(A.x * 4 + o, A.y * 4, A.z * 4) - 0.5));
    p.setXYZ(i, A.x * k, A.y * k * squash, A.z * k);
  }
  const soft = mergeVertices(g, 1e-3); soft.computeVertexNormals();
  return soft;
}

function hill() {
  type Ground = 'grass' | 'earth' | 'rock';
  /** Where the ground is at an angle, [out, n], its rim `R` metres out there. */
  type Edge = (a: number, R: number) => [out: number, n: number];
  const TURNS = 84, rows: { kind: Ground; at: Edge }[] = [];
  const row = (kind: Ground, f: Edge) => rows.push({ kind, at: f });
  for (let i = 0; i <= 8; i++) row('grass', (a, R) => { const r = mix(10.4, R - 0.2, i / 8); return [r, lawn(sin(a) * r, cos(a) * r)]; });
  row('grass', (a, R) => [R + 0.12, -0.75 - 0.2 * noise(a * 9)]);
  row('grass', (a, R) => [R - 0.05, -1.15 - 0.5 * noise(a * 14, 3)]);
  row('earth', (a, R) => [R - 0.45, -1.3 - 0.4 * noise(a * 11, 5)]);
  row('earth', (a, R) => [R - 0.7 - 0.7 * noise(a * 12, 7), -2.1 - 0.4 * noise(a * 7, 5)]);
  row('earth', (a, R) => [R - 0.9 - 0.9 * noise(a * 9, 2), -2.9 - 0.5 * noise(a * 13, 5)]);
  for (let i = 0; i <= 10; i++) row('rock', (a, R) => {
    const q = 1 - i / 10, r = i === 0 ? R - 0.8 - 1.5 * noise(a * 9, 1) : (R - 1.7) * q ** 0.9, x = sin(a) * r, z = cos(a) * r;
    const ridge = (f: number, o: number) => 1 - abs(noise(x * f + o, z * f + o) * 2 - 1);
    return [r, i === 0 ? -3.3 - noise(a * 9, 2) : -3 - 3.2 * (1 - q ** 3) - (3.4 * ridge(0.2, 20) ** 3 + 1.9 * ridge(0.55, 50) ** 2) * smoothstep(-0.05, 0.2, 1 - q) + 1.2 * noise(x * 0.4, z * 0.4)];
  });
  const pos: number[] = [], idx: Record<Ground, number[]> = { grass: [], earth: [], rock: [] };
  for (const r of rows) for (let i = 0; i < TURNS; i++) { const a = (i / TURNS) * PI * 2, [d, n] = r.at(a, rim(a)); pos.push(sin(a) * d, n, cos(a) * d); }
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < TURNS; i++) {
    const p = j * TURNS + i, q = j * TURNS + ((i + 1) % TURNS);
    idx[rows[j + 1].kind].push(p, p + TURNS, q + TURNS, p, q + TURNS, q);
  }
  const g = soup(pos);
  g.setIndex([...idx.grass, ...idx.earth, ...idx.rock]); g.computeVertexNormals();
  for (const [kind, tone] of [['grass', grassTone], ['earth', earthTone], ['rock', rockTone]] as const) { const part = g.clone(); part.setIndex(idx[kind]); put(kind, part, null, tone, 'lump'); }
  // Teeth of the bedrock it was torn from, a few great and many small, and the pieces that came away and never fell.
  for (let i = 0; i < 26; i++) {
    const great = i < 7, a = i * 2.4 + (great ? 0.6 : 0), r = great ? 4 + i * 2.1 : rnd(3, 19), h = great ? rnd(4.2, 5.6) * mix(1.1, 0.85, r / 18) : rnd(2.4, 4), b = great ? rnd(2.2, 3) : rnd(0.9, 1.5);
    const g2 = turned([[b, 0], [b * 0.82, 0.28 * h], [b * 0.5, 0.55 * h], [b * 0.3, 0.8 * h], [0.04, h]], great ? 9 : 6), p = g2.attributes.position;
    for (let j = 0; j < p.count; j++) { const k = mix(0.5, 1.45, noise(p.getX(j) * 0.9 + i * 9, p.getY(j) * 0.6, p.getZ(j) * 0.9)); p.setXYZ(j, p.getX(j) * k + p.getY(j) * 0.2 * sin(i * 2), p.getY(j) * mix(0.85, 1.1, k - 0.4), p.getZ(j) * k + p.getY(j) * 0.16 * cos(i * 3)); }
    g2.deleteAttribute('normal'); put('rock', g2, at(sin(a) * r, -3.9 - 1.8 * (1 - r / 20), cos(a) * r, rnd(6), PI), rockTone, 'lump');
  }
  for (let i = 0; i < 11; i++) {
    const a = i * 0.571 + rnd(0.3), r = rim(a) + rnd(1.6, 4.6), s = rnd(0.45, 1.5), n = rnd(-6.5, -0.5);
    put('rock', lump(s, s > 0.8 ? 2 : 1, 0.8, 0.8), at(sin(a) * r, n, cos(a) * r, rnd(6)), rockTone, 'lump');
    if (s > 0.9) put('grass', lump(s * 0.92, 1, 0.35, 0.3), at(sin(a) * r, n + s * 0.52, cos(a) * r), grassTone, 'lump');
  }
}

// ------------------------------------------------------------------------------------------------------ what grows

const GREENS: Colour[] = [[0.12, 0.3, 0.05], [0.2, 0.42, 0.07], [0.3, 0.52, 0.09], [0.09, 0.24, 0.06]], PINKS: Colour[] = [[0.95, 0.12, 0.42], [1, 0.32, 0.6], [1, 0.8, 0.88]];
/** A folded leaf: `n` the way its face looks, `dir` the way its tip points. */
function leaf(p: Vec, n: Vec, dir: Vec, size: number, c: Colour) {
  const side = dir.clone().cross(n).normalize().multiplyScalar(size * 0.42), tip = p.clone().addScaledVector(dir, size), mid = p.clone().addScaledVector(dir, size * 0.42).addScaledVector(n, size * 0.14);
  const l = mid.clone().add(side), r = mid.clone().sub(side), k = mul(c, 0.72);
  tri('leaf', p, l, tip, n.clone().addScaledVector(side, 0.8).normalize(), k, c, c); tri('leaf', p, r, tip, n.clone().addScaledVector(side, -0.8).normalize(), k, c, c);
}
function flower(p: Vec, n: Vec, size: number, c: Colour) {
  const u = n.clone().cross(abs(n.y) > 0.8 ? V(1, 0, 0) : UP).normalize(), v = n.clone().cross(u), q = (i: number) => p.clone().addScaledVector(u, cos(i * 1.2566) * size).addScaledVector(v, sin(i * 1.2566) * size);
  for (let i = 0; i < 5; i++) tri('leaf', p.clone().addScaledVector(n, size * 0.3), q(i), q(i + 0.9), n, [1.0, 0.7, 0.15], c, mul(c, 0.85));
}
/** A strand that has hung its own weight's way for a hundred years, down a wall or through the air. */
function strand(p: Vec, out: Vec, long: number, { size = 0.27, flowers = 0.1, step = 0.22, sway = 0.12 } = {}) {
  const side = V(out.z, 0, -out.x), o = rnd(50), tone = rnd(0.85, 1.25), petals = pick(PINKS);
  const line = (s: number) => { const q = p.clone(); q.y += s; return q.addScaledVector(side, sin(s * 0.8 + o) * sway * (1 + s * 0.12)); };
  for (let s = 0; s < long; s += 0.8) {
    const [a, b] = [line(s), line(min(long, s + 0.8))], w = side.clone().multiplyScalar(0.022), c: Colour = [0.16, 0.2, 0.05];
    tri('leaf', a.clone().add(w), a.clone().sub(w), b.clone().sub(w), out, c); tri('leaf', a.clone().add(w), b.clone().sub(w), b.clone().add(w), out, c);
  }
  for (let s = 0; s < long; s += step) {
    const q = line(s).addScaledVector(side, rnd(-0.13, 0.13)).addScaledVector(out, rnd(0.01, 0.12));
    const n = out.clone().addScaledVector(side, rnd(-0.7, 0.7)).setY(rnd(-0.6, 0.1)).normalize(), taper = mix(1, 0.55, s / long);
    leaf(q, n, V(0, 1, 0).addScaledVector(side, rnd(-0.9, 0.9)).addScaledVector(out, 0.25).normalize(), size * rnd(0.7, 1.25) * taper, mul(pick(GREENS), tone));
    if (rnd() < flowers) flower(q.addScaledVector(out, 0.12), n, size * rnd(0.32, 0.5), petals);
  }
}
/** A round crown: a soft body with leaves standing off it, lit as one shape. */
function crown(c: Vec, r: number, leaves: number, tone: Colour, petals: Colour | null = null) {
  put('leaf', lump(r * 0.84, 1, 0.9, 0.3), at(c.x, c.y, c.z), (p, n) => mul(tone, mix(0.24, 0.6, noise(p.x * 4, p.y * 4, p.z * 4)) * mix(1.2, 0.7, n.y * 0.5 + 0.5)));
  for (let i = 0; i < leaves; i++) {
    const y = 1 - (2 * (i + 0.5)) / leaves, a = i * 2.39996, k = Math.sqrt(1 - y * y), n = V(cos(a) * k, y, sin(a) * k), p = c.clone().addScaledVector(V(n.x, n.y * 0.88, n.z), r * rnd(0.76, 1.04));
    if (petals && rnd() < 0.16) flower(p.addScaledVector(n, 0.1), n, rnd(0.09, 0.15), petals);
    else leaf(p, n, V(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).addScaledVector(n, 0.35).normalize(), rnd(0.32, 0.54) * min(1, 0.45 + r * 0.4), mul(tone, rnd(0.75, 1.45)));
  }
}

function garden() {
  // Down the walls from every ledge, and off the rim of the hill into the air.
  for (const [walls, n, count, long, w] of [[HALL, 1.2, 18, [2.5, 8], 0.1], [HALL, 12.3, 16, [2, 6.5], 1.3], [SHAFT, 15.2, 24, [3, 9], 0.15], [SHAFT, 23.7, 15, [2, 8], 0.12], [SHAFT, 36.4, 8, [1, 2.6], 0.8]] as const) {
    for (let i = 0; i < count; i++) {
      const f = pick(walls), edge = rnd() < 0.72, u = edge ? (rnd() < 0.5 ? -1 : 1) * (f.H - rnd(0.1, 1.5)) : rnd(-f.H, f.H);
      if ((f.k === 0 && abs(u) < 4.2) || (f.k === 4 && walls === HALL)) continue;
      strand(f.point(u, n, w), f.out, rnd(...long), { flowers: i % 3 ? 0.04 : 0.24 });
    }
  }
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) strand(V(s * rnd(2.7, 4.6), 37.2, 9.3 + rnd(0.3)), V(0, 0, 1), rnd(1.2, 4.4), { size: 0.24, flowers: 0.16, step: 0.13 });
  for (let i = 0; i < 64; i++) {
    const a = i * 0.0982 + rnd(0.07), r = rim(a) + 0.1, o = V(sin(a), 0, cos(a));
    if (rnd() < 0.62) strand(V(o.x * r, -0.9, o.z * r), o, rnd(1.5, 7.5) * rnd(0.6, 1), { size: 0.38, flowers: i % 4 ? 0.02 : 0.2, step: 0.25, sway: 0.2 });
    if (i % 2) continue;
    // Roots, torn out of the earth and long since drooped over the edge.
    const pts = [V(o.x * (r - 1.6), -1.9 - rnd(0.6), o.z * (r - 1.6))], side = V(o.z, 0, -o.x), bend = rnd(-1.4, 1.4), reach = rnd(0.7, 2.2), drop = rnd(1, 5.5);
    for (let j = 1; j <= 5; j++) pts.push(V(o.x * (r - 0.9 + reach * sin(j * 0.36)), -2 - 0.8 * sin(j * 0.9) + drop * (j / 5) ** 2, o.z * (r - 0.9 + reach * sin(j * 0.36))).addScaledVector(side, bend * (j / 5) + rnd(-0.15, 0.15)));
    const w = rnd(0.07, 0.19), g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 7, 1, 4), c = new THREE.CatmullRomCurve3(pts), q = g.attributes.position;
    for (let j = 0; j < q.count; j++) { const t = floor(j / 5) / 7, m = c.getPointAt(t); A.fromBufferAttribute(q, j).sub(m).multiplyScalar(w * (1.05 - t)).add(m); q.setXYZ(j, A.x, A.y, A.z); }
    put('beam', g, null, timber(rnd(0.9, 1.3)), 'lump');
  }
  // The lawn: the door's path, trees, bushes, tufts and flowers, all growing the way they always did.
  const lane = (t: number) => V(1.6 * sin(t * 2.6) * t, 0, mix(12.4, 21.6, t));
  for (let i = 0; i < 9; i++) {
    const p = lane(i / 8.2), w = mix(0.66, 0.42, i / 8) * rnd(0.85, 1.15);
    put('trim', turned([[w * 0.98, -0.1], [w, 0.02], [w * 0.88, 0.1], [0, 0.11]], 8), at(p.x + rnd(-0.18, 0.18), lawn(p.x, p.z), p.z, rnd(6)), mul([1.2, 1.15, 1.05], rnd(0.8, 1.05)));
  }
  for (const [x, z, h, r] of [[13.6, 9.6, 2.2, 1.7], [-14.6, 8.2, 2.7, 2.0], [16.2, -4.2, 2.0, 1.5], [-17.2, -5.2, 2.3, 1.7], [10.2, -15.8, 2.6, 1.9], [-10.6, -15.2, 2.0, 1.5], [8.6, 16.6, 1.5, 1.15]]) {
    const n = lawn(x, z), tone = pick<Colour>([[0.24, 0.5, 0.08], [0.36, 0.56, 0.09], [0.17, 0.42, 0.09]]);
    put('beam', turned([[0.42, -0.1], [0.24, 0.35], [0.17, h * 0.7], [0.12, h + 0.5]], 9), at(x, n, z, rnd(6), rnd(-0.07, 0.07)), timber(1.1), 'own');
    crown(V(x, n + h + r * 0.55, z), r, 170, tone);
    for (let i = 0; i < 2; i++) { const a = rnd(3) + i * PI; crown(V(x + sin(a) * r * 0.75, n + h + r * rnd(0.25, 0.75), z + cos(a) * r * 0.75), r * rnd(0.55, 0.7), 56, mul(tone, rnd(0.85, 1.2))); }
  }
  for (let i = 0; i < 11; i++) {
    const a = 0.5 + i * 0.55, r = i % 3 ? rnd(12.9, 14) : rnd(17, 20.5), x = sin(a) * r, z = cos(a) * r, s = rnd(0.5, 0.95);
    if (abs(x) < 5.4 && abs(z) > 10) continue;
    crown(V(x, lawn(x, z) + s * 0.55, z), s, 44, pick<Colour>([[0.24, 0.5, 0.08], [0.3, 0.55, 0.1]]), i % 2 ? pick(PINKS) : null);
  }
  // Its grass has grown long, and hangs: thickest and longest at the rim, where the sun gets in under it.
  for (let i = 0; i < 2600; i++) {
    const a = i < 170 ? rnd(-0.75, 0.75) : rnd(PI * 2), r = i % 3 ? Math.sqrt(rnd(12.3 ** 2, 23 ** 2)) : rim(a) - rnd(0.5, 2.6), x = sin(a) * r, z = cos(a) * r;
    if (r > rim(a) - 0.5 || (z > 0 && abs(x - lane(clamp((z - 12.4) / 9.2)).x) < 1.1) || (abs(x) < 5.2 && z < -10 && z > -20)) continue;
    const n = lawn(x, z), sun = smoothstep(12, 21.5, r), c = mul(pick<Colour>([[0.2, 0.4, 0.05], [0.34, 0.5, 0.08], [0.13, 0.31, 0.045]]), rnd(0.75, 1.2) * mix(0.42, 1, sun)), k = rnd(0.8, 1.5) * mix(0.8, 1.35, sun), bloom = i % 24 === 0;
    for (let j = 0; j < 4; j++) {
      const b = rnd(6.28), d = V(sin(b), 0, cos(b)), p = V(x + d.x * rnd(0.05, 0.4), n - 0.04, z + d.z * rnd(0.05, 0.4)), w = V(d.z, 0, -d.x).multiplyScalar(0.07 * k);
      tri('leaf', p.clone().add(w), p.clone().sub(w), p.clone().addScaledVector(d, 0.2 * k).setY(n + rnd(0.3, 0.62) * k), d.clone().setY(0.9).normalize(), mul(c, 0.55), mul(c, 0.55), c);
    }
    if (bloom) flower(V(x, n + 0.45 * k, z), V(rnd(-0.5, 0.5), 1, rnd(-0.5, 0.5)).normalize(), rnd(0.12, 0.2), pick<Colour>([[1.4, 1.35, 1.2], [1.5, 1.05, 0.2], [1.4, 0.25, 0.5], [0.8, 0.6, 1.5]]));
  }
}

// ------------------------------------------------------------------------------------------------------------------

function dress(name: Stuff): THREE.Material {
  switch (name) {
    case 'glow': return plain('outside-glow', () => new THREE.MeshBasicMaterial({ vertexColors: true }));
    case 'leaf': return plain('outside-leaf', looks.leaves);
    case 'wall': return plain('outside-wall', () => looks.oldWalls(picture('trim', 'color'), picture('rock', 'normal')));
    case 'trim': return plain('outside-trim', () => looks.oldTrims(picture('rock', 'normal')));
    case 'slate': return plain('outside-slate', () => looks.slates(picture('rock', 'normal')));
    case 'grass': return plain('outside-turf', () => looks.turf(picture('grass', 'color'), picture('grass', 'normal')));
    case 'spill': return plain('outside-spill', () => new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    default: return surface(name, { vertexColors: true });
  }
}

/** The whole outside's shapes, one a material. */
export function outsideClay(): Record<string, Clay> {
  begin();
  stonework(); emblem(); roof(); entry(); porch(); hill(); garden();
  return Object.fromEntries([...finish()].map(([name, b]) => [name, clay({ position: [b.pos, 3], normal: [b.nor, 3], uv: [b.uv, 2], color: [b.col, 3] })]));
}
export function buildOutside(made: Record<string, Clay> = outsideClay()): THREE.Group {
  const group = new THREE.Group();
  group.name = 'tower-outside';
  for (const [name, c] of Object.entries(made) as [Stuff, Clay][]) {
    const mesh = new THREE.Mesh(shaped(c), dress(name));
    const lit = name !== 'glow' && name !== 'spill';
    mesh.name = `tower-outside-${name}`; mesh.castShadow = lit; mesh.receiveShadow = lit;
    if (name === 'spill') mesh.renderOrder = 4;
    group.add(mesh);
  }
  return group;
}

const skirt = ATTIC.filter((w) => w.k !== 0).map((w): Solid => { const p = w.point(0, 40.4, 1.7); return { half: [w.H + 0.6, 2.4, 1.1], at: [p.x, p.y, p.z], turnY: w.a }; });
/** What a flying player can land on or bump that the stone cells do not hold, in the tower's own frame. */
export const outsideSolids: readonly Solid[] = [
  ...[0, 1, 2, 3].map((i): Solid => ({ half: [20.6, 3.5, 8.6], at: [0, -3.5, 0], turnY: (i * PI) / 4 })),
  ...skirt,
  ...TURRETS.map((k): Solid => { const w = HALL[k], c = w.point(-w.H, 7.3, 0.3).addScaledVector(w.side, -0.3); return { half: [1.4, 4.3, 1.4], at: [c.x, c.y, c.z], turnY: w.a }; }),
  { half: [1.2, 2.4, 1.1], at: [-5, 40.4, 10.2] }, { half: [1.2, 2.4, 1.1], at: [5, 40.4, 10.2] },
  { half: [0.18, 0.5, 1.95], at: [3.95, 4.5, 14.1] }, { half: [0.18, 0.5, 1.95], at: [-3.95, 4.5, 14.1] },
  { half: [1.2, 0.5, 0.18], at: [2.8, 4.5, 15.95] }, { half: [1.2, 0.5, 0.18], at: [-2.8, 4.5, 15.95] },
  // Either side of the front door two columns and a pier; before the way in a leaning beam and the blocks that a step does not clear.
  ...[-1, 1].flatMap((s): Solid[] => [{ half: [1.17, 2.5, 0.53], at: [s * 3.28, 2.5, 11.93] }, { half: [0.36, 1.25, 0.7], at: [s * 3.35, 41.75, 10.65] }]),
  ...FALLEN.filter(([, , k]) => k > 0.6).map(([x, z, k]): Solid => ({ half: [0.48 * k, 0.4 * k, 0.48 * k], at: [x, 43 - 0.18 * k, z] })),
];
