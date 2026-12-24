// furniture.ts: what stands in the Upside-Down Tower's rooms, shaped with the kit (kit.ts).
//
// Each piece is built in a wall's frame: x along the wall, y up from the room's own floor, z out into the room. All of it is
// fixed where it stands, so in the copy found on its head it hangs over the player.
import * as THREE from 'three';
import {
  along, arch, archPath, ball, block, board, circle, from, mesher, morph, pave, ribbon, rod, roundPath, slab, soft, steps, stud, sweep, tube, turned, wood,
} from './kit.ts';
import type { Mesher, Place, Point, Put, Shape, Stuff } from './kit.ts';
import type { V2, V3 } from './shapes.ts';
import { TAU } from '../../utils/maths.ts';

export const SKY = '#5FB4EA', GOLD_THREAD = '#F0B63C', CREAM = '#FFF0D2', IRON = '#5A5A62', COPPER = '#D8854A', BRICK = '#C65B41';

// ---------------------------------------------------------------------------------------------- lights and windows

const HOT: V3 = [1.5, 1.08, 0.46], AMBER: V3 = [1.12, 0.46, 0.07], BLUE: V3 = [0.16, 0.55, 1.05], ROSE: V3 = [1.05, 0.24, 0.1];
const mix = (a: V3, b: V3, t: number, k = 1): V3 => { const at = (j: 0 | 1 | 2) => (a[j] + (b[j] - a[j]) * t) * k; return [at(0), at(1), at(2)]; };
const FRAME = [[0.26, 0], [0.26, 0.1], [0.14, 0.16], [0, 0.13], [0, 0.01]];
export const flame = (put: Put, x: number, y: number, z: number, s = 1) => put('glow', turned([[0.012, 0], [0.03, 0.04], [0, 0.13]], 5), [x, y, z, 0, 0, 0, s], '#FFD27A');

/** A round-headed window of leaded glass that glows, its sill at y = 0: honey in the middle, deep amber round it, and a
 *  string of blue lozenges up its midline. */
export function windowArch(put: Put, w: number, h: number): void {
  const n = w > 1 ? 5 : 3, xs = steps(-w / 2, w / 2, w / n), ys = steps(0, h, Math.max(0.4, h / 9)), out = arch(w, h, 10), r = put.rand;
  const pane = Array.from({ length: 400 }, () => r()), m = ys.length - 1;
  put('glow', pave(out, xs, ys, null, (x, y, i, j) => {
    const rim = i === 1 || i === n || j === 1 || y > h - 0.02, near = Math.max(0, 1 - Math.hypot(x / w, (y / h - 0.5) * 0.9) * 1.5);
    return mix(AMBER, HOT, rim ? near * 0.3 : 0.25 + near * 0.75, (rim ? 0.8 : 0.92) + pane[(i * 17 + j) % 400] * 0.16);
  }), [0, 0, 0.02]);
  const a = w / n, gem = Array.from({ length: Math.floor((m - 1) / 2) }, (_, k) => ys[2 + 2 * k]).filter((y) => y < h - w * 0.4);
  for (const y of gem) {
    put('iron', slab([[0, -a * 0.72], [a * 0.62, 0], [0, a * 0.72], [-a * 0.62, 0]], 0.001), [0, y, 0.037], IRON);
    put('glow', slab([[0, -a * 0.6], [a * 0.5, 0], [0, a * 0.6], [-a * 0.5, 0]], 0.001), [0, y, 0.041], BLUE);
  }
  for (const x of xs.slice(1, -1)) put('iron', pave(out, [x - 0.014, x + 0.014], [0, h]), [0, 0, 0.035], IRON);
  for (const y of ys.slice(1, -1)) put('iron', pave(out, [-w / 2, w / 2], [y - 0.014, y + 0.014]), [0, 0, 0.034], IRON);
  put('trim', sweep(FRAME, along(archPath(w, h, 10, -0.05))));
  put('trim', slab([[-w / 2 - 0.33, -0.14], [w / 2 + 0.33, -0.14], [w / 2 + 0.33, 0], [-w / 2 - 0.33, 0]], 0.28, 0.03, [], false));
  put('trim', slab([[-0.09, -0.06], [0.09, -0.06], [0.14, 0.3], [-0.14, 0.3]], 0.24, 0.03), [0, h, 0]);
}
/** A small round window of leaded amber glass. */
export function windowRound(put: Put, r: number): void {
  const out = circle(r, 20), xs = steps(-r, r, r / 1.5);
  put('glow', pave(out, xs, xs, null, (x, y, i, j) => mix(AMBER, HOT, 1 - Math.hypot(x, y) / r, 0.85 + ((i * 7 + j * 3) % 4) * 0.08)), [0, 0, 0.02]);
  for (const x of xs.slice(1, -1)) { put('iron', pave(out, [x - 0.014, x + 0.014], [-r, r]), [0, 0, 0.034], IRON); put('iron', pave(out, [-r, r], [x - 0.014, x + 0.014]), [0, 0, 0.035], IRON); }
  put('trim', sweep(FRAME, along(roundPath(r, 20), true)));
}
/** A rose window: rings of coloured panes between stone bars, `n` petals. */
export function windowRose(put: Put, r: number, n = 12): void {
  const rings = [0, 0.24, 0.6, 0.94], g = mesher(), c: number[] = [];
  g.c = c;
  for (let k = 0; k < 3; k++) {
    for (let j = 0; j < n; j++) {
      const a = (j / n) * TAU, b = ((j + 1) / n) * TAU, ids: number[] = [];
      const col = k === 0 ? HOT : k === 1 ? (j % 2 ? mix(AMBER, HOT, 0.75) : mix(AMBER, HOT, 0.25)) : j % 2 ? BLUE : ROSE;
      const spot = (t: number, q: number, f: number) => { c.push(...mix(col, HOT, 0, f)); ids.push(g.v([Math.cos(t) * q * r, Math.sin(t) * q * r, 0], [0, 0, 1], 0, 0)); };
      for (const t of [a, (a + b) / 2, b]) spot(t, rings[k], 1.2);
      for (const t of [b, (a + b) / 2, a]) spot(t, rings[k + 1], 0.85);
      g.quad(ids[0], ids[1], ids[4], ids[5]); g.quad(ids[1], ids[2], ids[3], ids[4]);
    }
  }
  put('glow', g, [0, 0, 0.02]);
  const seg = r > 1 ? 28 : 20, bar = (w: number, h: number) => [[w, 0.02], [w * 0.7, h], [-w * 0.7, h], [-w, 0.02]];
  for (let j = 0; j < n; j++) {
    const a = ((j + 0.5) / n) * TAU, c = Math.cos(a) * r, q = Math.sin(a) * r;
    put('trim', sweep(bar(0.03, 0.08), along([[c * rings[1], q * rings[1], Math.sin(a), -Math.cos(a)], [c * rings[3], q * rings[3], Math.sin(a), -Math.cos(a)]])));
    put('trim', sweep([[0.035, 0.02], [0, 0.09], [-0.035, 0.02]], along(roundPath(r * 0.13, 6), true)), [c * 0.77, q * 0.77, 0]);
  }
  for (const q of [rings[1], rings[2]]) put('trim', sweep([[0.04, 0.02], [0, 0.1], [-0.04, 0.02]], along(roundPath(q * r, seg * 0.7 | 0), true)));
  put('trim', sweep(FRAME.map(([o, h]) => [o * 1.2, h * 1.35]), along(roundPath(r * 0.94, seg), true)));
  put('gold', sweep([[0.05, 0.16], [0, 0.23], [-0.04, 0.16]], along(roundPath(r * 1.06, seg), true)));
}
/** A lantern, 0.52 tall, hung by its ring: y = 0 is the ring. */
export function lantern(put: Put, s = 1): void {
  const q = put.at(0, 0, 0, 0, 0, 0, s);
  q('glow', turned([[0.05, -0.46], [0.09, -0.42], [0.105, -0.3], [0.07, -0.17]], 6), [], '#FFC25C');
  q('iron', turned([[0, -0.52], [0.1, -0.5], [0.13, -0.46], [0, -0.44]], 6), [], IRON);
  q('iron', turned([[0.09, -0.17], [0.15, -0.16], [0.07, -0.09], [0, -0.04]], 6), [], IRON);
  for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU; q('iron', turned([[0.01, 0], [0.01, 0.3]], 3), [Math.sin(a) * 0.115, -0.46, Math.cos(a) * 0.115], IRON); }
  q('iron', from(new THREE.TorusGeometry(0.03, 0.008, 3, 6)), [0, -0.02, 0], IRON);
}
/** A chain from y = 0 down to -len. */
export function chain(put: Put, len: number): void {
  const n = Math.round(len / 0.21);
  for (let k = 0; k < n; k++) put('iron', from(new THREE.TorusGeometry(0.05, 0.014, 3, 6)), [0, -(k + 0.5) * (len / n), 0, k % 2 ? Math.PI / 2 : 0, 0, 0, 0.8, 2.5, 0.8], IRON);
}
/** A candle that burns, y = 0 its foot. */
export function candle(put: Put, x: number, y: number, z: number, h = 0.18): void {
  put('iron', turned([[0.05, 0], [0.065, 0.02], [0.03, 0.025]], 7), [x, y, z], IRON);
  put('paint', turned([[0.026, 0.02], [0.022, h], [0, h]], 5), [x, y, z], CREAM);
  flame(put, x, y + h, z);
}
/** A wheel of candles on spokes: r its radius, y = 0 the ceiling, `drop` where the wheel hangs. */
export function wheelLight(put: Put, r: number, drop: number, n: number, arms = 4): void {
  const q = put.at(0, -drop, 0);
  q('iron', turned([[0, -0.2], [0.05, -0.16], [0.09, -0.05], [0.09, 0.05], [0.05, 0.14], [0, 0.2]], 12), [], IRON);
  q('gold', ball(0.075, 10, 6), [0, -0.24, 0]);
  const ring = turned([[r - 0.035, -0.05], [r + 0.035, -0.05], [r + 0.035, 0.05], [r - 0.035, 0.05], [r - 0.035, -0.05]], 30);
  q('iron', ring, [], IRON);
  for (let k = 0; k < arms; k++) q('iron', block(r * 2, 0.05, 0.035, 0.01), [0, 0, 0, (k / arms) * Math.PI], IRON);
  for (let k = 0; k < n; k++) candle(q, Math.sin((k / n) * TAU) * r, 0.05, Math.cos((k / n) * TAU) * r, 0.15);
}

