// inside.ts: the Upside-Down Tower's four rooms as they are seen: a smooth lining over the stone's cells, the columns,
// windows and inlays that dress it, and the furniture (furniture.ts) fixed where it stood when the tower stood upright.
//
// Built once in the tower's own frame (plan.ts) and shown twice. The two copies differ in two places only: the one found
// on its head has the way in and an open front door, the other has stone there. So those are their own small meshes and
// everything else is one shared geometry a material. Nobody can tell the copies apart at the moment they are swapped.
import * as THREE from 'three';
import { clay, shaped, type Clay } from './clay.ts';
import { ROOMS, HATCHES, GALLERY, cutOf } from './plan.ts';
import { surface, plain } from './surfaces.ts';
import {
  T, along, arch, archPath, ball, block, board, circle, clip, grain, makeKit, mesher, pave, ribbon, roundPath, slab, steps, stud, sweep, turned, wood,
} from './kit.ts';
import {
  COPPER, IRON, armchair, banner, bed, bookcase, candle, chain, chair, curtains, desk, dial, flags, gauge, gear, glassLines, globe, ladder, lampShelf, lantern, longClock, longTable, pipe, pole,
  reliefHourglass, reliefTortoise, rug, runner, telescope, trunk, wheelLight, windowArch, windowRose, windowRound, workbench,
} from './furniture.ts';
import type { Copy, RoomName } from './plan.ts';
import type { Kit, Place, Point, Put, Shape, Station, Stuff } from './kit.ts';
import type { Solid, V3 } from './shapes.ts';

const S2 = Math.SQRT2, OFF = 0.02;
const EIGHT = [0, 1, 2, 3, 4, 5, 6, 7];

/** A room's lining: wall k stands at 45 degrees times k from the front (+z) round by +x; the odd ones are the slanted. */
function roomOf(name: RoomName) {
  const { a, n } = ROOMS[name], A = a - 0.03, C = cutOf(a) - 0.05, H = n[1] - n[0], t = C - A;
  const half = (k: number, out = 0) => (k % 2 ? (A - t) / S2 : t) - out * (S2 - 1), dist = (k: number) => (k % 2 ? C / S2 : A);
  const wall = (k: number) => { const q = (k * Math.PI) / 4; return T(Math.sin(q) * dist(k), n[0], Math.cos(q) * dist(k), q + Math.PI); };
  const corner = (k: number) => { const q = ((k + 0.5) * Math.PI) / 4, r = Math.hypot(A, t); return T(Math.sin(q) * r, n[0], Math.cos(q) * r, q + Math.PI); };
  const outline = [[A, -t], [A, t], [t, A], [-t, A], [-A, t], [-A, -t], [-t, -A], [t, -A]];
  // Corners are darker than open faces: how near the second nearest face is. No light here throws a shadow, so this does.
  const shade = (x: number, y: number, z: number) => {
    const g = name === 'library' && x < GALLERY.x[1] ? (y > 29.5 ? y - 30 : 29 - y) : 99;
    let one = 99, two = 99;
    for (const d of [y - n[0], n[1] - y, A - Math.abs(x), A - Math.abs(z), (C - Math.abs(x) - Math.abs(z)) / S2, g]) { if (d < one) { two = one; one = d; } else if (d < two) two = d; }
    return 1 - 0.5 * Math.exp(-Math.max(0, two) / 0.42);
  };
  return { name, a, n, A, C, H, half, dist, wall, corner, outline, shade };
}
type Lined = ReturnType<typeof roomOf>;
const ROOM: Readonly<Record<RoomName, Lined>> = { attic: roomOf('attic'), library: roomOf('library'), works: roomOf('works'), hall: roomOf('hall') };

/** The wall's picture is a dark one: this much light on it makes it honey. The painted skies are as blue as lamps allow. */
const STONE: V3 = [1.6, 1.58, 1.95], PLASTER: V3 = [1.14, 1.1, 1.02], HEAVEN: V3 = [0.13, 0.42, 1.25], STARLIGHT: V3 = [1.0, 0.7, 0.26];
/** Grid lines from a to b about `step` apart that also pass through every one of `must`. */
const lines = (a: number, b: number, step: number, must: readonly number[] = []) => {
  const at = [a, ...must.filter((x) => x > a && x < b).sort((x, y) => x - y), b];
  return at.slice(1).flatMap((x, k) => steps(at[k], x, step).slice(k ? 1 : 0));
};
const SKIRT = [[0.2, 0], [0.2, 0.15], [0.13, 0.22], [0.09, 0.23], [0.07, 0.3], [0.03, 0.34], [0, 0.35]];
const CORNICE = [[0.24, 0], [0.24, 0.1], [0.2, 0.16], [0.13, 0.19], [0.1, 0.28], [0.05, 0.31], [0.05, 0.38], [0, 0.4]];
const over = (profile: readonly Point[]) => profile.map(([o, h]) => [o, -h]).reverse();
/** A moulding along wall k at height y, mitred into its corners; `gap` metres either side of the middle are left out. */
function moulding(r: Lined, k: number, profile: readonly Point[], y: number, gap = 0) {
  const end = (s: number): Station => ({ p: (o, h) => [s * r.half(k, o), y + h, o], d: (o, h) => [0, h, o], s: s * r.half(k) });
  const mid = (x: number): Station => ({ p: (o, h) => [x, y + h, o], d: (o, h) => [0, h, o], s: x });
  return sweep(profile, gap ? [[end(-1), mid(-gap)], [mid(gap), end(1)]] : [[end(-1), end(1)]]);
}
/** A square hole's four edges as creased runs, a profile's `out` away from the hole. */
const square = (w: number, h: number) => [[1, 0], [0, 1], [-1, 0], [0, -1]].map(([a, b]) => [-1, 1].map((s): Station => {
  const m = a ? [a, s * a] : [-s * b, b];
  return { p: (o, y) => [(m[0] * w) / 2 + m[0] * o, (m[1] * h) / 2 + m[1] * o, y], d: (o, y) => [a * o, b * o, y], s: (s * (a ? h : w)) / 2 };
}));