// ---------------------------------------------------------------------------------------------- books

const COVERS = ['#B24B3A', '#8E3A38', '#2C5F8A', '#3F8CBA', '#7FB9D8', '#3F7A5C', '#7A9A58', '#CE9238', '#E2BE74', '#F0E0B8', '#96603A', '#5C4468'];
/** A book t thick on its shelf, spine out; `sides` which of its two boards can be seen. */
function book(t: number, h: number, d: number, sides = [-1, 1]): Mesher {
  const g = mesher(), q = [[t / 2, d - t * 0.3, 0.85, 0.5], [0, d, 0, 1], [-t / 2, d - t * 0.3, -0.85, 0.5]];
  for (let k = 1; k < 3; k++) g.fan(([[q[k - 1], 0], [q[k], 0], [q[k], h], [q[k - 1], h]] as const).map(([s, y]) => g.v([s[0], y, s[1]], [s[2], 0, s[3]], 0, 0)));
  for (const s of sides) g.fan([[0, 0], [d - t * 0.3, 0], [d - t * 0.3, h], [0, h]].map(([z, y]) => g.v([(s * t) / 2, y, z], [s, 0, 0], 0, 0)));
  g.fan([[-t / 2, 0], [t / 2, 0], ...q].map(([x, z]) => g.v([x, h, z], [0, 1, 0], 0, 0)));
  return g;
}
const pick = (put: Put, list: readonly string[]) => list[Math.floor(put.rand() * list.length)];
/** A shelf's row of books from x0 to x1, `top` the room over it. */
interface Book { t: number; h: number; d: number; lean: number; x: number; alone: boolean }
function row(put: Put, x0: number, x1: number, top: number, deep: number): void {
  const r = put.rand;
  const books: Book[] = [];
  let x = x0 + 0.01, alone = true;
  while (x < x1 - 0.07) {
    const what = r();
    if (what < 0.05) { x += 0.12 + r() * 0.16; alone = true; continue; }
    if (what < 0.09 && x < x1 - 0.42) {
      let y = 0;
      for (let k = 0; k < 2 + r() * 3; k++) { const t = 0.055 + r() * 0.04; put('paint', book(t, 0.34, deep * 0.62), [x + 0.38, y + t / 2, 0.05 + r() * 0.05, (r() - 0.5) * 0.2, 0, Math.PI / 2], pick(put, COVERS)); y += t; }
      x += 0.42; alone = true; continue;
    }
    const t = 0.075 + r() * 0.105, h = top * (0.62 + r() * 0.27), d = deep * (0.66 + r() * 0.16), lean = what > 0.94 ? 0.16 : 0;
    books.push({ t, h, d, lean, x: x + t / 2 + lean * h, alone: alone || lean > 0 });
    x += t + 0.004 + lean * h; alone = lean > 0;
  }
  const over = (a: Book, b: Book | undefined) => !b || b.alone || a.h > b.h || a.d > b.d;
  books.forEach((b, k) => put('paint', book(b.t, b.h, b.d, [...(b.alone || over(b, books[k - 1]) ? [-1] : []), ...(b.lean || over(b, books[k + 1]) ? [1] : [])]), [b.x, 0, 0.05, 0, 0, b.lean], pick(put, COVERS)));
}
/** A bookcase w wide, h high, its back at z = 0. */
export function bookcase(put: Put, w: number, h: number, d = 0.56): void {
  const n = Math.max(2, Math.round((h - 0.4) / 0.7)), up = (h - 0.4) / n, bays = Math.max(1, Math.round(w / 1.6)), bay = (w - 0.1) / bays;
  put('beam', board(w - 0.05, h - 0.1, 0.04), [0, h / 2, 0.03], '#B98A62');
  put('beam', board(w + 0.1, 0.2, d + 0.05), [0, 0.1, d / 2]);
  put('beam', wood(w + 0.14, 0.1, d + 0.09), [0, h - 0.15, d / 2 + 0.01]);
  put('beam', wood(w + 0.22, 0.08, d + 0.14), [0, h - 0.06, d / 2 + 0.03]);
  put('gold', board(w + 0.06, 0.03, 0.03), [0, h - 0.225, d + 0.005]);
  for (let b = 0; b <= bays; b++) {
    const x = -w / 2 + 0.05 + b * bay;
    put('beam', board(0.09, h - 0.3, d), [x, h / 2 - 0.02, d / 2]);
    put('gold', stud(0.035), [x, h - 0.32, d]);
  }
  for (let k = 0; k < n; k++) {
    for (let b = 0; b < bays; b++) {
      const x0 = -w / 2 + 0.1 + b * bay, y = 0.2 + k * up;
      if (k) put('beam', board(bay - 0.08, 0.045, d - 0.05), [x0 + bay / 2 - 0.05, y - 0.02, d / 2]);
      row(put.at(0, y, 0), x0, x0 + bay - 0.09, up - 0.06, d - 0.05);
    }
  }
}
function openBook(put: Put, x: number, y: number, z: number, turn: number, s = 1): void {
  const page = morph(pave(null, steps(-0.19, 0.19, 0.05), [-0.13, 0.13]), (u, v) => [u, 0.012 + 0.035 * Math.abs(Math.sin((u / 0.19) * Math.PI)) ** 0.7 * (1 - Math.abs(u) * 2), -v]);
  put('paint', page, [x, y, z, turn, 0, 0, s], CREAM);
  put('paint', block(0.41, 0.012, 0.28, 0.004), [x, y + 0.006, z, turn, 0, 0, s], BRICK);
}

// ---------------------------------------------------------------------------------------------- the lamplighter's room

const leg = (put: Put, x: number, z: number, h: number, r = 0.04, tint = '#ffffff') => put('beam', turned([[r * 0.7, 0], [r, 0.05], [r * 0.6, 0.09], [r * 0.95, h * 0.5], [r * 0.6, h - 0.14], [r, h - 0.1], [r, h]], 7), [x, 0, z], tint);

export function bed(put: Put): void {
  const W = 0.78, L = 2.4, BLUES = [SKY, CREAM, '#3F86C4', GOLD_THREAD, '#8CCBF2', BRICK];
  for (const x of [-W, W]) {
    put('beam', turned([[0.05, 0], [0.065, 0.06], [0.045, 0.12], [0.055, 0.6], [0.04, 1.0], [0.06, 1.3], [0.04, 1.36]], 9), [x, 0, 0.07]);
    put('beam', turned([[0.05, 0], [0.065, 0.06], [0.045, 0.12], [0.055, 0.5], [0.06, 0.82], [0.04, 0.86]], 9), [x, 0, L]);
    put('gold', ball(0.07, 8, 5), [x, 1.41, 0.07]); put('gold', ball(0.065, 8, 5), [x, 0.91, L]);
    put('plank', wood(0.05, 0.22, L - 0.1), [x, 0.38, L / 2]);
  }
  const head = (h: number, crown: number) => [[-W, 0], [W, 0], ...Array.from({ length: 13 }, (_, k) => [W * Math.cos((k / 12) * Math.PI), h + crown * Math.sin((k / 12) * Math.PI)])];
  put('plank', slab(head(0.85, 0.3), 0.06, 0.02), [0, 0.35, 0.04]);
  put('plank', slab(head(0.35, 0.14), 0.05, 0.02, [], true), [0, 0.3, L - 0.03]);
  put('gold', slab(circle(0.12, 16), 0.03, 0.01), [0, 1.2, 0.1]);
  put('paint', soft(W * 2 - 0.08, 0.3, L - 0.16, 0.12), [0, 0.5, L / 2], CREAM);
  // The quilt: patches, puffed a little, falling over both sides.
  const drape = (u: number, v: number) => {
    const a = Math.abs(u), k = Math.min((a - 0.7) / 0.14, Math.PI / 2), puff = 0.016 * Math.abs(Math.sin(u * 13.1) * Math.sin(v * 13.1));
    const x = a < 0.7 ? a : 0.7 + 0.14 * Math.sin(k), y = a < 0.7 ? 0 : 0.14 * (1 - Math.cos(k)) + Math.max(0, a - 0.92);
    return [Math.sign(u) * (x + (a > 0.75 ? puff + 0.01 * Math.sin(v * 9) : 0)), 0.675 + puff - y, v];
  };
  const c = new THREE.Color(), r = put.rand, cols = Array.from({ length: 90 }, (_, k) => c.set(BLUES[(k * 5 + Math.floor(r() * 3)) % 6]).toArray());
  const xs = steps(-1.14, 1.14, 0.12), zs = steps(0.72, L - 0.06, 0.12);
  put('paint', morph(pave(null, xs, zs.map((z) => -z), null, (_x, _y, i, j) => cols[(Math.floor((i - 1) / 2) * 7 + Math.floor((j - 1) / 2)) % 90]), (u, v) => drape(u, -v)));
  put('paint', soft(1.54, 0.1, 0.34, 0.048), [0, 0.69, 0.8], CREAM);
  for (const x of [-0.36, 0.36]) put('paint', ball(1, 10, 6), [x, 0.74, 0.36, x * 0.3, -0.25, 0, 0.36, 0.13, 0.25], x < 0 ? CREAM : '#CFE9FA');
}
export function desk(put: Put): void {
  put('plank', wood(1.5, 0.06, 0.7, 0.02), [0, 0.79, 0.36]);
  for (const x of [-0.66, 0.66]) for (const z of [0.09, 0.62]) leg(put, x, z, 0.76);
  put('plank', wood(1.36, 0.18, 0.56), [0, 0.67, 0.35], '#E8C9A0');
  for (const x of [-0.44, 0, 0.44]) { put('plank', wood(0.4, 0.13, 0.02, 0.008), [x, 0.67, 0.635]); put('gold', stud(0.025), [x, 0.67, 0.645]); }
  let y = 0.82;
  for (const [t, turn] of [[0.07, 0.2], [0.05, -0.1], [0.06, 0.35]]) { put('paint', book(t, 0.3, 0.22), [-0.36, y + t / 2, 0.2, turn, 0, Math.PI / 2], pick(put, COVERS)); y += t; }
  put.at(-0.68, 0.82, 0.05)('paint', book(0.08, 0.3, 0.2), [0.02, 0, 0], '#2F6F9F');
  openBook(put, 0.05, 0.82, 0.42, 0.12);
  candle(put, 0.5, 0.82, 0.2, 0.2);
  put('gold', turned([[0, 0], [0.04, 0], [0.045, 0.04], [0.02, 0.06], [0.02, 0.07]], 10), [0.34, 0.82, 0.5]);
  put('paint', slab([[0, 0], [0.05, 0.14], [0.03, 0.3], [-0.03, 0.2]], 0.006, 0, [], true), [0.34, 0.87, 0.5, 0.5, 0, 0.3], '#E9F4FB');
  const stool = put.at(0.05, 0, 1.12, 0.4);
  stool('paint', turned([[0, 0.42], [0.2, 0.42], [0.235, 0.46], [0.2, 0.5], [0, 0.515]], 18), [], SKY);
  stool('plank', turned([[0.21, 0.38], [0.215, 0.43], [0, 0.43]], 18));
  for (let k = 0; k < 3; k++) stool('beam', rod(0.022, 0.42, 7), [Math.sin(k * 2.1) * 0.2, 0, Math.cos(k * 2.1) * 0.2, k * 2.1, -0.16]);
}
export function trunk(put: Put): void {
  put('plank', wood(1.1, 0.42, 0.6, 0.02), [0, 0.23, 0.34], '#DDA36B');
  const lid = [[-0.3, 0], [0.3, 0], ...Array.from({ length: 9 }, (_, k) => [0.3 * Math.cos((k / 8) * Math.PI), 0.02 + 0.2 * Math.sin((k / 8) * Math.PI)])];
  put('plank', slab(lid, 1.1, 0.01, [], true), [-0.55, 0.45, 0.34, Math.PI / 2], '#DDA36B');
  for (const x of [-0.42, 0, 0.42]) {
    put('iron', block(0.07, 0.44, 0.63, 0.012), [x, 0.225, 0.34], IRON);
    put('iron', slab(lid.map(([a, b]) => [a * 1.05, b * 1.06 + 0.002]), 0.07, 0.01), [x - 0.035, 0.45, 0.34, Math.PI / 2], IRON);
  }
  put('gold', block(0.14, 0.16, 0.04, 0.015), [0, 0.43, 0.67]);
}
/** The lamplighter's long clock: 2.3 high. */
export function longClock(put: Put): void {
  put('beam', wood(0.66, 0.4, 0.4), [0, 0.2, 0.22]); put('beam', wood(0.5, 1.2, 0.32), [0, 0.98, 0.2]); put('beam', wood(0.68, 0.62, 0.4), [0, 1.87, 0.22]);
  put('beam', slab([[-0.38, 0], [0.38, 0], [0.38, 0.05], [0.2, 0.08], [0, 0.24], [-0.2, 0.08], [-0.38, 0.05]], 0.42, 0.02), [0, 2.18, 0.02]);
  put('glow', slab(circle(0.22, 24), 0.012, 0), [0, 1.87, 0.42], '#FFE2A8');
  put('gold', sweep([[0.035, 0], [0.03, 0.03], [-0.02, 0.03], [-0.02, 0]], along(roundPath(0.23, 24), true)), [0, 1.87, 0.42]);
  for (const [a, l] of [[0.7, 0.18], [-1.1, 0.12]]) put('iron', block(0.018, l, 0.008, 0.003), [Math.sin(a) * l * 0.45, 1.87 + Math.cos(a) * l * 0.45, 0.445, 0, 0, -a], '#2A2A30');
  put('glow', pave(arch(0.26, 0.86, 8), [-0.13, 0.13], steps(0, 0.86, 0.2), null, (_x, y) => mix(AMBER, HOT, y, 0.7)), [0, 0.52, 0.365]);
  put('gold', turned([[0.012, 0], [0.012, 0.5], [0, 0.5]], 6), [0.02, 0.72, 0.38, 0, 0, 0.05]); put('gold', ball(0.075, 12, 6), [0.045, 0.7, 0.38, 0, 0, 0, 1, 1, 0.4]);
}
/** A shelf of lamps waiting to be lit and lit ones, with his pole and a coat on the hooks under it. */
export function lampShelf(put: Put, w: number): void {
  put('plank', wood(w, 0.05, 0.32), [0, 1.7, 0.17]);
  for (const x of [-w / 2 + 0.2, w / 2 - 0.2]) put('beam', slab([[0, 0], [0.28, 0], [0.24, -0.06], [0.08, -0.12], [0.05, -0.28], [0, -0.3]], 0.06, 0.01), [x + 0.03, 1.675, 0.01, -Math.PI / 2]);
  for (let k = 0; k < 4; k++) lantern(put.at((k - 1.5) * (w / 4.6), 2.27 - (k % 2) * 0.06, 0.18, k), k % 2 ? 0.95 : 1.06);
  put('plank', wood(w, 0.1, 0.03), [0, 1.3, 0.02]);
  for (let k = 0; k < 5; k++) put('gold', turned([[0.014, 0], [0.012, 0.09], [0.025, 0.1], [0, 0.12]], 8), [(k - 2) * (w / 5.4), 1.3, 0.03, 0, Math.PI / 2 - 0.3]);
  // The coat: a cone of folds from its hook.
  const coat = turned([[0.27, -0.95], [0.25, -0.5], [0.2, -0.16], [0.09, -0.02], [0.02, 0.02]], 26, -Math.PI / 2, Math.PI / 2, 9);
  put('paint', coat, [w / 5.4, 1.28, 0.05, 0, 0, 0, 1, 1, 0.7], '#2F6FA8');
  put('paint', turned([[0.2, 0], [0.22, 0.02], [0.12, 0.05], [0.11, 0.17], [0, 0.2]], 16), [-w / 2.7, 1.2, 0.18, 0, Math.PI / 2 - 0.25], '#8C5A36');
}
/** Curtains drawn back from a window w wide, h high, on a gold rod. */
export function curtains(put: Put, w: number, h: number, tint = SKY): void {
  put('gold', rod(0.022, w + 1.1, 6), [-w / 2 - 0.55, h + 0.3, 0.2, 0, 0, -Math.PI / 2]);
  for (const s of [-1, 1]) {
    put('gold', ball(0.045, 6, 5), [s * (w / 2 + 0.58), h + 0.3, 0.2]);
    // Gathered to a tie two thirds of the way down, loose below it.
    const fall = (x: number, y: number) => { const t = 1 - y / (h + 0.5), q = 0.42 + 0.58 * Math.abs(t - 0.62) ** 0.8 * 1.5; return [s * (w / 2 + 0.42 - (0.5 - x) * 0.55 * q), y - 0.2, 0.19 + 0.035 * Math.cos(x * 25)]; };
    put('paint', morph(pave(null, steps(0, 0.5, 0.0625), steps(0, h + 0.5, 0.52)), s > 0 ? fall : (x, y) => fall(0.5 - x, y)), [], tint);
    put('gold', board(0.2, 0.05, 0.1), [s * (w / 2 + 0.3), h * 0.38 - 0.1, 0.2]);
  }
}
/** A string of little flags from (-w / 2, 0) to (w / 2, 0), sagging. */
export function flags(put: Put, w: number): void {
  const n = Math.round(w / 0.3), at = (t: number) => -0.35 * (1 - (2 * t - 1) ** 2);
  put('paint', tube(steps(0, 1, 0.2).map((t): V3 => [(t - 0.5) * w, at(t), 0.03]), 0.012, 3, 8), [], CREAM);
  for (let k = 0; k < n; k++) { const t = (k + 0.5) / n; put('paint', slab([[-0.1, 0], [0.1, 0], [0, -0.26]], 0.004), [(t - 0.5) * w, at(t), 0.035, 0, 0.1, (t - 0.5) * 0.9], [SKY, CREAM, BRICK, GOLD_THREAD][k % 4]); }
}
/** A deep chair. */
export function armchair(put: Put): void {
  const pad = (w: number, h: number, d: number, at: Place, c = '#3F8FD0', r = 0.1) => put('paint', soft(w, h, d, r), at, c);
  pad(0.86, 0.3, 0.8, [0, 0.3, 0]); pad(0.6, 0.18, 0.62, [0, 0.5, 0.06], '#7CC4F2', 0.085); pad(0.84, 1.0, 0.26, [0, 0.76, -0.34, 0, -0.14], '#3F8FD0', 0.12);
  for (const x of [-0.42, 0.42]) { pad(0.22, 0.44, 0.8, [x, 0.5, 0.02]); for (const z of [-0.3, 0.32]) put('beam', turned([[0.03, 0], [0.045, 0.16]], 7), [x * 0.85, 0, z]); }
  pad(0.42, 0.4, 0.17, [0.05, 0.77, -0.12, 0.1, -0.3, 0.1], GOLD_THREAD, 0.08);
}
/** A brass telescope on three legs. */
export function telescope(put: Put): void {
  for (let k = 0; k < 3; k++) put('beam', rod(0.028, 1.32, 7), [Math.sin(k * 2.094) * 0.42, 0, Math.cos(k * 2.094) * 0.42, k * 2.094, -0.32]);
  put('gold', turned([[0.09, 1.2], [0.07, 1.26], [0.04, 1.3], [0.04, 1.42]], 10));
  const q = put.at(0, 1.45, 0, 0, Math.PI / 2 - 0.55);
  q('gold', turned([[0.05, -0.62], [0.07, -0.6], [0.05, -0.55], [0.05, -0.2], [0.075, -0.17], [0.075, 0.2], [0.1, 0.23], [0.1, 0.78], [0.125, 0.8], [0.125, 0.86], [0.09, 0.86]], 14));
  q('iron', turned([[0.079, -0.1], [0.079, 0.12]], 14), [], '#3B6FA0'); q('glow', turned([[0.09, 0.85], [0, 0.85]], 12), [], '#7FB6E0');
}
/** The long pole he lights the street's lamps with, leaning on the wall. */
export function pole(put: Put): void {
  const q = put.at(0, 0, 0.5, 0, -0.17, 0.06);
  q('plank', rod(0.022, 2.7, 8)); q('gold', turned([[0.03, 0], [0.035, 0.1], [0.02, 0.16]], 8), [0, 2.62, 0]);
  q('iron', tube([[0, 2.75, 0], [0.02, 2.95, 0], [0.16, 2.98, 0], [0.18, 2.85, 0]], 0.012), [], IRON); flame(q, 0, 2.77, 0, 1.3);
}
/** A round rug with rings and a fringe. */
export function rug(put: Put, r: number, cols = [SKY, CREAM, '#2F6FA8', GOLD_THREAD, SKY]): void {
  cols.forEach((c, k) => { const a = r * (1 - k / cols.length), b = r * (1 - (k + 1) / cols.length); put('paint', turned([...(k ? [] : [[a, 0]]), [a, 0.021], [b, 0.021]], 36), [], c); });
  for (let k = 0; k < 40; k++) { const a = (k / 40) * TAU; put('paint', pave(null, [-0.02, 0.02], [0, 0.09]), [Math.sin(a) * (r - 0.01), 0.012, Math.cos(a) * (r - 0.01), a, Math.PI / 2, 0, 1, -1, 1], CREAM); }
}
export function runner(put: Put, w: number, l: number, base = '#2F6FA8'): void {
  put('paint', block(w, 0.024, l, 0.01), [0, 0.012, 0], base);
  put('paint', sweep([[0, 0.026], [-0.05, 0.026]], [0, 1, 2, 3].map((k) => { const x = w / 2 - 0.07, z = l / 2 - 0.07, c = [[-x, -z], [x, -z], [x, z], [-x, z]], a = c[k], b = c[(k + 1) % 4]; return along([[...a, Math.sign(a[0]), Math.sign(a[1])], [...b, Math.sign(b[0]), Math.sign(b[1])]])[0]; })), [0, 0, 0, 0, -Math.PI / 2], GOLD_THREAD);
  const far = Math.max(w, l) / 5.6;
  for (let k = -2; k <= 2; k++) put('paint', slab([[0, -0.24], [0.19, 0], [0, 0.24], [-0.19, 0]], 0.004), [w > l ? k * far : 0, 0.0245, w > l ? 0 : k * far, 0, -Math.PI / 2], k % 2 ? SKY : GOLD_THREAD);
}