// ---------------------------------------------------------------------------------------------- lining

/** A shape with its picture drawn larger: broad soft clouds of travertine are plaster. */
const CLOUD: { readonly [S in Stuff]?: number } = { trim: 0.2 }, stretch = (g: Shape, k = 1): Shape => ({ ...g, u: g.u.map((x) => x * k) });
/** The frame of a round-headed way through a wall, the same in both copies. */
function archFrame(put: Put, w: number, h: number, out: number, fill: Stuff, fillTint: V3) {
  put('trim', sweep([[0.42, 0], [0.42, out * 0.6], [0.36, out * 0.85], [0.3, out * 0.85], [0.26, out], [0.07, out], [0, out - 0.05]], along(archPath(w, h, 18))));
  put('gold', sweep([[0.2, out], [0.18, out + 0.025], [0.14, out + 0.025], [0.12, out]], along(archPath(w, h, 18))));
  put('trim', block(0.5, 0.66, out + 0.12, 0.04), [0, h + 0.2, (out + 0.12) / 2]);
  put('gold', ball(0.13, 12, 8), [0, h + 0.2, out + 0.12, 0, 0, 0, 1, 1, 0.5]);
  // The wall is left out as a square: what lies between it and the arch.
  for (const s of [-1, 1]) {
    const g = mesher(), v = (x: number, y: number) => g.v([x, y, 0], [0, 0, 1], x, y);
    g.fan([v((s * w) / 2, h), ...Array.from({ length: 10 }, (_, k) => { const q = (k / 9) * (Math.PI / 2); return v((s * w * Math.cos(q)) / 2, h - w / 2 + (w / 2) * Math.sin(q)); })]);
    put(fill, stretch(g, CLOUD[fill]), [], fillTint);
  }
}
/** What is in that frame: two metres of passage in the copy that is `open` there, stone in the other. */
function archWay(own: Put, w: number, h: number, out: number, open: boolean, fill: Stuff, fillTint: V3) {
  own('trim', sweep([[0, out - 0.05], [0, open ? -2 : 0]], along(archPath(w, h, 18))));
  if (open) own('floor', pave(null, steps(-w / 2, w / 2, 1), [0, 1, 2]), [0, OFF, 0, 0, -Math.PI / 2]);
  else own(fill, stretch(pave(arch(w, h, 18), steps(-w / 2, w / 2, 1), steps(0, h, 1)), CLOUD[fill]), [], fillTint);
}
function hatchFrames(kit: Kit) {
  for (const { x, z, n } of Object.values(HATCHES)) {
    const w = x[1] - x[0] - 0.06, h = z[1] - z[0] - 0.06, cx = (x[0] + x[1]) / 2, cz = (z[0] + z[1]) / 2;
    for (const [y, rx] of [[n[1] + OFF, -Math.PI / 2], [n[0] - OFF, Math.PI / 2]]) {
      const put = kit.hand(T(cx, y, cz, 0, rx));
      put('trim', sweep([[0.38, 0], [0.38, 0.02], [0.34, 0.04], [0.03, 0.04], [0, 0.02], [0, -1.02]], square(w, h)));
      put('gold', sweep([[0.21, 0.043], [0.15, 0.043]], square(w, h)));
      put('gold', sweep([[0.03, -0.3], [0, -0.26], [0, -0.2], [0.03, -0.16]].map(([o, q]) => [o - 0.03, q]).reverse(), square(w, h)));
    }
  }
}
interface Bare { wall: Stuff; tint: V3; floor: Stuff; floorTint?: V3; ceiling: Stuff; ceilingTint?: V3 }
type Gap = readonly [half: number, from: number, to: number];
interface Hole { x: readonly [number, number]; z: readonly [number, number] }
/** Walls, floor and ceiling of a room. `bare` names what they are made of; `gaps[k]` is a wall's opening [half width, from, to]. */
function lining(kit: Kit, r: Lined, bare: Bare, gaps: Record<number, Gap>, holes: readonly [floor: Hole | null, ceiling: Hole | null]) {
  for (const k of EIGHT) {
    const g: Gap | undefined = gaps[k], b = r.half(k), put = kit.hand(r.wall(k), r.shade);
    const across = lines(-b, b, 2, [-b + 0.3, b - 0.3, ...(g ? [-g[0], g[0]] : [])]);
    const up = lines(0, r.H, 2.4, [0.18, 0.5, r.H - 0.5, r.H - 0.18, ...(r.name === 'library' ? [4.5, 4.98, 6.02, 6.5] : []), ...(g ? [g[1], g[2]] : [])]);
    put(bare.wall, stretch(pave(null, across, up, g ? (x, y) => Math.abs(x) < g[0] && y > g[1] && y < g[2] : null), CLOUD[bare.wall]), [], bare.tint);
  }
  for (const [mat, tint, up] of [[bare.floor, bare.floorTint, true], [bare.ceiling, bare.ceilingTint, false]] as const) {
    const h = holes[up ? 0 : 1], z = !h ? [] : up ? [-h.z[1], -h.z[0]] : h.z, b = r.A;
    const edge = (must: readonly number[]) => lines(-b, b, 2, [-b + 0.3, b - 0.3, ...must]);
    kit.hand(T(0, up ? r.n[0] + OFF : r.n[1] - OFF, 0, 0, up ? -Math.PI / 2 : Math.PI / 2), r.shade)(mat,
      pave(r.outline, edge(h ? h.x : []), edge(z), h && ((x, y) => x > h.x[0] && x < h.x[1] && y > z[0] && y < z[1])), [], tint);
  }
}
/** A flat band of another stone `from`..`to` metres in from the walls, on the floor (up) or the ceiling. */
function band(kit: Kit, r: Lined, up: boolean, from: number, to: number, mat: Stuff, tint?: string, lift = 0.008) {
  const y = up ? OFF + lift : r.H - OFF - lift;
  for (const k of EIGHT) kit.hand(r.wall(k), r.shade)(mat, moulding(r, k, up ? [[to, 0], [from, 0]] : [[from, 0], [to, 0]], y), [], tint);
}
const star = (r: number) => Array.from({ length: 16 }, (_, k) => { const a = (k / 16) * Math.PI * 2, q = k % 2 ? 0.34 : k % 4 ? 0.6 : 1; return [Math.cos(a) * r * q, Math.sin(a) * r * q]; });

// ---------------------------------------------------------------------------------------------- the rooms

function attic(kit: Kit) {
  const r = ROOM.attic, W = (k: number) => kit.hand(r.wall(k), r.shade), { hand } = kit;
  lining(kit, r, { wall: 'trim', tint: PLASTER, floor: 'plank', ceiling: 'plank', ceilingTint: [1.12, 1.08, 1.05] }, { 0: [2, 2, 6] }, [HATCHES.attic, null]);
  archFrame(W(0).at(0, r.H, 0, 0, 0, Math.PI), 4, 4, 0.2, 'trim', PLASTER);
  for (const k of EIGHT) {
    const put = W(k), b = r.half(k);
    // Planks to the hip, a rail over them, a beam under the ceiling.
    put('plank', pave(null, lines(-b, b, 0.95), [0, 0.2, 0.6, 1.15]), [0, 0, 0.025], '#F2CFA2');
    for (let x = -b + 0.42; x < b - 0.2; x += 0.415) put('plank', sweep([[0.022, 0], [0.01, 0.014], [-0.01, 0.014], [-0.022, 0]], along([[x, 0.3, 1, 0], [x, 1.12, 1, 0]])), [0, 0, 0.025], '#D9AC7A');
    put('beam', grain(moulding(r, k, SKIRT.map(([o, h]) => [o * 0.6, h]), 0)));
    put('beam', grain(moulding(r, k, [[0.05, -0.05], [0.1, -0.02], [0.1, 0.04], [0.05, 0.07], [0, 0.07]], 1.15)));
    put('beam', grain(moulding(r, k, over(CORNICE), r.H, k ? 0 : 2.4)));
    // Its posts, with knees under the ceiling and over the floor.
    const c = hand(r.corner(k), r.shade);
    c('beam', wood(0.3, r.H, 0.3, 0.05), [0, r.H / 2, 0.05]);
    for (const y of [1.2, r.H - 1.2]) { c('iron', board(0.33, 0.09, 0.33), [0, y, 0.05], IRON); c('gold', stud(0.04), [0, y, 0.215]); }
  }
  windowRose(W(4).at(0, 3.3, 0), 1.35, 10);
  windowRose(W(2).at(0, 3.55, 0), 0.8, 8);
  windowArch(W(6).at(1.35, 2.0, 0), 0.9, 2.2); windowArch(W(6).at(-1.35, 2.0, 0), 0.9, 2.2);
  for (const k of [1, 3, 5, 7]) { windowArch(W(k).at(0, 2.6, 0), 1.05, 2.1); curtains(W(k).at(0, 2.6, 0), 1.05, 2.1); }
  for (const k of [1, 2, 3, 4, 5, 6, 7]) flags(W(k).at(0, 5.5, 0), r.half(k) * 2 - 0.4);
  // Rafters let into the ceiling, low enough to walk over, meeting in a ring round the great glass.
  const top = hand(T(0, r.n[1] - OFF, 0, 0, Math.PI / 2), r.shade);
  for (const k of EIGHT) { const a = ((k + 0.5) * Math.PI) / 4; top('beam', wood(0.24, 4.3, 0.17, 0.03), [Math.sin(a) * 4.0, Math.cos(a) * 4.0, 0, 0, 0, -a]); }
  top('beam', grain(sweep([[0.12, 0], [0.12, 0.06], [0.09, 0.08], [-0.09, 0.08], [-0.12, 0.06], [-0.12, 0]], along(roundPath(1.8, 32), true))));
  top('gold', sweep([[0.03, 0.08], [0.02, 0.095], [-0.02, 0.095], [-0.03, 0.08]], along(roundPath(1.8, 32), true)));
  top('beam', grain(sweep([[0.1, 0], [0.1, 0.05], [0.07, 0.075], [-0.07, 0.075], [-0.1, 0.05], [-0.1, 0]], along(EIGHT.map((k) => { const a = ((k + 0.5) * Math.PI) / 4; return [Math.sin(-a) * 4.2, Math.cos(a) * 4.2, Math.sin(-a), Math.cos(a)]; }), true))));
  band(kit, r, true, 0.45, 0.62, 'beam', '#ffffff');
  const lamp = hand(T(3.2, r.n[1], -3.2), r.shade);
  lamp('iron', turned([[0, -0.07], [0.12, -0.06], [0.16, 0]], 16), [], IRON); chain(lamp, 1.15); wheelLight(lamp, 0.5, 1.45, 6, 3); candle(lamp, 0, -1.27, 0, 0.16);
  // His things. The bed's head is under the round window on the right.
  bed(W(2).at(0, 0, 0.1)); desk(W(5).at(0.15, 0, 0.12)); trunk(W(1).at(0.55, 0, 0.14)); longClock(W(3).at(0.1, 0, 0.12)); lampShelf(W(4).at(0, -0.05, 0.05), 2.5); pole(W(1).at(-1.4, 0, 0.1));
  armchair(hand(T(3.75, r.n[0] + OFF, 2.75, -2.5), r.shade)); bookcase(W(7).at(0, 0, 0.12), 2.3, 1.55, 0.42); lantern(W(7).at(0.6, 2.08, 0.35), 1.05);
  telescope(hand(T(1.3, r.n[0] + 0.04, -3.75, Math.PI + 0.45, 0, 0, 1.2), r.shade));
  rug(hand(T(3.4, r.n[0] + OFF, 2.3), r.shade), 1.05); runner(hand(T(0, r.n[0] + OFF, -4.5), r.shade), 2.4, 1.3, '#B5473A');
}