// ---------------------------------------------------------------------------------------------- the library

export function chair(put: Put): void {
  for (const x of [-0.19, 0.19]) { leg(put, x, 0.19, 0.44, 0.028); put('beam', rod(0.024, 1.05, 8), [x, 0, -0.19, 0, -0.06]); }
  put('plank', wood(0.46, 0.045, 0.46, 0.02), [0, 0.46, 0]); put('paint', block(0.41, 0.06, 0.41, 0.028), [0, 0.5, 0], '#3F86C4');
  put('plank', slab(arch(0.36, 0.34, 8), 0.03, 0.01), [0, 0.7, -0.25, 0, -0.06]);
  put('gold', stud(0.03), [0, 0.88, -0.225]);
}
export function longTable(put: Put, l: number): void {
  put('plank', wood(l, 0.08, 1.05, 0.025), [0, 0.8, 0]);
  for (const x of [-l / 2 + 0.35, l / 2 - 0.35]) { for (const z of [-0.3, 0.3]) leg(put, x, z, 0.76, 0.06); put('beam', wood(0.09, 0.08, 0.86), [x, 0.12, 0]); }
  put('beam', wood(l - 0.7, 0.07, 0.07), [0, 0.12, 0]);
  put('paint', block(l + 0.02, 0.012, 0.42, 0.005), [0, 0.846, 0], '#3F86C4');
  openBook(put, -0.5, 0.85, 0.3, 0.3, 1.3); openBook(put, 0.35, 0.85, -0.28, 2.9, 1.2);
  let y = 0.85;
  for (const t of [0.08, 0.06, 0.07, 0.05]) { put('paint', book(t, 0.34, 0.26), [1.1, y + t / 2, -0.05, t * 9, 0, Math.PI / 2], pick(put, COVERS)); y += t; }
  for (const x of [-0.85, -0.1, 0.7]) candle(put, x, 0.85, 0, 0.16 + put.rand() * 0.12);
}
export function globe(put: Put): void {
  for (let k = 0; k < 3; k++) put('beam', rod(0.03, 0.72, 8), [Math.sin(k * 2.1) * 0.3, 0, Math.cos(k * 2.1) * 0.3, k * 2.1, -0.4]);
  put('beam', turned([[0.4, 0.66], [0.45, 0.68], [0.45, 0.73], [0.38, 0.73]], 24));
  put('paint', ball(0.36, 16, 10), [0, 0.86, 0], '#58A9DC');
  for (let k = 0; k < 6; k++) { const a = k * 2.4, b = 0.5 - ((k * 0.37) % 1), s = 0.09 + (k % 3) * 0.04; put('paint', ball(1, 5, 5, true), [Math.sin(a) * Math.cos(b) * 0.31, 0.86 + Math.sin(b) * 0.31, Math.cos(a) * Math.cos(b) * 0.31, a, -b, 0, s, s * 0.8, 0.065], k % 2 ? '#8DB255' : '#E3C27A'); }
  put('gold', from(new THREE.TorusGeometry(0.4, 0.016, 4, 24), 2.5, 0.1), [0, 0.86, 0, 0.5, 0, 0.35]);
}
export function ladder(put: Put, h: number): void {
  const q = put.at(0, 0, 1.25, 0, -0.17);
  for (const x of [-0.24, 0.24]) q('plank', wood(0.06, h, 0.07), [x, h / 2, 0]);
  for (let y = 0.35; y < h - 0.1; y += 0.34) q('plank', rod(0.02, 0.48, 7), [-0.24, y, 0, 0, 0, -Math.PI / 2]);
}