function library(kit: Kit) {
  const r = ROOM.library, W = (k: number) => kit.hand(r.wall(k), r.shade), { hand } = kit, g = GALLERY;
  lining(kit, r, { wall: 'wall', tint: STONE, floor: 'floor', ceiling: 'paint', ceilingTint: HEAVEN }, {}, [HATCHES.library, HATCHES.attic]);
  band(kit, r, true, 0.7, 1.0, 'trim'); band(kit, r, true, 0.82, 0.88, 'gold', undefined, 0.012);
  band(kit, r, false, 0.55, 0.62, 'gold'); band(kit, r, false, 0.24, 0.5, 'trim');
  for (const k of EIGHT) {
    const put = W(k), east = k < 5, c = hand(r.corner(k), r.shade);
    put('trim', moulding(r, k, SKIRT, 0)); put('trim', moulding(r, k, over(CORNICE), r.H));
    if (east) {
      // The gallery's edge goes on round the room as a ledge.
      const s = k === 4 ? [[-2.08, r.half(4)]] : k === 0 ? [[-r.half(0), 2.08]] : [[-r.half(k), r.half(k)]];
      for (const [a, b] of s) { put('trim', block(b - a, 0.2, 0.24, 0.05), [(a + b) / 2, 5.0, 0.11]); put('trim', block(b - a, 0.24, 0.3, 0.06), [(a + b) / 2, 5.92, 0.1]); put('trim', board(b - a, 0.7, 0.1), [(a + b) / 2, 5.45, 0.04], '#F6E3C0'); }
      for (let x = s[0][0] + 0.3; x < s[0][1] - 0.2; x += 0.52) put('gold', slab([[0, -0.16], [0.13, 0], [0, 0.16], [-0.13, 0]], 0.04, 0.02), [x, 5.45, 0.085]);
    }
    // A slim fluted column the whole height, belted in gold at the gallery.
    const ends = [[0.27, 0], [0.27, 0.32], [0.23, 0.38], [0.26, 0.48], [0.19, 0.58]], arc = [-1.95, 1.95];
    c('trim', turned(ends, 10, ...arc), [0, 0, 0.06]); c('trim', turned(over(ends), 10, ...arc), [0, r.H, 0.06]);
    for (const [y0, y1] of [[0.58, 4.88], [6.12, r.H - 0.58]]) { c('trim', turned([[0.19, y0], [0.19, y1]], 20, ...arc, 8), [0, 0, 0.06]); for (const y of [y0 + 0.05, y1 - 0.05]) c('gold', turned([[0.19, -0.045], [0.23, 0], [0.19, 0.045]], 9, ...arc), [0, y, 0.06]); }
    c('trim', turned([[0.2, 4.86], [0.28, 4.94], [0.28, 5.12], [0.24, 5.18], [0.24, 5.82], [0.28, 5.88], [0.28, 6.06], [0.2, 6.14]], 10, ...arc), [0, 0, 0.06]);
  }
  // The gallery: boards on both its faces, a carved edge that reads the same from either.
  const west = clip(r.outline, [[-20, -20], [g.x[1], -20], [g.x[1], 20], [-20, 20]]), xs = lines(-r.A, g.x[1], 0.95), ys = lines(-r.A, r.A, 0.95);
  for (const [y, rx] of [[g.n[1] + OFF, -1], [g.n[0] - OFF, 1]]) {
    const put = hand(T(0, y, 0, 0, (rx * Math.PI) / 2), r.shade);
    put('plank', pave(west, xs, ys)); put('beam', wood(0.3, 13.9, 0.03, 0.012), [g.x[1] - 0.2, 0, 0.008]); put('gold', block(0.05, 13.9, 0.012, 0.004), [g.x[1] - 0.42, 0, 0.004]);
  }
  const edge = hand(T(g.x[1], 29.5, 0, Math.PI / 2), r.shade);
  for (const s of [-1, 1]) { edge('trim', block(13.94, 0.2, 0.22, 0.06), [0, s * 0.42, 0.02]); edge('gold', block(13.94, 0.045, 0.05, 0.015), [0, s * 0.27, 0.05]); }
  edge('trim', block(13.94, 0.8, 0.04, 0.01), [0, 0, 0.01], '#F6E3C0');
  for (let k = -8; k <= 8; k++) { edge('trim', slab(circle(0.21, 14), 0.05, 0.02), [k * 0.8, 0, 0.02]); edge('gold', slab(star(0.18), 0.001), [k * 0.8, 0, 0.075]); }
  const curl = [[0, 0], [0.8, 0], [0.8, -0.12], [0.62, -0.16], [0.4, -0.3], [0.27, -0.52], [0.2, -0.78], [0, -0.86]];
  for (const [z, y, s] of [-1.75, 0.5, 2.75].flatMap((z) => [[z, 5 - OFF, 1], [z, 6 + OFF, -1]])) if (s > 0 || z !== 0.5) {
    const q = hand(T(-r.A, r.n[0] + y, z), r.shade); q('trim', slab(curl, 0.24, 0.03), [0, 0, -s * 0.12, 0, s > 0 ? 0 : Math.PI]); q('gold', ball(0.07, 7, 5), [0.72, -s * 0.13, 0]);
  }
  // Books round the main floor, low ones under the gallery and one row up on it.
  for (const [k, u, w, h] of [[1, -0.35, 3.5, 4.05], [2, 0, 4.9, 4.05], [3, 0, 4.9, 4.05], [4, 0.55, 3.3, 4.05], [5, 0, 4.2, 2.0], [6, 0, 4.6, 2.0], [7, 0, 4.0, 2.0]]) bookcase(W(k).at(u, 0, 0.02), w, h);
  bookcase(W(6).at(0.5, 6 + OFF, 0.02), 3.5, 2.6, 0.5);
  ladder(W(2).at(1.1, 0, 0), 4.1);
  for (const k of [1, 3]) windowArch(W(k).at(0, 6.55, 0), 2.1, 3.7);
  for (const x of [-1.75, 0, 1.75]) windowArch(W(2).at(x, 6.55, 0), 1.15, 3.7);
  windowRose(W(0).at(0.1, 8.45, 0), 1.5, 10); windowArch(W(0).at(0, 1.0, 0), 1.7, 3.4); windowArch(W(4).at(0.45, 6.55, 0), 1.9, 3.7);
  for (const k of [5, 7]) { windowArch(W(k).at(0, 7.1, 0), 1.7, 2.9); windowRound(W(k).at(0, 3.35, 0), 0.72); }
  windowRound(W(6).at(0.5, 9.75, 0), 0.62); for (const x of [-1.1, 1.1]) windowRound(W(6).at(x, 3.2, 0), 0.6);
  const sky = hand(T(0, r.n[1] - OFF, 0, 0, Math.PI / 2), r.shade), hole = HATCHES.attic;
  for (let k = 0; k < 90; k++) {
    const x = (sky.rand() - 0.5) * 12, z = (sky.rand() - 0.5) * 12, s = 0.09 + sky.rand() ** 3 * 0.2;
    if (Math.abs(x) + Math.abs(z) < 8.4 && (x < hole.x[0] - 0.7 || x > hole.x[1] + 0.7 || z < hole.z[0] - 0.7 || z > hole.z[1] + 0.7)) sky('glow', slab(star(s), 0.001), [x, z, 0.004, 0, 0, sky.rand()], STARLIGHT);
  }
  // Lanterns hang where nobody lands: beside the gallery and over it, and on arms along the east.
  for (const [x, z, l, size] of [[-1.65, 5.6, 2.7, 1.7], [-3.3, -5.3, 0.35, 1.2], [-5.7, 3.7, 0.35, 1.2]]) { const q = hand(T(x, r.n[1], z), r.shade); q('iron', turned([[0, -0.07], [0.1, -0.06], [0.14, 0]], 14), [], IRON); chain(q, l); lantern(q.at(0, -l, 0), size); }
  for (const [k, x] of [[2, -0.875], [2, 0.875], [1, -1.9], [1, 1.9], [3, -1.6], [3, 1.6]]) {
    const q = W(k).at(x, 8.7, 0); q('iron', board(0.1, 0.34, 0.03), [0, -0.1, 0.02], IRON); q('iron', board(0.03, 0.035, 0.5), [0, 0, 0.26], IRON); q('iron', board(0.02, 0.025, 0.46), [0, -0.12, 0.2, 0, -0.55], IRON); lantern(q.at(0, -0.01, 0.46), 1.25);
  }
  // The long table where somebody was reading when the tower went over.
  const nook = hand(T(3.55, r.n[0] + OFF, -3.45, -Math.PI / 4 + 0.08), r.shade);
  runner(nook, 3.6, 2.3, '#2F6FA8'); longTable(nook.at(0, 0.02, 0), 2.7);
  chair(nook.at(-0.6, 0.02, 0.85, Math.PI - 0.2)); chair(nook.at(0.3, 0.02, -0.8, 0.1)); chair(nook.at(-1.75, 0.27, 0.95, 0.7, 0, Math.PI / 2)); chair(nook.at(1.95, 0.27, 0.4, -0.9, 0, -Math.PI / 2));
  globe(hand(T(4.9, r.n[0] + OFF, 1.1, 0.4), r.shade));
}

function works(kit: Kit) {
  const r = ROOM.works, W = (k: number) => kit.hand(r.wall(k), r.shade), { hand } = kit;
  lining(kit, r, { wall: 'wall', tint: [1.3, 1.42, 2.1], floor: 'floor', ceiling: 'floor' }, {}, [HATCHES.works, HATCHES.library]);
  for (const k of EIGHT) {
    const put = W(k), c = hand(r.corner(k), r.shade);
    // The stone at rest on the plate fills its corner: no moulding there, and none over it.
    const gap = k === 1 ? 1.5 : 0;
    put('trim', moulding(r, k, SKIRT, 0, gap)); put('trim', moulding(r, k, over(CORNICE), r.H, gap));
    if (gap) for (const s of [-1, 1]) { put('trim', block(0.2, 0.42, 0.26, 0.03), [s * 1.5, 0.21, 0.12]); put('trim', block(0.2, 0.46, 0.3, 0.03), [s * 1.5, r.H - 0.23, 0.14]); }
    c('trim', block(0.56, r.H, 0.4, 0.06), [0, r.H / 2, 0.1]);
    for (const y of [0.9, 3.6, r.H - 3.6, r.H - 0.9]) { c('iron', board(0.62, 0.22, 0.46), [0, y, 0.1], IRON); for (const x of [-0.19, 0.19]) c('gold', stud(0.04), [x, y, 0.33]); }
  }
  for (const k of [1, 3, 5, 7]) windowArch(W(k).at(0, 2.9, 0), 1.7, 4.2);
  // The clock's own train climbs the back wall; two more wheels stand half sunk in the stone.
  const back = W(4);
  gear(back.at(-0.65, 5.0, 0.1), 1.9, 32, 6, 0.16); gear(back.at(1.586, 6.62, 0.12), 0.93, 16, 5, 0.18, 'iron', COPPER); gear(back.at(1.44, 2.93, 0.08), 1.12, 19, 5, 0.14, 'iron', IRON, 0.1);
  gear(back.at(-0.65, 5.0, 0.3), 0.72, 14, 4, 0.12, 'iron', COPPER); gear(back.at(-1.715, 7.56, 0.12), 0.95, 16, 5, 0.12, 'iron', IRON); gear(back.at(-1.68, 2.59, 0.12), 0.8, 14, 4, 0.12, 'gold');
  const side = W(6);
  gear(side.at(0.35, 5.6, 0.08), 1.7, 28, 6, 0.16, 'gold', '#ffffff', 0.05); gear(side.at(-1.445, 3.53, 0.1), 1.12, 18, 5, 0.14, 'iron', COPPER); gear(side.at(1.694, 3.374, 0.1), 0.98, 16, 5, 0.12, 'iron', IRON); gear(side.at(-1.403, 7.52, 0.1), 0.98, 16, 4, 0.12, 'iron', IRON);
  for (const [k, x, y, s] of [[5, 2.0, 3.0, 0.62], [7, -2.0, 6.8, 0.62], [3, -2.05, 6.9, 0.55]]) { gear(W(k).at(x, y, 0, Math.PI / 2, 0, 0), s, 13, 0, 0.14); W(k)('iron', block(0.34, s * 2.5, 0.05, 0.02), [x + 0.07, y, 0.02], IRON); }
  dial(W(0).at(0, 5.2, 0), 1.95);
  pipe(W(0), [[-2.55, 0.1, 0.2], [-2.55, 8.9, 0.2], [2.5, 8.9, 0.2], [2.5, 0.1, 0.2]], 0.1); gauge(W(0).at(2.5, 2.2, 0.28), 0.2);
  pipe(W(7), [[2.4, 0.1, 0.18], [2.4, 2.5, 0.18], [-2.35, 2.5, 0.18], [-2.35, 0.1, 0.18]], 0.085); pipe(W(7), [[2.05, 0.1, 0.18], [2.05, 2.15, 0.18], [-2.0, 2.15, 0.18], [-2.0, 0.1, 0.18]], 0.06, '#9AA3AE'); gauge(W(7).at(0.6, 2.5, 0.26), 0.24);
  pipe(W(5), [[-2.35, 0.1, 0.18], [-2.35, 8.3, 0.18], [2.35, 8.3, 0.18], [2.35, 9.9, 0.18]], 0.09); gauge(W(5).at(-2.35, 3.2, 0.24), 0.17);
  pipe(W(3), [[2.35, 0.1, 0.18], [2.35, 9.9, 0.18]], 0.09); pipe(W(1), [[-2.35, 9.9, 0.18], [-2.35, 7.9, 0.18], [2.35, 7.9, 0.18], [2.35, 9.9, 0.18]], 0.09);
  // The bench stands on the right-hand wall: the corner by the plate is the stone's own.
  workbench(W(2).at(0.1, OFF, 0.02), 3.1); windowRose(W(2).at(0, 5.6, 0), 1.45, 10);
  for (const x of [-2.2, 2.2]) { const q = W(2).at(x, 4.6, 0); q('iron', block(0.03, 0.035, 0.42, 0.01), [0, 0, 0.21], IRON); q('iron', block(0.1, 0.3, 0.03, 0.01), [0, -0.05, 0.02], IRON); lantern(q.at(0, -0.01, 0.38), 1.2); }
}