// ---------------------------------------------------------------------------------------------- the works

/** A gear lying against the wall: teeth, spokes and a hub, its back at z = 0. */
export function gear(put: Put, r: number, teeth: number, spokes: number, deep: number, mat: Stuff = 'gold', tint = '#ffffff', turn = 0): void {
  const tooth = (TAU * r) / teeth / 4, out: Point[] = [], holes: Point[][] = [];
  for (let k = 0; k < teeth; k++) {
    for (const [f, q] of [[-1.15, r - tooth * 1.5], [-0.55, r + tooth * 0.4], [0.55, r + tooth * 0.4], [1.15, r - tooth * 1.5]]) { const a = ((k + f / 4) / teeth) * TAU; out.push([q * Math.cos(a), q * Math.sin(a)]); }
  }
  const r0 = r * 0.26, r1 = r * 0.74, gap = r * 0.075;
  for (let k = 0; k < spokes; k++) {
    const h: V2[] = [], a = (k / spokes) * TAU, b = ((k + 1) / spokes) * TAU, seg = 5;
    for (let j = 0; j <= seg; j++) h.push([r1, a + gap / r1 + ((b - a - (2 * gap) / r1) * j) / seg]);
    for (let j = 2; j >= 0; j--) h.push([r0, a + gap / r0 + ((b - a - (2 * gap) / r0) * j) / 2]);
    holes.push(h.map(([q, t]) => [q * Math.cos(t), q * Math.sin(t)]));
  }
  const m = put.at(0, 0, 0, 0, 0, turn), at: Place = [], hub = (s: number) => [[s * r, 0], [s * r, deep + 0.05], [s * r * 0.8, deep + 0.09], [0, deep + 0.1]];
  m(mat, slab(out, deep, r > 1 ? 0.035 : 0, holes), at, tint);
  m(mat === 'gold' ? 'iron' : 'gold', turned(hub(0.17), 11), [0, 0, 0, 0, Math.PI / 2], mat === 'gold' ? IRON : '#ffffff');
  for (let k = 0; k < spokes; k++) { const a = ((k + 0) / spokes) * TAU; m('iron', stud(0.05 + r * 0.014), [Math.cos(a) * r * 0.84, Math.sin(a) * r * 0.84, deep], IRON); }
}
/** A pipe with flanges at its bends. */
export function pipe(put: Put, points: readonly V3[], r = 0.09, tint = COPPER): void {
  for (let k = 1; k < points.length; k++) {
    const a = new THREE.Vector3(...points[k - 1]), b = new THREE.Vector3(...points[k]), d = b.clone().sub(a), l = d.length();
    const q = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), 'YXZ'), at = (p: THREE.Vector3): Place => [p.x, p.y, p.z, q.y, q.x, q.z];
    put('iron', rod(r, l, 12), at(a), tint);
    if (k < points.length - 1) put('iron', ball(r * 1.02, 10, 6), [b.x, b.y, b.z], tint);
    for (const e of [0.12, l - 0.12]) put('gold', turned([[r, -0.05], [r * 1.45, 0], [r, 0.05]], 10), at(a.clone().addScaledVector(d, e)));
  }
}
export function gauge(put: Put, r = 0.2): void {
  put('gold', turned([[0, 0], [r, 0], [r * 1.1, 0.05], [r * 1.05, 0.1], [r * 0.88, 0.1], [r * 0.88, 0.06]], 20), [0, 0, 0, 0, Math.PI / 2]);
  put('glow', slab(circle(r * 0.88, 20), 0.004, 0), [0, 0, 0.065], '#FFE9BE');
  put('iron', block(0.02, r * 0.8, 0.01, 0.004), [0.05, 0.05, 0.085, 0, 0, -0.75], '#B5321F');
}
export function workbench(put: Put, w: number): void {
  put('plank', wood(w, 0.11, 0.72, 0.025), [0, 0.86, 0.38]);
  for (const x of [-w / 2 + 0.14, w / 2 - 0.14]) for (const z of [0.12, 0.64]) put('beam', board(0.13, 0.82, 0.13), [x, 0.41, z]);
  put('plank', board(w - 0.2, 0.05, 0.6), [0, 0.26, 0.38], '#DDB88C');
  put('beam', wood(w, 1.0, 0.05), [0, 1.62, 0.03], '#D0A67C');
  const iron = (g: Shape, at: Place, c = '#8B8F98') => put('iron', g, at, c);
  for (let k = 0; k < 4; k++) { const x = -w / 2 + 0.35 + k * 0.3; put('plank', rod(0.022, 0.3, 8), [x, 1.36, 0.09]); iron(block(k % 2 ? 0.1 : 0.2, 0.09, 0.07, 0.015), [x, 1.7, 0.09]); }
  gear(put.at(w / 2 - 0.45, 1.68, 0.06), 0.28, 14, 0, 0.05); gear(put.at(w / 2 - 0.98, 1.56, 0.06), 0.17, 10, 0, 0.05, 'iron', COPPER);
  gear(put.at(-0.3, 0.915, 0.42, 0, -Math.PI / 2), 0.2, 12, 0, 0.05); gear(put.at(0.12, 0.915, 0.3, 0, -Math.PI / 2), 0.12, 9, 0, 0.05, 'iron', COPPER);
  iron(block(0.2, 0.16, 0.14, 0.03), [-w / 2 + 0.4, 1.0, 0.56]); iron(block(0.24, 0.14, 0.05, 0.02), [-w / 2 + 0.4, 1.12, 0.62]); iron(rod(0.015, 0.3, 6), [-w / 2 + 0.25, 1.02, 0.7, 0, 0, -Math.PI / 2]);
  put('plank', rod(0.022, 0.34, 8), [0.45, 0.94, 0.5, 0.5, Math.PI / 2]); iron(block(0.2, 0.08, 0.08, 0.02), [0.62, 0.955, 0.8, 0.5]);
  put('plank', wood(0.5, 0.28, 0.36), [0.5, 0.42, 0.38], '#C98F5C'); put('paint', rod(0.13, 0.3, 14), [-0.5, 0.29, 0.4], SKY);
  lantern(put.at(w / 2 - 0.2, 1.44, 0.42), 1.1);
}
/** The tower's clock seen from behind: a lit dial r across its half, with iron hours and hands. */
export function dial(put: Put, r: number): void {
  put('glow', pave(circle(r, 32), steps(-r, r, r / 4), steps(-r, r, r / 4), null, (x, y) => { const q = Math.hypot(x, y) / r; return mix([1.45, 1.12, 0.62], [1.2, 0.66, 0.2], q * q); }), [0, 0, 0.02]);
  put('trim', sweep(FRAME.map(([o, h]) => [o * 1.5, h * 1.6]), along(roundPath(r, 36), true)));
  put('gold', sweep([[0.05, 0.02], [0, 0.13], [-0.05, 0.02]], along(roundPath(r * 0.97, 36), true)));
  put('iron', sweep([[0.02, 0.04], [-0.02, 0.04]], along(roundPath(r * 0.68, 32), true)), [], '#3A3A42');
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * TAU, bars = [1, 2, 3, 2, 1, 2, 3, 3, 2, 1, 2, 3][k];
    for (let j = 0; j < bars; j++) { const o = (j - (bars - 1) / 2) * 0.09; put('iron', slab([[-0.024, -r * 0.1], [0.024, -r * 0.1], [0.024, r * 0.1], [-0.024, r * 0.1]], 0.06, 0.01), [Math.sin(a) * r * 0.81 + Math.cos(a) * o, Math.cos(a) * r * 0.81 - Math.sin(a) * o, 0.02, 0, 0, -a], '#3A3A42'); }
  }
  for (const [a, l, w] of [[0.9, 0.62, 0.05], [-0.75, 0.42, 0.075]]) put('iron', slab([[-w, -0.3], [w, -0.3], [w * 0.6, l * r * 0.7], [w * 1.9, l * r * 0.8], [0, l * r * 1.12], [-w * 1.9, l * r * 0.8], [-w * 0.6, l * r * 0.7]], 0.04, 0.01), [0, 0, 0.08, 0, 0, -a], '#2C2C34');
  put('gold', turned([[0.16, 0], [0.16, 0.12], [0.08, 0.18], [0, 0.19]], 18), [0, 0, 0.03, 0, Math.PI / 2]);
}