function hall(kit: Kit) {
  const r = ROOM.hall, W = (k: number) => kit.hand(r.wall(k), r.shade), { hand } = kit;
  lining(kit, r, { wall: 'wall', tint: STONE, floor: 'floor', ceiling: 'floor' }, { 0: [2, 0, 5], 4: [2, 0, 5] }, [null, HATCHES.works]);
  archFrame(W(0), 4, 5, 0.4, 'wall', STONE);
  for (const k of EIGHT) {
    const put = W(k), c = hand(r.corner(k), r.shade), arc = [-1.95, 1.95], ends = [[0.38, 0], [0.38, 0.4], [0.33, 0.48], [0.37, 0.6], [0.29, 0.74]];
    put('trim', moulding(r, k, SKIRT.map(([o, h]) => [o, h * 1.3]), 0, k % 4 ? 0 : 2.42)); put('trim', moulding(r, k, over(CORNICE.map(([o, h]) => [o, h * 1.25])), r.H));
    c('trim', turned(ends, 12, ...arc), [0, 0, 0.06]); c('trim', turned(over(ends), 12, ...arc), [0, r.H, 0.06]);
    c('trim', turned([[0.29, 0.74], [0.29, r.H - 0.74]], 44, ...arc, 16), [0, 0, 0.06]);
    for (const y of [0.8, r.H - 0.8]) c('gold', turned([[0.28, -0.08], [0.35, 0], [0.28, 0.08]], 14, ...arc), [0, y, 0.06]);
  }
  band(kit, r, true, 0.75, 1.15, 'trim'); band(kit, r, true, 0.92, 0.98, 'gold', undefined, 0.012);
  for (const k of [1, 3, 5, 7]) { const put = W(k); windowArch(put.at(0, 2.3, 0), 1.9, 5.7); for (const x of [-2.35, 2.35]) banner(put.at(x, 8.7, 0), 1.45, 6.6); }
  for (const k of [2, 6]) { const put = W(k); (k === 2 ? reliefHourglass : reliefTortoise)(put.at(0, 5.1, 0), 1.75); for (const x of [-2.75, 2.75]) windowArch(put.at(x, 2.6, 0), 0.95, 5.0); }
  for (const k of [0, 4]) { const put = W(k); windowRose(put.at(0, 7.45, 0), 1.25, 10); for (const x of [-2.95, 2.95]) windowArch(put.at(x * 0.99, 3.6, 0), 0.6, 4.2); }
  // The floor's great hourglass, read from the front door.
  const y = r.n[0] + OFF, floor = hand(T(0, y, 0, 0, -Math.PI / 2), r.shade), R = 5.4, disc = (a: number, b: number, lift: number, mat: Stuff, tint?: string) => hand(T(0, y, 0), r.shade)(mat, turned([[a, lift], [b, lift]], 56), [], tint);
  disc(R, 0, 0.006, 'trim'); disc(R + 0.14, R, 0.012, 'gold'); disc(R - 0.55, R - 0.63, 0.012, 'gold'); disc(R + 0.6, R + 0.14, 0.006, 'trim', '#EBCB98'); disc(R + 0.68, R + 0.6, 0.012, 'gold');
  for (let k = 0; k < 24; k++) { const a = (k * Math.PI) / 12; floor('gold', slab(k % 2 ? circle(0.07, 10) : star(0.24), 0.007, 0), [Math.sin(a) * (R - 0.28), Math.cos(a) * (R - 0.28), 0.007]); }
  const h = 7.6, g = glassLines(h), put = (s: Shape, at: Place = [0, 0, 0]) => floor('gold', s, at);
  for (const s of g.sides) put(ribbon(s, 0.17, 0.013));
  for (const s of [-1, 1]) { put(slab([[-2.9, -0.19], [2.9, -0.19], [2.7, 0.19], [-2.7, 0.19]].map(([a, b]) => [a, b * s]), 0.008, 0), [0, (s * h) / 2, 0.006]); put(ribbon([[s * 2.5, -h / 2], [s * 2.5, h / 2]], 0.13, 0.013)); for (const q of [-1, 0, 1]) put(slab(star(0.3), 0.009, 0), [s * 2.5, q * 2.4, 0.007]); }
  put(slab(g.sand, 0.008, 0), [0, 0.02, 0.004]); put(slab([[-0.05, -h * 0.25], [0.05, -h * 0.25], [0.12, h * 0.06], [g.w * 0.62, h * 0.24], [-g.w * 0.62, h * 0.24], [-0.12, h * 0.06]], 0.008, 0), [0, 0, 0.004]);
  // Overhead: a wheel of candles from a boss, and eight flat ribs that are paths for whoever walks up there.
  const top = hand(T(0, r.n[1] - OFF, 0, 0, Math.PI / 2), r.shade);
  const w = HATCHES.works, sun = (a: number, q: number) => Array.from({ length: 24 }, (_, k) => { const t = (k / 24) * Math.PI * 2, l = k % 2 ? 1.05 : k % 4 ? q : a; return [Math.sin(t) * l, Math.cos(t) * l]; });
  top('paint', pave(circle(6.4, 48), lines(-6.4, 6.4, 3, w.x), lines(-6.4, 6.4, 3, w.z), (x, z) => x > w.x[0] && x < w.x[1] && z > w.z[0] && z < w.z[1]), [0, 0, 0.006], HEAVEN);
  top('gold', slab(sun(2.1, 1.6), 0.001), [0, 0, 0.011]); top('trim', slab(circle(1.02, 32), 0.001), [0, 0, 0.014]);
  for (let k = 0; k < 110; k++) {
    const x = (top.rand() - 0.5) * 12, z = (top.rand() - 0.5) * 12, q = Math.hypot(x, z);
    if (q > 2.4 && q < 6.1 && (x < w.x[0] - 0.6 || x > w.x[1] + 0.6 || z < w.z[0] - 0.6 || z > w.z[1] + 0.6)) top('glow', slab(star(0.09 + top.rand() ** 2 * 0.22), 0.001), [x, z, 0.011, 0, 0, top.rand()], STARLIGHT);
  }
  for (const k of EIGHT) { const a = ((k + 0.5) * Math.PI) / 4; top('trim', board(0.5, 2.3, 0.03), [Math.sin(a) * 7.95, Math.cos(a) * 7.95, 0.005, 0, 0, -a]); top('gold', board(0.06, 2.2, 0.03), [Math.sin(a) * 7.95, Math.cos(a) * 7.95, 0.01, 0, 0, -a]); }
  top('trim', sweep([[0.3, 0], [0.3, 0.02], [-0.3, 0.02], [-0.3, 0]], along(roundPath(6.6, 48), true))); top('gold', sweep([[0.05, 0.024], [-0.05, 0.024]], along(roundPath(6.6, 48), true)));
  hand(T(0, r.n[1], 0), r.shade)('gold', turned([[0, -0.2], [0.14, -0.17], [0.2, -0.1], [0.42, -0.07], [0.5, 0]], 24)); wheelLight(hand(T(0, r.n[1], 0), r.shade), 1.42, 1.0, 10, 4);
  for (let k = 0; k < 4; k++) { const a = (k * Math.PI) / 2; hand(T(Math.sin(a) * 1.42, r.n[1] - 0.05, Math.cos(a) * 1.42), r.shade).at(0, 0, 0)('iron', turned([[0.014, -0.92], [0.014, 0]], 6), [], IRON); }
  alcove(kit, r);
}
/** The treasure's alcove: six metres of ribbed passage under a painted sky, a rose window at its end. */
function alcove(kit: Kit, r: Lined) {
  const put = kit.hand(r.wall(4)), D = 6, zs = lines(0, D, 1);
  put('trim', sweep([[0.55, 0], [0.55, 0.24], [0.47, 0.34], [0.38, 0.34], [0.34, 0.4], [0.06, 0.4], [0.02, 0.36], [0.02, 0]], square(4, 10).slice(0, 3)), [0, 0, 0]);
  for (const s of [-1, 1]) put('wall', pave(null, s < 0 ? zs : zs.map((z) => -z).reverse(), steps(0, 5, 1)), [s * 1.97, 0, 0, -s * Math.PI / 2], STONE);
  put('paint', pave(null, steps(-2, 2, 1), zs.map((z) => -z).reverse()), [0, 4.98, 0, 0, Math.PI / 2], HEAVEN); put('floor', pave(null, steps(-2, 2, 1), zs), [0, OFF, 0, 0, -Math.PI / 2]);
  put('wall', pave(null, steps(-2, 2, 1), steps(0, 5, 1)), [0, 0, -D + 0.02], STONE);
  for (const z of [-0.12, -1.75, -3.1, -4.45, -5.8]) {
    for (const s of [-1, 1]) { put('trim', board(0.07, 4.9, 0.26), [s * 1.945, 2.45, z]); for (const y of [4.2, 0.5]) put('gold', board(0.075, 0.1, 0.28), [s * 1.942, y, z]); }
    put('trim', board(3.94, 0.07, 0.26), [0, 4.955, z]);
  }
  windowRose(put.at(0, 2.9, -D + 0.02), 1.3, 10);
  for (let k = 0; k < 22; k++) put('glow', slab(star(0.07 + put.rand() * 0.12), 0.001), [(put.rand() - 0.5) * 3.4, 4.975, -0.5 - put.rand() * 5, 0, Math.PI / 2, 0], STARLIGHT);
}

// ---------------------------------------------------------------------------------------------- putting it together

function dress(name: Stuff): THREE.Material {
  switch (name) {
    case 'paint': return plain('tower-paint', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 }));
    case 'iron': return plain('tower-iron', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.55 }));
    case 'glow': return plain('tower-glow', () => new THREE.MeshBasicMaterial({ vertexColors: true }));
    default: return surface(name, { vertexColors: true });
  }
}
const fired = ({ bins }: Kit) => Object.fromEntries([...bins].map(([name, b]) => [name, clay({ position: [b.p, 3], normal: [b.n, 3], uv: [b.u, 2], color: [b.c, 3] }, b.i)]));
const meshes = (made: Record<string, Clay>) => Object.entries(made).map(([name, c]) => [name, shaped(c)] as [Stuff, THREE.BufferGeometry]);
/** The four rooms' shapes, one a material. */
export function insideClay(): Record<string, Clay> {
  const kit = makeKit(11);
  attic(kit); library(kit); works(kit); hall(kit); hatchFrames(kit);
  return fired(kit);
}
const LAMP = { attic: [8, 14], library: [12, 18], works: [11, 16], hall: [14, 20] };
/** The four rooms in the tower's own frame. `copy`: 'up' has the way in and the open front door, 'down' has stone there. `twin`: the
 *  other copy, whose shapes this one shares. */