// ---------------------------------------------------------------------------------------------- the hall

/** An hourglass drawn in lines, h high and centred: outlines for inlay, thread and carving. */
export const glassLines = (h: number): { w: number; sides: Point[][]; sand: Point[] } => {
  const w = h * 0.3, curve = (s: number) => Array.from({ length: 17 }, (_, k) => { const y = -1 + k / 8; return [s * w * (0.07 + 0.86 * Math.sin((Math.min(1, Math.abs(y) * 1.12) * Math.PI) / 2) ** 1.5), (y * h) / 2 * 0.86]; });
  return { w, sides: [curve(-1), curve(1)], sand: [...curve(1).slice(0, 5), ...curve(-1).slice(0, 5).reverse()] };
};
/** A banner w wide, l long, hung from y = 0 on a gold rod; it sways off the wall in soft folds. */
export function banner(put: Put, w: number, l: number, base = SKY): void {
  const seed = put.rand() * 6, fold = (x: number, y: number) => [x, y, 0.1 + 0.035 * Math.sin(x * 7 + seed + y * 0.5) * Math.min(1, -y * 0.6) + 0.03 * Math.sin(y * 1.7 + seed)];
  const tip = 0.55, out = [[-w / 2, -l + tip], [0, -l], [w / 2, -l + tip], [w / 2, 0], [-w / 2, 0]], over = (lift: number) => (x: number, y: number) => { const q = fold(x, y); q[2] += lift; return q; };
  const xs = steps(-w / 2, w / 2, 0.24), ys = steps(-l, 0, 0.55);
  put('paint', morph(pave(out, xs, ys), over(0)), [], base);
  const band = (x0: number, x1: number, y0: number, y1: number, c: string) => put('paint', morph(pave(out, steps(x0, x1, 0.24), steps(y0, y1, 0.55)), over(0.012)), [], c);
  for (const s of [-1, 1]) {
    band(s < 0 ? -w / 2 : w / 2 - 0.09, s < 0 ? -w / 2 + 0.09 : w / 2, -l + tip, 0, GOLD_THREAD);
    put('paint', morph(ribbon([[(s * w) / 2, -l + tip + 0.04], [s * w * 0.25, -l + tip / 2 + 0.04], [0, -l + 0.04]], 0.1), over(0.014)), [], GOLD_THREAD);
  }
  band(-w / 2, w / 2, -0.5, -0.42, GOLD_THREAD); band(-w / 2, w / 2, -l + tip + 0.25, -l + tip + 0.33, GOLD_THREAD);
  const h = w * 1.15, g = glassLines(h), cy = -l * 0.47, move = (list: readonly Point[]) => list.map(([x, y]) => [x, y + cy]);
  for (const s of g.sides) put('paint', morph(ribbon(move(s), 0.06), over(0.014)), [], CREAM);
  for (const y of [-h / 2, h / 2]) band(-g.w * 1.15, g.w * 1.15, cy + y - 0.05, cy + y + 0.05, CREAM);
  for (const s of [-1, 1]) band(s * g.w * 1.08 - 0.025, s * g.w * 1.08 + 0.025, cy - h / 2, cy + h / 2, CREAM);
  put('paint', morph(pave(null, [-1, -0.5, 0, 0.5, 1], [0, 1]), (x, y) => over(0.013)(x * g.w * 0.86 * (1 - y * 0.85), cy - h * 0.43 + y * h * 0.24)), [], GOLD_THREAD);
  put('gold', rod(0.035, w + 0.36, 8), [-w / 2 - 0.18, 0.02, 0.12, 0, 0, -Math.PI / 2]);
  for (const s of [-1, 1]) { put('gold', ball(0.075, 6, 4), [s * (w / 2 + 0.2), 0.02, 0.12]); put('gold', board(0.05, 0.08, 0.14), [s * (w / 2 + 0.08), 0.03, 0.06]); }
}
/** The round frame both carvings sit in. */
function medallion(put: Put, r: number): void {
  put('trim', turned([[r, 0], [r, 0.1], [r * 0.95, 0.16], [r * 0.88, 0.16], [r * 0.85, 0.07], [0, 0.07]], 32), [0, 0, 0, 0, Math.PI / 2]);
  put('gold', sweep([[0.035, 0.15], [0, 0.2], [-0.035, 0.15]], along(roundPath(r * 0.915, 32), true)));
}
export function reliefHourglass(put: Put, r: number): void {
  medallion(put, r);
  const h = r * 1.25, g = glassLines(h), line = [[0.045, 0], [0.04, 0.09], [0, 0.13], [-0.04, 0.09], [-0.045, 0]];
  for (const s of g.sides) put('trim', sweep(line, along(s.map(([x, y], k) => { const a = s[Math.max(0, k - 1)], b = s[Math.min(16, k + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [x, y, (b[1] - a[1]) / l, -(b[0] - a[0]) / l]; }))), [0, 0, 0.07]);
  for (const y of [-h / 2, h / 2]) { put('trim', block(g.w * 2.6, h * 0.075, 0.2, 0.03), [0, y, 0.15]); put('gold', block(g.w * 2.66, 0.03, 0.2, 0.01), [0, y * 0.9, 0.12]); }
  for (const s of [-1, 1]) put('trim', turned([[0.05, 0], [0.065, h * 0.1], [0.04, h * 0.2], [0.055, h * 0.46], [0.04, h * 0.72], [0.065, h * 0.82], [0.05, h * 0.92]], 10), [s * g.w * 1.15, -h * 0.46, 0.13]);
  put('gold', slab(g.sand, 0.06, 0.02), [0, 0, 0.07]); put('gold', slab([[-0.02, -h * 0.3], [0.02, -h * 0.3], [0.03, h * 0.05], [g.w * 0.5, h * 0.24], [-g.w * 0.5, h * 0.24], [-0.03, h * 0.05]], 0.05, 0.015), [0, 0, 0.07]);
}
/** The tortoise from above, carved: the hall's keeper. */
export function reliefTortoise(put: Put, r: number): void {
  medallion(put, r);
  const q = put.at(0, -r * 0.05, 0.07, 0, 0, 0, r * 0.5);
  q('trim', ball(1, 18, 10, true), [0, 0, 0, 0, 0, 0, 0.92, 1.08, 0.34]);
  q('trim', ball(1, 8, 8, true), [0, 1.3, 0, 0, 0, 0, 0.27, 0.36, 0.24]); q('trim', ball(1, 5, 6, true), [0, -1.18, 0, 0, 0, 0, 0.09, 0.22, 0.1]);
  for (const [x, y, a] of [[-0.86, 0.72, 0.8], [0.86, 0.72, -0.8], [-0.8, -0.8, 2.2], [0.8, -0.8, -2.2]]) q('trim', ball(1, 7, 7, true), [x, y, 0, 0, 0, a, 0.24, 0.44, 0.2]);
  for (const s of [-1, 1]) q('gold', ball(0.045, 8, 5), [s * 0.12, 1.45, 0.17]);
  const hex = (s: number) => circle(s, 6), dome = (x: number, y: number) => 0.34 * Math.sqrt(Math.max(0, 1 - (x / 0.92) ** 2 - (y / 1.08) ** 2));
  const scute = (x: number, y: number, s: number, m: Stuff = 'trim') => q(m, slab(hex(s), 0.09, 0.03), [x, y, dome(x, y) - 0.04, Math.asin(Math.min(0.9, x * 0.42)), -Math.asin(Math.min(0.9, y * 0.36)), Math.PI / 6]);
  for (const y of [-0.56, 0, 0.56]) scute(0, y, 0.27, 'gold');
  for (const s of [-1, 1]) for (const y of [-0.3, 0.3]) scute(s * 0.47, y, 0.25);
  q('trim', sweep([[0.09, 0], [0.07, 0.1], [-0.03, 0.14], [-0.06, 0.05]], along(circle(1, 32).map(([c, s]) => [c * 0.92, s * 1.08, c, s]), true)));
}