export function buildInside(copy: Copy, made?: Record<string, Clay>, twin?: THREE.Group): THREE.Group {
  const shared: ReturnType<typeof meshes> = twin ? twin.userData.shared : meshes(made ?? insideClay());
  const own = makeKit(7), group = new THREE.Group(), open = copy === 'up', { attic: top, hall: foot } = ROOM;
  archWay(own.hand(top.wall(0), top.shade).at(0, top.H, 0, 0, 0, Math.PI), 4, 4, 0.2, open, 'trim', PLASTER);
  archWay(own.hand(foot.wall(0), foot.shade), 4, 5, 0.4, open, 'wall', STONE);
  group.name = `tower-inside-${copy}`;
  group.userData.shared = shared;
  for (const [name, geo] of [...shared, ...meshes(fired(own))]) {
    const mesh = new THREE.Mesh(geo, dress(name));
    mesh.name = `inside-${name}`;
    mesh.receiveShadow = name !== 'glow';
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
  }
  return group;
}

type Stood = readonly [room: RoomName, wall: number, along: number, out: number, width: number, height: number, depth: number, from?: number];
/** What a player can walk into or stand on, in the own frame: half sizes, middle, and a turn about n. A room's four slanted
 *  walls, then the furniture, measured in its wall's frame: [room, wall, along, out from the wall, width, height, depth]. */
export const insideSolids: readonly Solid[] = ([
  ...Object.values(ROOM).flatMap((r) => [1, 3, 5, 7].map((k): Solid => {
    const q = (k * Math.PI) / 4, d = r.dist(k) + 0.25;
    return { room: r.name, half: [r.half(k) + 0.2, r.H / 2, 0.25], at: [Math.sin(q) * d, (r.n[0] + r.n[1]) / 2, Math.cos(q) * d], turnY: q };
  })),
  ...([
    ['attic', 2, 0, 0.1, 1.66, 0.72, 2.44], ['attic', 5, 0.15, 0.12, 1.5, 0.82, 0.72], ['attic', 1, 0.55, 0.14, 1.1, 0.68, 0.66], ['attic', 3, 0.1, 0.12, 0.7, 2.4, 0.44], ['attic', 7, 0, 0.12, 2.4, 1.55, 0.48],
    ['library', 1, -0.35, 0, 3.65, 4.05, 0.66], ['library', 2, 0, 0, 5.05, 4.05, 0.66], ['library', 3, 0, 0, 5.05, 4.05, 0.66], ['library', 4, 0.55, 0, 3.45, 4.05, 0.66],
    ['library', 5, 0, 0, 4.35, 2, 0.66], ['library', 6, 0, 0, 4.75, 2, 0.66], ['library', 7, 0, 0, 4.15, 2, 0.66], ['library', 6, 0.5, 0, 3.65, 2.6, 0.6, 6],
    ['works', 2, 0.1, 0, 3.1, 0.94, 0.76],
  ] satisfies Stood[]).map(([room, k, u, out, w, h, d, from = 0]: Stood): Solid => {
    const r = ROOM[room], q = (k * Math.PI) / 4, f = r.dist(k) - out - d / 2;
    return { room, half: [w / 2, h / 2, d / 2], at: [Math.sin(q) * f - Math.cos(q) * u, r.n[0] + from + h / 2, Math.cos(q) * f + Math.sin(q) * u], turnY: q };
  }),
  { room: 'attic', half: [0.45, 0.4, 0.45], at: [3.75, 37.4, 2.75], turnY: -2.5 },
  { room: 'library', half: [1.36, 0.42, 0.53], at: [3.55, 24.44, -3.45], turnY: -Math.PI / 4 + 0.08 },
] satisfies Solid[]).map((b) => Object.freeze(b));
export interface Lamp { room: RoomName; at: V3; color: string; intensity: number; reach: number }
/** Where the rooms' light comes from: in front of the glowing things, halfway up, so that floor and ceiling get the same. */
export const LAMPS: readonly Lamp[] = ([
  ['attic', 3.4, 40, -2.6], ['attic', -3.2, 40, -3], ['attic', 1.6, 40, 3.4],
  ['library', 3.6, 27.4, -2.2], ['library', 3.2, 32.2, 2.2], ['library', -4.4, 32.4, 0.4],
  ['works', 0.6, 17, -4.4], ['works', 4.4, 17, 3], ['works', -4.2, 17, 3],
  ['hall', 5.4, 5, 1.2], ['hall', -5.4, 5, 1.2], ['hall', 0, 4.4, -9.2],
] as const).map(([room, ...at]) => Object.freeze({ room, at: Object.freeze(at), color: '#FFDDAA', intensity: LAMP[room][0], reach: LAMP[room][1] }));
