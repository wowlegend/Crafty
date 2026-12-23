// ship.mjs: every part of the ship, in her own space (shipShape.js). `build()` returns the meshes build.mjs bakes and packs:
// body (all that never moves), glow (lit glass), and one mesh for each thing the game turns, about its own pivot.
import * as THREE from 'three';
import { readFileSync } from 'node:fs';
import { BOW_Z, STERN_Z, DECK, RAIL, STEPS, MAST, WHEEL, GUN, halfBeam } from '../../../src/ship/shipShape.js';
import { COILS, RIG, SOLIDS } from '../../../src/ship/shipRig.js';
import { Mesh, along, box, clamp, clay, curve, lathe, mirrored, mix, move, plank, plate, rnd, slack, smooth, stuff, sweep, tube, v3 } from './kit.mjs';
import { KEEL_Y, bowStations, deckOf, hull, hullNormal, railTop, sheer, stations, sternHalf, sternZ, transom } from './hull.mjs';

const EMB = JSON.parse(readFileSync(new URL('./emblem.json', import.meta.url)));
const PLANK = 0.21;
const MIRROR = new THREE.Matrix4().makeScale(-1, 1, 1);
const GAP = RAIL.gapZ;
const TAR_Y = 0.17, LINE_Y = 0.25, BAND = 0.44;

// ---- helpers on her skin ---------------------------------------------------------------------------------------------
/** Stations `zs` with a plank's end wherever the row's own length calls for one: [zn, metres], split into planks. */
function planksAlong(zs, at) {
  const phase = rnd() * 2.4;
  let L = 0, last = at(zs[0]).clone();
  const pts = [[zs[0], phase]];
  const out = [];
  for (let i = 1; i < zs.length; i++) {
    const p = at(zs[i]), d = p.distanceTo(last), a = phase + L, b = a + d;
    for (let j = Math.floor(a / 2.4) + 1; j * 2.4 < b - 1e-4; j++) {
      const z = mix(zs[i - 1], zs[i], (j * 2.4 - a) / d);
      pts.push([z, j * 2.4]); out.push(pts.splice(0)); pts.push([z, j * 2.4]);
    }
    pts.push([zs[i], b]); L += d; last = p.clone();
  }
  out.push(pts);
  return out;
}

/** One row of planks on her side between two lines, painted by height: bands are [from, to, colour]. */
function row(m, zs, lo, hi, bands, { off = 0, inside = false, spread = 0.09, k0 = null } = {}) {
  const at = (z) => hull(z, (lo(z) + hi(z)) / 2);
  for (const pl of planksAlong(zs, at)) {
    const base = plank('honey', spread);
    const tone = 1 + (rnd() * 2 - 1) * spread;
    for (const [b0, b1, colour] of bands) {
      const s = { ...stuff(base.row, colour, tone), row: base.row };
      let prev = null;
      for (const [z, u] of pl) {
        const y0 = lo(z), y1 = Math.max(y0, hi(z)), n = hullNormal(z, (y0 + y1) / 2);
        const pair = [clamp(b0, y0, y1), clamp(b1, y0, y1)].map((y) => {
          const p = hull(z, y).clone(), nn = hullNormal(z, y, v3());
          p.addScaledVector(inside ? n : nn, off);
          if (p.x < 0) p.x = 0;
          const wet = colour === 'honey' && !inside ? mix(0.7, 1, smooth(0.2, 1.05, y - (sheer(z) - 1.3) * 0.6)) : 1;
          return m.vert(p, inside ? nn.negate() : nn, s, u, clamp((y - (k0 ? k0(z) : y0)) / Math.max(0.03, k0 ? PLANK : y1 - y0)), wet);
        });
        if (prev) m.quad(prev[0], prev[1], pair[1], pair[0]);
        prev = pair;
      }
    }
  }
}

/** Bend a flat thing (x toward the bow, y up, z out) onto her side at (zn, y). */
const bendSide = (z0, y0) => (p, n) => {
  const [nx, ny, nz] = [n.x, n.y, n.z], out = p.z, zn = z0 - p.x, y = y0 + p.y;
  const N = hullNormal(zn, y, v3()), at = hull(zn, y, v3());
  const T = v3(0, 0, -1).addScaledVector(N, N.z).normalize(), U = T.clone().cross(N); if (U.y < 0) U.negate();
  p.copy(at).addScaledVector(N, out);
  n.copy(T).multiplyScalar(nx).addScaledVector(U, ny).addScaledVector(N, nz).normalize();
};
/** Bend a flat thing (x to starboard, seen from astern; y up; z aft) onto the transom at (x0, y0). */
const bendStern = (x0, y0) => (p, n) => {
  const [nx, ny, nz] = [n.x, n.y, n.z], out = p.z, x = x0 + p.x, y = y0 + p.y, s = clamp(x / sternHalf(y), -1.1, 1.1), e = 0.01;
  const at = transom(s, y, v3()), dx = transom(s + e, y, v3()).sub(at).normalize(), dy = transom(s, y + e, v3()).sub(at); dy.x = 0; dy.normalize();
  const N = dx.clone().cross(dy).normalize(); if (N.z < 0) N.negate();
  p.set(x, at.y, at.z).addScaledVector(N, out);
  n.copy(dx).multiplyScalar(nx).addScaledVector(dy, ny).addScaledVector(N, nz).normalize();
};
export const ring = (n, f) => Array.from({ length: n }, (_, i) => f(i / n * Math.PI * 2, i));
export const circle = (r, n = 12) => ring(n, (a) => [Math.cos(a) * r, Math.sin(a) * r]);
/** An outline with a round top: half width, straight height, from y = 0. */
export const arch = (hw, h, n = 8) => [[-hw, 0], [hw, 0], ...Array.from({ length: n + 1 }, (_, i) => { const a = i / n * Math.PI; return [Math.cos(a) * hw, h + Math.sin(a) * hw * 0.8]; })];

/** The frame round such an arch, `w` wide and open at the foot. */
export const archFrame = (hw, h, w, n = 10) => [...arch(hw + w, h, n).slice(1), [-hw - w, 0], [-hw, 0], ...arch(hw, h, n).slice(2).reverse(), [hw, 0]];

// ---- the hull --------------------------------------------------------------------------------------------------------
function hullSides(m) {
  const zs = [...bowStations(20), -0.15, 0.7, ...stations(1, STERN_Z, 0.6)];
  // strakes of even width amidships, found by walking her round
  const G = []; let g = 0, last = null;
  for (let i = 0; i <= 200; i++) { const p = hull(0, mix(KEEL_Y, sheer(0), i / 200)); if (last) g += p.distanceTo(last); last = p.clone(); G.push(g); }
  const n = Math.round(g / 0.25), ds = [];
  for (let j = 0; j <= n; j++) { const t = j / n * g; let i = G.findIndex((x) => x >= t - 1e-9); if (i < 0) i = 200; ds.push(i / 200); }
  const yAt = (d) => (z) => mix(KEEL_Y, sheer(z), d);
  const side = new Mesh();
  for (let j = 0; j < n; j++) row(side, zs, yAt(ds[j]), yAt(ds[j + 1]), [[-9, TAR_Y, 'tar'], [TAR_Y, LINE_Y, 'cream'], [LINE_Y, 9, 'honey']]);
  // over the sheer: two painted planks between gold beads, then bare planks to the rail
  const parts = [bowStations(20).filter((z) => z < -4.9 || z > -3.6).concat([-4.65, -4.4, -4.2, -4.0, -3.75]).sort((a, b) => a - b), [GAP[0], GAP[1]], [GAP[1], 1.4, 2.05, 2.25, 2.45, 2.65, 2.85, 3.05, 3.25, ...stations(3.8, STERN_Z, 0.6)]];
  parts.forEach((zz, q) => {
    const top = (z) => (q === 1 ? DECK.waist + 0.02 : railTop(z) - 0.03);
    for (let j = 0; j < 11; j++) {
      const w = j < 2 ? BAND / 2 : PLANK, y0 = j < 2 ? j * w : BAND + (j - 2) * PLANK;
      row(side, zz, (z) => Math.min(top(z), sheer(z) + y0), (z) => Math.min(top(z), sheer(z) + y0 + w), [[-9, 99, j < 2 ? 'crimson' : 'honey']], { k0: (z) => sheer(z) + y0, spread: j < 2 ? 0.05 : 0.09 });
    }
  });
  // wale and beads, swept along her
  const line = (up, z0, z1, out = 0) => {
    const list = z0 < -8.9 ? [...bowStations(20).filter((z) => z <= z1), ...(z1 > -1 ? [0, ...stations(1, z1, 0.7)] : [])] : stations(z0, z1, 0.7);
    return list.map((z) => { const y = sheer(z) + up, N = hullNormal(z, y, v3()); const p = hull(z, y, v3()).addScaledVector(N, out); p.x = Math.max(p.x, 0); return { p, x: N, y: v3(0, 1, 0).addScaledVector(N, -N.y).normalize() }; });
  };
  const half = (r, up = r, k = 4) => [...Array.from({ length: k + 1 }, (_, i) => { const a = -Math.PI / 2 + i / k * Math.PI; return [Math.cos(a) * r, Math.sin(a) * up]; }), [-0.02, up], [-0.02, -up]];
  side.add(sweep([[-0.02, -0.13], [0.05, -0.115], [0.075, -0.07], [0.075, 0.07], [0.05, 0.115], [-0.02, 0.13]], line(-0.17, BOW_Z, STERN_Z), stuff('beam', 'beamDark', 1.15)));
  side.add(sweep(half(0.032, 0.036), line(0.0, BOW_Z, STERN_Z), stuff('gold', 'gold')));
  side.add(sweep(half(0.028, 0.032), line(BAND, BOW_Z, GAP[0]), stuff('gold', 'gold')));
  side.add(sweep(half(0.028, 0.032), line(BAND, GAP[1], STERN_Z), stuff('gold', 'gold')));
  m.add(side).add(side, MIRROR);
}

/** A cut stud: a low four-sided gem, `w` by `h`. */
function stud(w, h, d, s) {
  const m = new Mesh(), P = [v3(-w, 0, 0), v3(0, -h, 0), v3(w, 0, 0), v3(0, h, 0)], top = v3(0, 0, d);
  P.forEach((a, i) => { const b = P[(i + 1) % 4], n = b.clone().sub(a).cross(top.clone().sub(a)).normalize(), q = [a, b, top].map((p, j) => m.vert(p, n, s, p.x, 0.3 + 0.2 * j)); m.tri(...q); });
  return m;
}
/** Gilt studs along the painted band, down both sides and across the stern. */
function studs(m) {
  const gold = stuff('gold', 'gold'), o = new Mesh();
  for (let z = -8.35; z < 8; z += 0.82) if (z < GAP[0] - 0.2 || z > GAP[1] + 0.1) o.add(stud(0.085, 0.062, 0.035, gold), null, bendSide(z, sheer(z) + BAND / 2));
  m.add(o).add(o, MIRROR);
  for (let i = -3; i <= 3; i++) m.add(stud(0.085, 0.062, 0.035, gold), null, bendStern(i * 0.64, 2.97));
}

/** Inside the bulwarks, over each deck. */
function bulwarkInside(m) {
  const s = new Mesh(), T = RAIL.thick;
  const runs = [[bowStations(20).filter((z) => z < DECK.foreZ - 0.05).concat([DECK.foreZ]), DECK.fore], [[DECK.foreZ, -4.2, -3.9, -3.6, -3, -2.3, -1.7, GAP[0]], DECK.waist], [[GAP[1], 1.3, 1.9, 2.3, 2.6, 2.9, DECK.quarterZ], DECK.waist], [stations(DECK.quarterZ, STERN_Z, 0.55), DECK.quarter]];
  for (const [zs, y0] of runs) for (let j = 0; j < 12; j++) {
    const lo = y0 - 0.02 + j * PLANK;
    if (lo > 4) break;
    const top = (z) => railTop(z) - 0.03;
    row(s, zs, (z) => Math.min(top(z), lo), (z) => Math.min(top(z), lo + PLANK), [[-9, 99, 'honeyLight']], { off: -T, inside: true, k0: () => lo, spread: 0.07 });
  }
  m.add(s).add(s, MIRROR);
}

/** The rounded rail along the top, both sides and over the stern, with the posts that end it. */
function rail(m) {
  const shape = [[-0.15, -0.035], [-0.165, 0.0], [-0.15, 0.04], [-0.09, 0.062], [0, 0.068], [0.09, 0.062], [0.15, 0.04], [0.165, 0], [0.15, -0.035]];
  const wood = stuff('beam', 'beam', 1.05);
  const at = (z) => {
    const y = railTop(z), N = hullNormal(z, y - 0.05, v3()); N.y = 0; N.normalize();
    const p = hull(z, y, v3()).addScaledVector(N, -RAIL.thick / 2); if (z < BOW_Z + 1e-6) p.x = 0;
    const e = 0.03, T = hull(Math.min(STERN_Z, z + e), railTop(z + e), v3()).sub(hull(Math.max(BOW_Z, z - e), railTop(z - e), A0)).normalize();
    const up = T.cross(N).normalize(); if (up.y < 0) up.negate(); if (z < BOW_Z + 0.2) up.set(0, 1, 0);
    return { p, x: N, y: up };
  };
  const A0 = v3();
  const fwd = [...bowStations(26), -0.99].filter((z) => z <= GAP[0]).flatMap((z) => (z > -4.9 && z < -3.4 ? [z] : [z])).concat([-4.75, -4.65, -4.5, -4.35, -4.2, -4.05, -3.9, -3.75]).sort((a, b) => a - b);
  const right = fwd.map(at), left = right.slice(1).reverse().map((f) => ({ p: f.p.clone().setX(-f.p.x), x: v3(-f.x.x, 0, f.x.z).negate(), y: f.y.clone().setX(-f.y.x) }));
  right[0].x = v3(0, 0, -1);
  const turned = right.map((f) => ({ ...f }));
  const all = [...left.map((f) => ({ ...f, x: f.x.clone().negate() })), ...turned];
  m.add(sweep(shape, all, wood));
  const aftZ = [GAP[1], 1.2, 1.6, 2.0, 2.15, 2.3, 2.45, 2.6, 2.75, 2.9, 3.05, 3.2, ...stations(3.5, STERN_Z, 0.7)];
  const aft = sweep(shape, aftZ.map(at), wood);
  m.add(aft).add(aft, MIRROR);
  // over the stern
  const S = 28;
  const over = Array.from({ length: S + 1 }, (_, i) => { const s = mix(-1, 1, i / S), y = taffrail(s), p = transom(s, y, v3()); p.z -= RAIL.thick / 2; return { p, x: v3(0, 0, 1), y: v3(0, 1, 0) }; });
  m.add(sweep(shape, over, wood));
  // the posts at the gangway and the stern corners
  const post = (x, z, y0, y1, w = 0.2) => {
    m.add(box(w, y1 - y0, w, stuff('beam', 'beam', 0.95), { bevel: 0.02 }), move(x, (y0 + y1) / 2, z));
    m.add(box(w + 0.07, 0.055, w + 0.07, stuff('gold', 'gold'), { bevel: 0.018 }), move(x, y1 + 0.02, z));
    m.add(lathe([[0, 0.175], [0.038, 0.167], [0.068, 0.143], [0.085, 0.108], [0.085, 0.07], [0.066, 0.036], [0.045, 0.02], [0.06, 0]], stuff('gold', 'gold'), { sides: 12 }), move(x, y1 + 0.045, z));
  };
  for (const s of [-1, 1]) {
    for (const z of [GAP[0] - 0.02, GAP[1] + 0.02]) post(s * (hull(z, 2).x - RAIL.thick / 2), z, DECK.waist - 0.05, DECK.waist + RAIL.height + 0.06);
    const c = transom(1, taffrail(1), v3());
    post(s * (c.x - 0.06), c.z - 0.06, 3.3, taffrail(1) + 0.12, 0.22);
  }
}
/** The stern's top edge: level at the corners, swept up in the middle. */
const taffrail = (s) => DECK.quarter + RAIL.height + 0.5 * (1 - smooth(0.14, 0.82, Math.abs(s)));

function stern(m, glow) {
  const cols = 12;
  const bands = (y) => (y < 1.5 ? 'honey' : y < 2.74 ? 'teal' : y < 3.19 ? 'crimson' : 'honey');
  const cut = [0.3, 0.5, 0.7, 0.9, 1.1, 1.3, 1.5, 1.71, 1.92, 2.13, 2.34, 2.54, 2.75, 2.97, 3.19, 3.4, 3.61, 3.82, 4.03, 4.24, 4.45];
  const face = (inside) => {
    for (let j = 0; j + 1 < cut.length; j++) {
      const [lo, hi] = [cut[j], cut[j + 1]];
      if (inside && hi < DECK.quarter) continue;
      const colour = inside ? 'honeyLight' : bands((lo + hi) / 2);
      const s = plank(colour, 0.07), u0 = rnd() * 2.4;
      let prev = null;
      for (let i = 0; i <= cols; i++) {
        const t = mix(-1, 1, i / cols), top = taffrail(t) - 0.02;
        const pair = [Math.min(lo, top), Math.min(hi, top)].map((y) => {
          const p = transom(t, y, v3()), n = v3(0, 0, 0);
          bendStern(p.x, y)(v3(), n.set(0, 0, 1));
          if (inside) { p.z -= RAIL.thick; p.x *= 0.96; n.negate(); }
          return m.vert(p, n, s, u0 + p.x * 0.98, (y - lo) / (hi - lo));
        });
        if (prev) m.quad(prev[0], prev[1], pair[1], pair[0]);
        prev = pair;
      }
    }
  };
  face(false); face(true);
  const gold = stuff('gold', 'gold'), dark = stuff('beam', 'beamDark', 1.1);
  const moulding = (y, r, s, drop = 0) => {
    const pts = Array.from({ length: 17 }, (_, i) => { const t = mix(-1, 1, i / 16), yy = y - drop * (1 - t * t), p = transom(t, yy, v3()); return { p, x: v3(0, 0, 1), y: v3(0, 1, 0) }; });
    m.add(sweep([[-0.02, -r], [r * 0.6, -r * 0.85], [r, 0], [r * 0.6, r * 0.85], [-0.02, r]], pts, s, { hard: 70 }));
  };
  moulding(1.5, 0.07, dark, 0.1); moulding(1.585, 0.035, gold, 0.1);
  moulding(2.75, 0.04, gold); moulding(3.19, 0.034, gold);
  // the lit windows
  const win = (x, y, hw, h) => {
    const b = bendStern(x, y);
    m.add(plate(archFrame(hw, h, 0.07), 0.075, gold, { bevel: 0.02 }), null, b);
    m.add(box(hw * 2 + 0.24, 0.06, 0.13, gold, { bevel: 0.018 }), move(0, -0.045, 0.04), b);
    m.add(box(0.026, h + hw * 0.75, 0.05, gold, { bevel: 0.008 }), move(0, (h + hw * 0.75) / 2, 0.025), b);
    m.add(box(hw * 2, 0.026, 0.05, gold, { bevel: 0.008 }), move(0, h * 0.62, 0.025), b);
    glow.add(pane(arch(hw + 0.01, h, 10)), move(0, 0, 0.018), b);
  };
  for (const [x, hw, h] of [[0, 0.25, 0.62], [-0.72, 0.25, 0.58], [0.72, 0.25, 0.58], [-1.38, 0.2, 0.5], [1.38, 0.2, 0.5]]) win(x, 1.79 + Math.abs(x) * 0.03, hw, h);
  for (const x of [-1.74, -1.06, -0.36, 0.36, 1.06, 1.74]) {
    const col = lathe([[0.075, 0], [0.075, 0.06], [0.05, 0.09], [0.042, 0.5], [0.05, 0.93], [0.08, 0.97], [0.08, 1.04]], gold, { sides: 10 });
    m.add(col, null, (p, n) => { const y = 1.63 + p.y; const q = v3(p.x, 0, p.z * 0.7 + 0.01); const nn = n.clone(); bendStern(x, y)(q, nn); p.copy(q); n.copy(nn); });
  }
  // the mark, carved over them
  const k = 0.345, y0 = 3.77, on = bendStern(0, y0), soot = stuff('paint', 'soot');
  const sk = (pts) => pts.map(([a, b]) => [a * k, b * k]), flip = (l) => l.map(([a, b]) => [-a, b]);
  m.add(plate(circle(0.475, 30), 0.03, stuff('paint', 'crimsonDeep', 1.1), { bevel: 0.01 }), null, on);
  m.add(plate(circle(0.5, 30), 0.065, gold, { bevel: 0.024, holes: [circle(0.435, 30)] }), null, on);
  m.add(plate(sk(curve(mirrored(EMB.skull), { k: 4 })), 0.1, gold, { bevel: 0.026, hard: 60 }), null, on);
  for (const f of [(l) => l, flip]) {
    m.add(plate(sk(f(curve(EMB.eye, { k: 3 }))), 0.106, soot, { bevel: 0.004 }), null, on);
    m.add(plate(sk(f(curve(EMB.ear, { k: 2 }))), 0.106, stuff('gold', 'goldDeep', 0.55), { bevel: 0.004 }), null, on);
  }
  m.add(plate(sk(curve(mirrored(EMB.nose), { k: 3 })), 0.107, soot, { bevel: 0.004 }), null, on);
  m.add(tube(curve(EMB.mouth, { closed: false, k: 4 }).map(([a, b]) => v3(a * k, b * k, 0.1)), 0.011, soot, { sides: 5 }), null, on);
  for (const x of EMB.teeth) m.add(box(0.013, 0.062, 0.02, soot, { bevel: 0.004 }), move(x * k, (-0.62 + x * x * 0.9) * k, 0.097), on);
  // scrolls either side of the mark
  for (const side of [-1, 1]) {
const tail = [v3(side * 1.98, 3.34 - y0, 0.02), v3(side * 1.62, 3.38 - y0, 0.02), v3(side * 1.28, 3.42 - y0, 0.02)];
    const S = [...tail, ...Array.from({ length: 22 }, (_, i) => { const t = i / 21, a = -Math.PI / 2 - t * Math.PI * 2.6, r = 0.15 * (1 - t * 0.8); return v3(side * (0.92 - Math.cos(a) * r), 3.57 - y0 + Math.sin(a) * r, 0.02 + t * 0.02); })];
    m.add(tube(S, (k) => 0.022 + 0.022 * Math.sin(clamp(k * 1.1) * Math.PI) ** 0.7, gold, { sides: 7, caps: true }), null, bendStern(0, y0));
  }
}
/** A sheet of lit glass: its own little picture, the leaded half. */
export function pane(line, right = false) {
  const m = new Mesh(), xs = line.map((p) => p[0]), ys = line.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const idx = line.map(([x, y]) => { m.p.push(x, y, 0); m.n.push(0, 0, 1); m.uv.push((clamp((x - x0) / (x1 - x0), 0.02, 0.98) + (right ? 1 : 0)) / 2, 1 - clamp((y - y0) / (y1 - y0), 0.02, 0.98)); m.c.push(1, 1, 1); return m.count - 1; });
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(line.map((p) => new THREE.Vector2(...p)), [])) m.tri(idx[a], idx[b], idx[c]);
  return m;
}

/** Keel, stem and sternpost: one long timber round her middle line. */
function backbone(m) {
  const wood = stuff('beam', 'tar', 1.2);
  const t = 0.2, zy = [];
  const stem = (y) => hull(BOW_Z, y).z;
  const ys = [-1.13, -1.05, -0.9, -0.6, -0.2, 0.3, 0.8, 1.3, 1.8, 2.3, 2.8, 3.06];
  for (const y of ys) zy.push([stem(y) - 0.13 - 0.05 * smooth(-0.5, 1.5, y), y]);
  const back = ys.map((y) => [stem(y) + 0.1, y]).reverse();
  const plateYZ = (line, w, s, o = {}) => { // an outline in (z, y), `w` thick across her
    const p = plate(line, w / 2, s, { bevel: 0.03, ...o });
    const r = new THREE.Matrix4().makeBasis(v3(0, 0, 1), v3(0, 1, 0), v3(1, 0, 0));
    m.add(p, r); m.add(p, r.clone().premultiply(MIRROR));
  };
  plateYZ([...zy, ...back], t, stuff('beam', 'beamDark', 1.1), { grain: 'y', hard: 50 });
  plateYZ([[-5.9, -1.3], [7.2, -1.3], [7.2, -1.1], [-5.6, -1.1], [-6.05, -1.18]].map(([z, y]) => [z, y]), 0.18, wood);
  plateYZ([[7.16, -1.3], [7.36, -1.3], [7.44, 0.9], [7.2, 0.9]], 0.2, wood, { grain: 'y' });
  // the knee of the head, sweeping out to carry the figure
  const knee = curve([[-7.75, 0.05, 1], [-8.35, 0.6], [-8.95, 1.28], [-9.45, 1.72], [-9.98, 1.96], [-10.5, 2.05], [-10.86, 2.24], [-10.82, 2.46], [-10.62, 2.44], [-10.58, 2.3], [-10.36, 2.2], [-9.95, 2.18], [-9.5, 2.1], [-9.12, 2.12, 1], [-8.85, 1.3], [-8.3, 0.4]], { k: 4 });
  plateYZ(knee, 0.17, stuff('beam', 'beam', 0.95), { hard: 60 });
  const edge = curve([[-8.42, 0.52], [-9.02, 1.22], [-9.5, 1.64], [-10.0, 1.87], [-10.5, 1.96], [-10.86, 2.12]], { closed: false, k: 5 }).map(([z, y]) => v3(0, y, z));
  m.add(tube(edge, 0.034, stuff('gold', 'gold'), { sides: 7, caps: true }));
  for (const s of [-1, 1]) m.add(lathe([[0.125, 0], [0.12, 0.02], [0.085, 0.03], [0.07, 0.022], [0.045, 0.035], [0, 0.045]], stuff('gold', 'gold'), { sides: 16, up: false }), move(s * 0.082, 2.33, -10.72, 0, 0, -s * Math.PI / 2));
  // the gilded rails of the head: each leaves the bow along her side and closes in under the figure
  for (const s of [-1, 1]) for (const [z0, up, y1, r] of [[-7.9, BAND, 2.27, 0.04], [-8.0, -0.02, 2.06, 0.046]]) {
    const p = hull(z0, sheer(z0) + up, v3()), q = hull(z0 - 0.15, sheer(z0 - 0.15) + up, v3()), t = q.sub(p).normalize(), e = v3(0.05, y1, -10.66);
    p.addScaledVector(hullNormal(z0, p.y, v3()), 0.01);
    const c = new THREE.CubicBezierCurve3(p, p.clone().addScaledVector(t, 0.75), v3(0.34, y1 - 0.16, -9.75), e).getPoints(14);
    c.forEach((o) => { o.x *= s; });
    m.add(tube(c, (k) => mix(r * 0.7, r, smooth(0, 0.3, k)) * mix(1, 0.75, k), stuff('gold', 'gold'), { sides: 7, caps: true }));
  }
}

// ---- the decks -------------------------------------------------------------------------------------------------------
function decks(m) {
  const lay = (z0, z1, y, skip = null) => {
    const W = 0.2;
    for (let c = -14; c < 14; c++) {
      const x0 = c * W, x1 = x0 + W;
      let n = Math.max(2, Math.round((z1 - z0) / 0.42));
      const zs = Array.from({ length: n + 1 }, (_, i) => mix(z0, z1, i / n));
      const edge = (z) => (z <= BOW_Z + 0.09 ? 0 : Math.max(0, halfBeam(clamp(z, BOW_Z + 0.02, STERN_Z - 0.001)) - 0.06));
      const runs = skip && x1 > skip.x[0] + 0.01 && x0 < skip.x[1] - 0.01 ? [zs.filter((z) => z < skip.z[0]).concat(skip.z[0]), [skip.z[1], ...zs.filter((z) => z > skip.z[1])]] : [zs];
      for (const run of runs) for (const pl of planksAlong(run, (z) => v3(0, 0, z))) {
        const s = plank('deck', 0.1); let prev = null;
        for (const [z, u] of pl) {
          const e = edge(z), pair = [x0, x1].map((x) => { const q = clamp(x, -e, e); return m.vert(v3(q, y, z), v3(0, 1, 0), s, u, clamp((q - x0) / W)); });
          if (prev) m.quad(prev[0], prev[1], pair[1], pair[0]);
          prev = pair;
        }
      }
    }
  };
  const hatch = { x: [-0.6, 0.6], z: [0.4, 1.8] };
  lay(BOW_Z, DECK.foreZ + 0.03, DECK.fore);
  lay(DECK.foreZ, DECK.quarterZ, DECK.waist, hatch);
  lay(DECK.quarterZ - 0.03, STERN_Z - 0.01, DECK.quarter);
  // the grating, flush
  const dark = stuff('beam', 'beam', 0.9), g = stuff('beam', 'deckEdge', 0.95);
  const [hx, hz] = [hatch.x[1], (hatch.z[1] - hatch.z[0]) / 2], cz = (hatch.z[0] + hatch.z[1]) / 2, y = DECK.waist;
  for (const s of [-1, 1]) {
    m.add(box(0.12, 0.1, hz * 2 + 0.24, dark), move(s * (hx + 0.0), y - 0.038, cz));
    m.add(box(hx * 2, 0.1, 0.12, dark), move(0, y - 0.038, cz + s * hz));
  }
  for (let i = 1; i < 10; i++) m.add(box(0.05, 0.05, hz * 2, g, { bevel: 0 }), move(mix(-hx, hx, i / 10), y - 0.018, cz));
  for (let i = 1; i < 12; i++) m.add(box(hx * 2, 0.042, 0.045, g, { bevel: 0 }), move(0, y - 0.022, cz - hz + i / 12 * hz * 2));
  const pit = box(hx * 2, 0.02, hz * 2, stuff('paint', 'soot'), { bevel: 0 }); pit.whole = true;
  m.add(pit, move(0, y - 0.062, cz));
  // the waterway: a dark plank round the edge of every deck, easing deck into bulwark
  const way = [[-0.2, 0], [-0.2, 0.018], [-0.19, 0.028], [-0.06, 0.034], [0, 0.07], [0.03, 0.12], [0.05, 0]];
  const run = (zs, y0) => {
    const path = zs.map((z) => { const N = hullNormal(z, y0 + 0.05, v3()); N.y = 0; N.normalize(); const p = hull(z, y0, v3()).addScaledVector(N, -RAIL.thick - 0.01); if (z <= BOW_Z) p.x = 0; p.x = Math.max(0, p.x); return { p, x: N, y: v3(0, 1, 0) }; });
    const w = sweep(way, path, stuff('beam', 'beam', 1.0), { hard: 50 });
    m.add(w).add(w, MIRROR);
  };
  run(bowStations(20).filter((z) => z < DECK.foreZ).concat(DECK.foreZ), DECK.fore);
  run([DECK.foreZ, -4, -3.3, -2.5, -1.7, GAP[0] + 0.1], DECK.waist);
  run([GAP[1] - 0.1, 1.4, 2, 2.6, DECK.quarterZ], DECK.waist);
  run(stations(DECK.quarterZ, STERN_Z - 0.1, 0.6), DECK.quarter);
  { // and along the stern
    const y0 = DECK.quarter, b = sternHalf(y0) - 0.12, path = Array.from({ length: 9 }, (_, i) => { const t = mix(-1, 1, i / 8), p = transom(t * b / sternHalf(y0), y0, v3()); p.z -= RAIL.thick + 0.01; return { p, x: v3(0, 0, 1), y: v3(0, 1, 0) }; });
    m.add(sweep(way, path, stuff('beam', 'beam', 1.0), { hard: 50 }));
  }
  // the sill at the gangway
  for (const s of [-1, 1]) m.add(box(0.26, 0.06, GAP[1] - GAP[0], dark, { bevel: 0.015 }), move(s * (halfBeam(0) - 0.08), y + 0.012, (GAP[0] + GAP[1]) / 2));
  for (const s of [-1, 1]) for (const up of [0.42, 0.78, 1.12]) {   // the steps up her side
    const b = box(0.5, 0.06, 0.1, dark, { bevel: 0.015 }); const t = new Mesh(); t.add(b, move(0, 0, 0.05), bendSide(-0.15, up)); m.add(t, s < 0 ? MIRROR : null);
  }
}

/** The wall under a deck's edge: upright planks from x0 to x1, its beam on top. */
function bulkhead(m, z, y0, y1, x1, face, colour) {
  const n = Math.round(x1 * 2 / PLANK), w = x1 * 2 / n;
  for (let i = 0; i < n; i++) {
    const s = plank(colour, 0.08), a = -x1 + i * w, u = 0.3 + rnd() * (1.8 - (y1 - y0) + 0.2);
    const q = [[a, y0], [a + w, y0], [a + w, y1], [a, y1]].map(([x, y]) => m.vert(v3(x, y, z), v3(0, 0, face), s, u + y - y0, clamp((x - a) / w)));
    const mid = [m.vert(v3(a, (y0 + y1) / 2, z), v3(0, 0, face), s, u + (y1 - y0) / 2, 0), m.vert(v3(a + w, (y0 + y1) / 2, z), v3(0, 0, face), s, u + (y1 - y0) / 2, 1)];
    m.quad(q[0], q[1], mid[1], mid[0]); m.quad(mid[0], mid[1], q[2], q[3]);
  }
}
/** Turned balusters under a hand rail, from x0 to x1 at z. */
function balustrade(m, x0, x1, z, y) {
  const n = Math.max(1, Math.round((x1 - x0) / 0.19)), rail = stuff('beam', 'beam', 1.05);
  const B = [[0.034, 0], [0.021, 0.08], [0.047, 0.22], [0.04, 0.33], [0.02, 0.46], [0.033, 0.53], [0.022, 0.6], [0.034, 0.68]];
  for (let i = 0; i < n; i++) m.add(lathe(B, stuff('paint', 'cream', 0.97), { sides: 6, hard: 75 }), move(mix(x0, x1, (i + 0.5) / n), y + 0.09, z));
  m.add(box(x1 - x0, 0.09, 0.1, rail, { bevel: 0.015 }), move((x0 + x1) / 2, y + 0.045, z));
  m.add(sweep([[-0.075, 0], [-0.09, 0.025], [-0.075, 0.055], [-0.03, 0.075], [0.03, 0.075], [0.075, 0.055], [0.09, 0.025], [0.075, 0]], [v3(x0, y + 0.77, z), v3(x1, y + 0.77, z)].map((p) => ({ p, x: v3(0, 0, 1), y: v3(0, 1, 0) })), rail));
}
function newel(m, x, z, y, h = 0.98) {
  m.add(box(0.13, h, 0.13, stuff('beam', 'beam', 0.9), { bevel: 0.02 }), move(x, y + h / 2, z));
  m.add(box(0.17, 0.035, 0.17, stuff('gold', 'gold'), { bevel: 0.012 }), move(x, y + h + 0.01, z));
  m.add(lathe([[0, 0.134], [0.032, 0.126], [0.056, 0.104], [0.066, 0.074], [0.058, 0.042], [0.035, 0.014], [0.045, 0]], stuff('gold', 'gold'), { sides: 12, hard: 60 }), move(x, y + h + 0.025, z));
}

function breaks(m, glow) {
  const fz = DECK.foreZ, qz = DECK.quarterZ, W = DECK.waist, fh = halfBeam(fz) - 0.1, qh = halfBeam(qz) - 0.1;
  bulkhead(m, fz + 0.02, W, DECK.fore, fh, 1, 'honey');
  bulkhead(m, qz - 0.02, W, DECK.quarter, qh, -1, 'honeyLight');
  const nose = (z, y, half, face) => {
    m.add(box(half * 2, 0.16, 0.12, stuff('beam', 'beam', 0.95), { bevel: 0.02, cuts: 8 }), move(0, y - 0.075, z + face * 0.05));
    m.add(box(half * 2, 0.035, 0.03, stuff('gold', 'gold'), { bevel: 0.012, cuts: 6 }), move(0, y - 0.13, z + face * 0.115));
  };
  nose(fz, DECK.fore, fh, 1); nose(qz, DECK.quarter, qh, -1);
  for (const st of STEPS) {
    const y0 = DECK[st.from], y1 = DECK[st.to], n = Math.round((y1 - y0) / 0.24), run = (st.z[1] - st.z[0]) / n, rise = (y1 - y0) / n, w = st.x[1] - st.x[0], cx = (st.x[0] + st.x[1]) / 2;
    const foot = st.up > 0 ? st.z[0] : st.z[1], dir = st.up;
    for (let i = 0; i < n; i++) {
      const y = y0 + (i + 0.5) * rise, z = foot + dir * (i + 0.5) * run;
      m.add(box(w - 0.02, 0.05, run + 0.05, stuff('beam', 'deck', 1.0 + rnd() * 0.12), { bevel: 0.014 }), move(cx, y - 0.025, z - dir * 0.02));
      m.add(box(w - 0.06, rise, 0.03, stuff('beam', 'deckEdge', 0.85), { bevel: 0 }), move(cx, y - rise / 2 - 0.02, z - dir * (run / 2 - 0.03)));
    }
    for (const x of st.x) {   // the boards that carry the treads
      const L = [[foot - dir * 0.1, y0], [foot + dir * 0.16, y0], [foot + dir * n * run, y1 - 0.2], [foot + dir * n * run, y1 + 0.02], [foot + dir * (n - 0.3) * run, y1 + 0.02], [foot - dir * 0.1, y0 + 0.15]];
      const p = plate(L.map(([z, y]) => [z, y]), 0.06, stuff('beam', 'beam', 0.95), { bevel: 0.012, back: true });
      m.add(p, new THREE.Matrix4().makeBasis(v3(0, 0, 1), v3(0, 1, 0), v3(x > cx ? 1 : -1, 0, 0)).setPosition(x, 0, 0));
    }
    // a hand rail up the open side
    const sides = Math.abs(cx) < 0.1 ? [] : [Math.abs(st.x[0]) < Math.abs(st.x[1]) ? st.x[0] : st.x[1]];
    for (const x of sides) {
      const a = v3(x, y0 + 0.86, foot - dir * 0.02), b = v3(x, y1 + 0.84, foot + dir * n * run - dir * 0.03);
      m.add(sweep([[-0.05, -0.03], [-0.055, 0.01], [-0.03, 0.035], [0.03, 0.035], [0.055, 0.01], [0.05, -0.03]], [a, b].map((p) => ({ p, x: v3(1, 0, 0), y: v3(0, 1, -0.7 * dir).normalize() })), stuff('beam', 'beam', 1.05)));
      newel(m, x, foot - dir * 0.02, y0, 0.86);
      for (let i = 0; i < n; i++) {
        const k = (i + 0.5) / n, y = y0 + (i + 0.5) * rise, top = mix(a.y, b.y, k);
        m.add(lathe([[0.022, 0], [0.016, 0.1], [0.032, 0.26], [0.016, 0.46], [0.022, top - y]], stuff('paint', 'cream', 0.97), { sides: 6 }), move(x, y, mix(a.z, b.z, k)));
      }
    }
  }
  balustrade(m, -1.08, 1.08, qz + 0.06, DECK.quarter);
  for (const s of [-1, 1]) {
    newel(m, s * 1.15, qz + 0.06, DECK.quarter);
    newel(m, s * 0.82, fz - 0.06, DECK.fore);
    const e = halfBeam(fz) - RAIL.thick;
    balustrade(m, s > 0 ? 0.89 : -e, s > 0 ? e : -0.89, fz - 0.06, DECK.fore);
  }
  // the captain's door and its two windows
  const turn = move(0, W, qz - 0.03, 0, Math.PI, 0), gold = stuff('gold', 'gold');
  const door = arch(0.36, 0.98, 12);
  m.add(plate(archFrame(0.36, 0.98, 0.1, 12), 0.075, stuff('beam', 'beamDark', 1.2), { bevel: 0.02 }), turn);
  const leaf = plate(door, 0.035, stuff('paint', 'teal'), { bevel: 0.004, grain: 'y' }); m.add(leaf, turn);
  for (const x of [-0.18, 0, 0.18]) m.add(box(0.012, 1.02, 0.012, stuff('paint', 'soot'), { bevel: 0.003 }), new THREE.Matrix4().multiplyMatrices(turn, move(x, 0.55, 0.031)));
  for (const y of [0.24, 0.86]) {
    const h = curve([[0.35, 0.03, 1], [-0.12, 0.02], [-0.2, 0.05], [-0.26, 0], [-0.2, -0.05], [-0.12, -0.02], [0.35, -0.03, 1]], { k: 3 });
    m.add(plate(h, 0.055, stuff('iron', 'ironLight', 0.7), { bevel: 0.008 }), new THREE.Matrix4().multiplyMatrices(turn, move(0, y, 0)));
  }
  m.add(lathe([[0, 0.06], [0.025, 0.055], [0.036, 0.035], [0.028, 0.012], [0.045, 0.008], [0.045, 0]], gold, { sides: 10 }), new THREE.Matrix4().multiplyMatrices(turn, move(-0.25, 0.55, 0.035, Math.PI / 2, 0, 0)));
  // a small round light in the door
  m.add(plate(circle(0.115, 16), 0.06, gold, { bevel: 0.015, holes: [circle(0.078, 16)] }), new THREE.Matrix4().multiplyMatrices(turn, move(0, 0.98, 0.01)));
  glow.add(pane(circle(0.08, 14)), new THREE.Matrix4().multiplyMatrices(turn, move(0, 0.98, 0.045)));
  for (const s of [-1, 1]) {
    const at = new THREE.Matrix4().multiplyMatrices(turn, move(s * 0.79, 0.62, 0));
    m.add(plate(archFrame(0.145, 0.36, 0.055), 0.075, gold, { bevel: 0.016 }), at);
    m.add(box(0.48, 0.05, 0.12, stuff('beam', 'beamDark', 1.2), { bevel: 0.015 }), new THREE.Matrix4().multiplyMatrices(at, move(0, -0.03, 0.05)));
    m.add(box(0.02, 0.46, 0.045, gold, { bevel: 0.006 }), new THREE.Matrix4().multiplyMatrices(at, move(0, 0.23, 0.02)));
    glow.add(pane(arch(0.15, 0.36, 10)), new THREE.Matrix4().multiplyMatrices(at, move(0, 0, 0.016)));
  }
}

// ---- lanterns --------------------------------------------------------------------------------------------------------
/** A lantern standing on its foot at the origin, `h` tall. */
export function lantern(m, glow, at, h = 0.72) {
  const gold = stuff('gold', 'gold'), k = h / 0.72, o = new Mesh(), g = new Mesh();
  o.add(lathe([[0.09, 0.0], [0.1, 0.02], [0.05, 0.05], [0.045, 0.075], [0.155, 0.115], [0.16, 0.145], [0.135, 0.155]], gold, { sides: 12 }));
  o.add(lathe([[0.155, 0.455], [0.185, 0.465], [0.185, 0.485], [0.13, 0.53], [0.075, 0.59], [0.075, 0.612], [0.02, 0.645], [0.036, 0.68], [0, 0.72]], gold, { sides: 12 }));
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; o.add(tube([v3(Math.sin(a) * 0.137, 0.14, Math.cos(a) * 0.137), v3(Math.sin(a) * 0.163, 0.32, Math.cos(a) * 0.163), v3(Math.sin(a) * 0.17, 0.47, Math.cos(a) * 0.17)], 0.012, gold, { sides: 4 })); }
  const n = 12, prof = [[0.122, 0.145], [0.148, 0.3], [0.158, 0.47]];
  prof.slice(0, -1).forEach((q, j) => { const r = [q, prof[j + 1]].map(([rr, y]) => Array.from({ length: n + 1 }, (_, i) => { const a = i / n * Math.PI * 2; g.p.push(Math.sin(a) * rr, y, Math.cos(a) * rr); g.n.push(Math.sin(a), 0, Math.cos(a)); const w = (i % 2) / 1; g.uv.push(0.5 + mix(0.2, 0.8, w) / 2, 1 - (y - 0.14) / 0.34); g.c.push(1, 1, 1); return g.count - 1; })); for (let i = 0; i < n; i++) g.quad(r[0][i], r[0][i + 1], r[1][i + 1], r[1][i]); });
  const M = at.clone().multiply(new THREE.Matrix4().makeScale(k, k, k));
  m.add(o, M); glow.add(g, M);
}

// ---- mast and standing rigging ----------------------------------------------------------------------------------------
function mast(m, glow) {
  const wood = stuff('beam', 'mast'), dark = stuff('beam', 'beamDark', 1.1), iron = stuff('iron', 'iron'), gold = stuff('gold', 'gold'), rope = stuff('rope', 'rope');
  const x = MAST.x, z = MAST.z, r = (y) => (y < MAST.nest ? mix(MAST.r, 0.19, (y - 1.4) / (MAST.nest - 1.4)) : mix(0.15, 0.085, (y - MAST.nest) / (MAST.top - MAST.nest)));
  const ys = [1.4, 3, 5, 7, 9, 10.6, 11.6];
  m.add(tube(ys.map((y) => v3(x, y, z)), (k) => r(mix(1.4, 11.6, k)), wood, { sides: 20, wraps: 4 }));
  m.add(tube([11.4, 13, 14.4, MAST.top].map((y) => v3(x, y, z)), (k) => r(mix(11.6, MAST.top, k)), wood, { sides: 10, wraps: 2 }));
  const band = (y, h, s, out = 0.012) => m.add(lathe([[r(y) - 0.01, 0], [r(y) + out, 0.004], [r(y) + out, h - 0.004], [r(y) - 0.01, h]], s, { sides: 20, hard: 60 }), move(x, y, z));
  m.add(lathe([[0.44, 0], [0.45, 0.03], [0.42, 0.07], [0.34, 0.09], [0.3, 0.16], [0.27, 0.17]], dark, { sides: 22 }), move(x, 1.45, z));
  for (const y of [3.1, 6.9, 9.4]) m.add(lathe(Array.from({ length: 13 }, (_, i) => [r(y) + (i % 2 ? 0.034 : 0.012), i * 0.018]), rope, { sides: 18, hard: 100 }), move(x, y, z));
  for (const y of [2.5, 5.15, 6.3, 10.05]) band(y, 0.1, iron);
  // the crow's nest: staves, hoops, a gilt rim
  const N = 18, y0 = MAST.nest, R0 = 0.56, R1 = 0.68, H = 0.86;
  for (let i = 0; i < N; i++) for (const inside of [false, true]) {
    const s = plank(inside ? 'honeyLight' : 'honey', 0.12), t = 0.045, u = rnd();
    const rows = [0, 0.5, 1].map((k) => [i, i + 1].map((q) => { const a = q / N * Math.PI * 2, rr = mix(R0, R1, k) + Math.sin(k * Math.PI) * 0.025 - (inside ? t : 0), d = v3(Math.sin(a), 0, Math.cos(a)); return m.vert(v3(x, y0 + k * H, z).addScaledVector(d, rr), inside ? d.clone().negate() : d, s, u + 0.4 + k * H, q - i); }));
    for (let k = 0; k < 2; k++) m.quad(rows[k][0], rows[k][1], rows[k + 1][1], rows[k + 1][0]);
  }
  const hoop = (y, rr, w, s) => m.add(lathe([[rr - 0.05, y - w], [rr, y - w], [rr + 0.014, y - w * 0.6], [rr + 0.014, y + w * 0.6], [rr, y + w], [rr - 0.07, y + w]], s, { sides: 20 }), move(x, y0, z));
  hoop(0.16, 0.6, 0.026, iron); hoop(0.6, 0.665, 0.026, iron); hoop(H, 0.685, 0.034, stuff('beam', 'beam')); hoop(0.0, 0.575, 0.04, gold);
  m.add(lathe([[0.14, 0.03], [0.55, 0.03]], stuff('beam', 'deck'), { sides: 18, up: true }), move(x, y0, z));
  m.add(lathe([[0.2, -0.62], [0.23, -0.5], [0.3, -0.3], [0.46, -0.08], [0.56, 0.0]], dark, { sides: 16 }), move(x, y0, z));
  // the truck and the flag's staff
  m.add(tube([v3(x, MAST.top - 0.1, z), v3(x, RIG.flag.top + 0.06, z)], 0.032, wood, { sides: 8 }));
  m.add(lathe([[0.05, 0], [0.12, 0.03], [0.125, 0.06], [0.09, 0.09], [0.04, 0.1]], gold, { sides: 12 }), move(x, MAST.top - 0.05, z));
  m.add(lathe([[0.03, 0], [0.07, 0.03], [0.085, 0.075], [0.07, 0.12], [0.03, 0.15], [0, 0.2]], gold, { sides: 10 }), move(x, RIG.flag.top + 0.04, z));
  // the yards that carry the topsail, slung before the mast
  const yard = (y, half, rr) => {
    const zz = RIG.top.z + 0.08;
    m.add(tube([-1, -0.6, -0.2, 0.2, 0.6, 1].map((k) => v3(k * half, y, zz)), (k) => rr * (1 - 0.5 * Math.abs(k * 2 - 1) ** 1.6), wood, { sides: 10, caps: true, wraps: 2 }));
    for (const k of [-0.94, 0.94]) m.add(tube([v3(k * half, y, zz), v3((k + 0.05 * Math.sign(k)) * half, y, zz)], rr * 0.62, gold, { sides: 9, caps: true }));
    m.add(lathe([[rr + 0.012, -0.05], [rr + 0.02, 0], [rr + 0.012, 0.05]], iron, { sides: 10 }), move(0, y, zz, 0, 0, Math.PI / 2));
    m.add(tube(ring(12, (a) => v3(Math.sin(a) * (r(y) + 0.04), y, mix(z, zz, 0.5) + Math.cos(a) * (Math.abs(zz - z) / 2 + r(y) * 0.6))), 0.022, rope, { sides: 5, closed: true }));
  };
  yard(RIG.top.y1 + 0.1, RIG.top.w1 + 0.28, 0.085); yard(RIG.top.y0 - 0.12, RIG.top.w0 + 0.26, 0.09);
  // stays: thin tarred lines
  const tar = stuff('rope', 'ropeTar'), line = (a, b, rr = 0.02, s = tar, sag = 0) => m.add(tube(sag ? slack(a, b, sag, 7) : [a, b], rr, s, { sides: 5 }));
  const head = v3(0, RIG.jib.head[1] + 0.35, z - 0.15), tip = v3(0, RIG.sprit.tip[1] + 0.06, RIG.sprit.tip[2] + 0.12);
  line(head, tip, 0.024); line(v3(0, 15.1, z - 0.06), v3(0, tip.y + 0.02, tip.z + 0.02), 0.017);
  for (const s of [-1, 1]) {
    for (const [y, w] of [[RIG.top.y1 + 0.1, RIG.top.w1 + 0.1], [RIG.top.y0 - 0.12, RIG.top.w0 + 0.1]]) line(v3(s * w, y + 0.06, RIG.top.z + 0.08), v3(0, y + (y > 13 ? 0.95 : 1.5), z - 0.06), 0.013);
    // the shrouds to their channels, their deadeyes, and the ratlines between them
    const feet = RIG.shrouds, top = v3(s * 0.17, 10.95, z);
    const foot = (zf) => { const p = hull(zf, railTop(zf) - 0.12, v3()); return v3(s * (p.x + 0.16), railTop(zf) - 0.02, zf); };
    feet.forEach((zf, i) => {
      const f = foot(zf), up = f.clone().lerp(top, 0.055);
      line(up, top.clone().add(v3(0, i * 0.04, (zf - z) * 0.03)), 0.022);
      for (const k of [0, 0.055]) m.add(lathe([[0, 0.028], [0.05, 0.026], [0.068, 0], [0.05, -0.026], [0, -0.028]], dark, { sides: 8 }), new THREE.Matrix4().compose(f.clone().lerp(top, k), new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), v3(s, 0.25, 0).normalize()), v3(1, 1, 1)));
      for (const o of [-0.035, 0, 0.035]) line(f.clone().add(v3(0, 0.03, o)), up.clone().add(v3(0, -0.03, o)), 0.007, rope);
      const plate0 = hull(zf, sheer(zf) - 0.1, v3()); line(v3(s * (plate0.x + 0.05), plate0.y, zf), f.clone().add(v3(0, -0.05, 0)), 0.014, iron);
    });
    const [fz, ga] = [Math.min(...feet), GAP[0] - 0.16];
    const ch = box(0.2, 0.05, ga - fz + 0.3, dark, { bevel: 0.015 }); const zc = (fz + ga) / 2;
    m.add(ch, move(s * (hull(zc, 2.2).x + 0.1), railTop(-2) - 0.1, zc));
    const F = feet.filter((q) => q < GAP[0]);
    for (let y = 3.0; y < 10.4; y += 0.42) {
      const pts = F.map((zf) => { const f = foot(zf), k = (y - f.y) / (top.y - f.y); return f.clone().lerp(top, k); });
      pts[0].z -= 0.04; pts[pts.length - 1].z += 0.04;
      pts[1].y -= 0.02;
      m.add(tube(pts, 0.014, rope, { sides: 3 }));
    }
  }
  // the lantern on the mast, on an iron arm looking aft
  const ly = 3.75;
  m.add(tube([v3(x, ly + 0.55, z + r(ly) - 0.02), v3(x, ly + 0.78, z + r(ly) + 0.14), v3(x, ly + 0.78, z + r(ly) + 0.28), v3(x, ly + 0.66, z + r(ly) + 0.32)], 0.018, iron, { sides: 6 }));
  lantern(m, glow, move(x, ly, z + r(ly) + 0.32), 0.66);
}

function bowsprit(m) {
  const S = RIG.sprit, a = v3(...S.root), b = v3(...S.tip), wood = stuff('beam', 'mast'), iron = stuff('iron', 'iron'), gold = stuff('gold', 'gold'), rope = stuff('rope', 'rope');
  m.add(tube([0, 0.25, 0.5, 0.75, 1].map((k) => a.clone().lerp(b, k)), (k) => mix(0.17, 0.085, k), wood, { sides: 12, caps: true, wraps: 3 }));
  const cuff = (k, h, s, out) => { const p = a.clone().lerp(b, k), rr = mix(0.17, 0.085, k) + out; m.add(lathe([[rr - 0.02, -h], [rr, -h], [rr, h], [rr - 0.02, h]], s, { sides: 12 }), along(p, b)); };
  for (let i = 0; i < 6; i++) cuff(0.34 + i * 0.0105, 0.018, rope, 0.02);
  cuff(0.6, 0.04, iron, 0.012); cuff(0.955, 0.05, gold, 0.014);
  const tip = b.clone().add(v3(0, -0.08, 0.15));
  m.add(tube([tip, v3(0, 1.55, -9.35)], 0.018, stuff('iron', 'iron', 0.8), { sides: 5 }));        // the bobstay
  for (const s of [-1, 1]) m.add(tube(slack(tip, v3(s * 1.75, 2.35, -7.78), 0.05), 0.014, stuff('rope', 'ropeTar'), { sides: 5 }));
  // where it comes through the bow
  m.add(lathe([[0.2, -0.05], [0.27, -0.02], [0.27, 0.05], [0.2, 0.08]], stuff('beam', 'beamDark', 1.2), { sides: 14 }), along(a.clone().lerp(b, 0.163), b));
}

// ---- the figure at her bow: a leaping wolf pup in gold -----------------------------------------------------------------
function figurehead(m) {
  const cap = (a, b, ra, rb) => { const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2; return (x, y, z) => { const t = clamp(((x - a[0]) * ab[0] + (y - a[1]) * ab[1] + (z - a[2]) * ab[2]) / L); return Math.hypot(x - a[0] - ab[0] * t, y - a[1] - ab[1] * t, z - a[2] - ab[2] * t) - mix(ra, rb, t); }; };
  const ell = (c, r) => (x, y, z) => { const q = [(x - c[0]) / r[0], (y - c[1]) / r[1], (z - c[2]) / r[2]], k0 = Math.hypot(...q), k1 = Math.hypot(q[0] / r[0], q[1] / r[1], q[2] / r[2]); return k0 < 1e-6 ? -Math.min(...r) : k0 * (k0 - 1) / k1; };
  const melt = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
  const carve = (a, b, k) => -melt(-a, b, k);
  // in the pup's own space: x across, y up, -z forward, metres. The middle, then one side (the field is folded).
  const P = [
    [cap([0, -0.02, 0.3], [0, 0.14, -0.14], 0.15, 0.19), 0], [ell([0, 0.13, -0.2], [0.19, 0.215, 0.2]), 0.1], [ell([0, 0.05, -0.34], [0.095, 0.15, 0.09]), 0.09], // barrel, chest, bib
    [cap([0, 0.22, -0.2], [0, 0.42, -0.34], 0.175, 0.155), 0.1], [ell([0, 0.54, -0.42], [0.2, 0.175, 0.185]), 0.06],                                               // neck, head
    [cap([0, 0.49, -0.55], [0, 0.47, -0.685], 0.1, 0.066), 0.06], [cap([0, 0.41, -0.5], [0, 0.375, -0.645], 0.062, 0.04), 0.025], [ell([0, 0.505, -0.735], [0.044, 0.034, 0.036]), 0.012], // muzzle, jaw, nose
    [ell([0, -0.03, 0.34], [0.165, 0.17, 0.19]), 0.1],                                                                                                              // rump
  ];
  const S = [
    [cap([0.11, 0.1, -0.2], [0.14, 0.0, -0.46], 0.1, 0.068), 0.07], [cap([0.14, 0.0, -0.46], [0.125, 0.08, -0.73], 0.066, 0.056), 0.04], [ell([0.125, 0.1, -0.79], [0.078, 0.06, 0.1]), 0.03], // fore leg
    [ell([0.12, -0.06, 0.36], [0.115, 0.18, 0.19]), 0.07], [cap([0.15, -0.18, 0.36], [0.145, -0.25, 0.62], 0.092, 0.055), 0.05], [cap([0.145, -0.25, 0.62], [0.14, -0.37, 0.76], 0.054, 0.05), 0.03], [ell([0.14, -0.39, 0.74], [0.072, 0.052, 0.1]), 0.03], // hind leg
    [ell([0.125, 0.475, -0.42], [0.105, 0.1, 0.1]), 0.06], [cap([0.17, 0.42, -0.36], [0.215, 0.33, -0.29], 0.055, 0.012), 0.05], [ell([0.082, 0.628, -0.53], [0.055, 0.026, 0.04]), 0.035], // cheek, ruff, brow
  ];
  const ear = (x, y, z) => { const c = [0.115, 0.66, -0.36], t = clamp((y - c[1]) / 0.2), w = mix(0.09, 0.006, t ** 0.9), dx = x - (c[0] + t * 0.05), dz = z - (c[2] + t * 0.02); return Math.max(Math.hypot(dx, dz * 1.9) - w, c[1] - 0.06 - y, y - c[1] - 0.21) * 0.75; };
  const tail = (() => { const T = [[0, 0.02, 0.46], [0, 0.07, 0.64], [0, 0.18, 0.8], [0, 0.33, 0.93], [0, 0.44, 1.0]], R = [0.065, 0.105, 0.125, 0.085, 0.01], c = T.slice(1).map((b, i) => cap(T[i], b, R[i], R[i + 1])); return (x, y, z) => c.reduce((d, f) => melt(d, f(x, y, z), 0.06), 9); })();
  const f = (x0, y, z) => {
    const x = Math.abs(x0);
    let d = 9;
    for (const [g, k] of P) d = k ? melt(d, g(x, y, z), k) : Math.min(d, g(x, y, z));
    for (const [g, k] of S) d = melt(d, g(x, y, z), k);
    const tl = tail(x, y, z), bushy = smooth(0.12, 0, tl);
    d = melt(d, tl, 0.07);
    d = melt(d, ear(x, y, z), 0.035);
    d = carve(d, ell([0.125, 0.71, -0.425], [0.036, 0.085, 0.036])(x, y, z), 0.014);          // the ear's hollow
    d = carve(d, ell([0.088, 0.57, -0.6], [0.036, 0.03, 0.03])(x, y, z), 0.016);           // the eye's socket
    d = Math.min(d, ell([0.088, 0.57, -0.578], [0.03, 0.028, 0.03])(x, y, z));             // the eye
    // carved fur: long grooves down the bib, the ruff and the tail
    const ruff = smooth(0.24, 0.05, Math.hypot(y - 0.2, (z + 0.24) * 0.9));
    const g = Math.sin(x * 58 + y * 14 + z * 6) * ruff + Math.sin(x * 60 + (y - 0.6 * z) * 34) * bushy;
    return d + 0.0075 * g;
  };
  const gold = stuff('gold', 'gold'), dark = stuff('iron', 'soot');
  const eye = (p) => { const x = Math.abs(p.x); return Math.hypot(x - 0.088, p.y - 0.57, p.z + 0.598) < 0.034 || Math.hypot(p.x, p.y - 0.505, p.z + 0.75) < 0.034 ? dark : gold; };
  const pup = clay(f, [-0.34, -0.5, -0.98], [0.34, 0.96, 1.08], 0.024, gold, { tint: eye, keep: 0.24 });
  pup.whole = true;
  m.add(pup, new THREE.Matrix4().multiplyMatrices(move(0, 2.33, -10.2, 0, 0, 0, 0.86), move(0, 0, 0, 0.2, 0, 0)));
}

// ---- the ship's gear ---------------------------------------------------------------------------------------------------
export function coil(m, at, r = 0.22, turns = 3) {
  const rope = stuff('rope', 'rope'), pts = [];
  for (let l = 0; l < 2; l++) for (let i = 0; i <= turns * 8; i++) { const a = i / 8 * Math.PI * 2, rr = l ? mix(0.08, r, i / (turns * 8)) : mix(r, 0.07, i / (turns * 8)); pts.push(v3(Math.cos(a) * rr, 0.028 + l * 0.048, Math.sin(a) * rr)); }
  m.add(tube(pts, 0.029, rope, { sides: 4 }), at);
}
/** `plain`: one of many, seen from a few steps away. */
export function barrel(m, at, r = 0.3, h = 0.82, plain = false) {
  const iron = stuff('iron', 'iron'), o = new Mesh(), N = plain ? 11 : 14, prof = (k) => r * (0.82 + 0.18 * Math.sin(k * Math.PI));
  for (let i = 0; i < N; i++) {
    const s = plank('honey', 0.16, 0.92), u = rnd() * 1.2 + 0.2;
    const rows = [0, 0.2, 0.5, 0.8, 1].map((k) => [i, i + 1].map((q) => { const a = q / N * Math.PI * 2, d = v3(Math.sin(a), 0, Math.cos(a)); return o.vert(v3(0, k * h, 0).addScaledVector(d, prof(k)), d.clone().add(v3(0, (k - 0.5) * 0.7, 0)).normalize(), s, u + k * h, q - i); }));
    for (let k = 0; k < 4; k++) o.quad(rows[k][0], rows[k][1], rows[k + 1][1], rows[k + 1][0]);
  }
  for (const k of [0.045, 0.27, 0.73, 0.955]) { const w = 0.025, a = prof(k - w) + 0.006, b = prof(k + w) + 0.006; o.add(lathe(plain ? [[a + 0.008, k * h - w], [b + 0.008, k * h + w]] : [[a - 0.004, k * h - w], [(a + b) / 2 + 0.007, k * h - w * 0.8], [(a + b) / 2 + 0.007, k * h + w * 0.8], [b - 0.004, k * h + w]], iron, { sides: N })); }
  o.add(lathe([[0, h - 0.03], [prof(1) - 0.03, h - 0.03], [prof(1) - 0.025, h + 0.002], [prof(1) + 0.004, h + 0.002]], stuff('beam', 'deck', 0.9), { sides: N, up: true }));
  m.add(o, at);
}
export function crate(m, at, w, h, d) {
  const o = new Mesh(), t = 0.035, fr = stuff('beam', 'deckEdge', 1.05);
  for (const [a, b, ry, half] of [[w, h, 0, d / 2], [w, h, Math.PI, d / 2], [d, h, Math.PI / 2, w / 2], [d, h, -Math.PI / 2, w / 2]]) {
    const f = new Mesh(), n = Math.round(b / 0.17);
    for (let i = 0; i < n; i++) f.add(box(a - 0.05, b / n - 0.006, 0.02, plank('honeyLight', 0.14), { bevel: 0 }), move(0, (i + 0.5) * b / n, 0));
    for (const x of [-1, 1]) f.add(box(0.075, b, t, fr, { bevel: 0 }), move(x * (a / 2 - 0.037), b / 2, 0.012));
    for (const y of [0.037, b - 0.037]) f.add(box(a, 0.075, t, fr, { bevel: 0 }), move(0, y, 0.014));
    f.add(box(Math.hypot(a, b) * 0.8, 0.065, t * 0.8, fr, { bevel: 0 }), move(0, b / 2, 0.01, 0, 0, Math.atan2(b, a)));
    o.add(f, new THREE.Matrix4().multiplyMatrices(move(0, 0, 0, 0, ry, 0), move(0, 0, half - 0.012)));
  }
  const n = Math.round(w / 0.16);
  for (let i = 0; i < n; i++) o.add(box(w / n - 0.006, 0.03, d + 0.01, plank('honeyLight', 0.12), { bevel: 0 }), move(-w / 2 + (i + 0.5) * w / n, h, 0));
  m.add(o, at);
}
function chest(m, at) {
  const w = 0.78, d = 0.46, h = 0.34, o = new Mesh(), gold = stuff('gold', 'gold'), wood = () => plank('beam', 0.12, 1.25);
  for (const s of [-1, 1]) { for (let i = 0; i < 2; i++) { o.add(box(w, h / 2 - 0.004, 0.03, wood(), { bevel: 0.006 }), move(0, (i + 0.5) * h / 2, s * (d / 2 - 0.015))); o.add(box(0.03, h / 2 - 0.004, d - 0.05, wood(), { bevel: 0.006 }), move(s * (w / 2 - 0.015), (i + 0.5) * h / 2, 0)); } }
  const n = 7;
  for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * Math.PI; o.add(box(w, 0.03, d / 2 * Math.PI / n * 1.04, wood(), { bevel: 0.005 }), move(0, h + Math.sin(a) * d * 0.4, Math.cos(a) * d / 2, -Math.atan2(Math.cos(a), Math.sin(a) * 0.8) * -1, 0, 0)); }
  for (const x of [-w / 2 + 0.02, -0.2, 0.2, w / 2 - 0.02]) {
    const line = [...Array.from({ length: 9 }, (_, i) => { const a = i / 8 * Math.PI; return v3(x, h + Math.sin(a) * (d * 0.4 + 0.02), Math.cos(a) * (d / 2 + 0.018)); })];
    o.add(sweep([[-0.03, -0.012], [-0.03, 0.008], [0.03, 0.008], [0.03, -0.012]], [v3(x, 0, d / 2 + 0.012), ...line, v3(x, 0, -d / 2 - 0.012)].map((p, i, A) => { const t = (A[i + 1] ?? p).clone().sub(A[i - 1] ?? p).normalize(); return { p, x: v3(1, 0, 0), y: t.clone().cross(v3(1, 0, 0)).negate().normalize().multiplyScalar(-1) }; }), gold));
  }
  for (const s of [-1, 1]) for (const x of [-1, 1]) o.add(tube(ring(1, () => v3()).concat([v3(x * (w / 2 + 0.01), h - 0.02, s * d / 2), v3(x * (w / 2 + 0.01), h - 0.02, -s * d / 2)]).slice(1), 0.018, gold, { sides: 5 }));
  o.add(box(w + 0.03, 0.035, 0.03, gold, { bevel: 0.008 }), move(0, h - 0.02, -d / 2 - 0.008));
  o.add(plate([[-0.06, -0.09], [0.06, -0.09], [0.075, 0.03], [0, 0.075], [-0.075, 0.03]], 0.03, gold, { bevel: 0.01 }), move(0, h - 0.03, -d / 2 - 0.02, 0, Math.PI, 0));
  m.add(o, at);
}

function gear(m, glow) {
  const rope = stuff('rope', 'rope'), dark = stuff('beam', 'beamDark', 1.15), iron = stuff('iron', 'iron');
  const at = (id) => SOLIDS.find((s) => s.id === id);
  const mid = (s) => [(s.x[0] + s.x[1]) / 2, (s.z[0] + s.z[1]) / 2];
  const deck = (s) => deckOf(mid(s)[1]);
  for (const id of ['barrel-1', 'barrel-2', 'barrel-3']) { const s = at(id), [x, z] = mid(s); barrel(m, move(x, deck(s), z, 0, rnd() * 6, 0), (s.x[1] - s.x[0]) / 2, s.h - 0.02); }
  { const s = at('crate'), [x, z] = mid(s); crate(m, move(x, deck(s), z), s.x[1] - s.x[0], 0.56, s.z[1] - s.z[0]); crate(m, move(x - 0.02, deck(s) + 0.575, z + 0.03, 0, 0.35, 0), 0.42, 0.34, 0.42); }
  { const s = at('chest'), [x, z] = mid(s); chest(m, move(x, deck(s), z)); }
  coil(m, move(mid(at('barrel-3'))[0], DECK.quarter + at('barrel-3').h - 0.045, mid(at('barrel-3'))[1]), 0.2, 3);
  // lashings
  const lash = (a, b, bulge) => { const c = new THREE.QuadraticBezierCurve3(a, a.clone().lerp(b, 0.5).add(bulge), b).getPoints(9); m.add(tube(c, 0.016, rope, { sides: 5 })); };
  { const a = at('barrel-1'), b = at('barrel-2'); for (const y of [0.34, 0.55]) lash(v3(2.44, DECK.waist + y, a.z[0] - 0.16), v3(2.56, DECK.waist + y, b.z[1] + 0.14), v3(-1.36, 0, 0)); }
  { const a = at('crate'); lash(v3(-2.42, DECK.waist + 0.3, a.z[0] - 0.1), v3(-2.56, DECK.waist + 0.3, a.z[1] + 0.1), v3(1.62, 0, 0)); }
  // pin rails under the shrouds, with their pins and hanks
  for (const s of [-1, 1]) {
    const z0 = -2.85, z1 = -1.25, y = DECK.waist + 0.6, X = (z) => hull(z, y).x - RAIL.thick - 0.07;
    m.add(sweep([[-0.065, -0.03], [-0.065, 0.03], [0.08, 0.03], [0.08, -0.03]], [z0, -2.3, -1.8, z1].map((z) => ({ p: v3(s * X(z), y, z), x: v3(s, 0, 0), y: v3(0, 1, 0) })), dark));
    for (let i = 0; i < 7; i++) {
      const z = mix(z0 + 0.12, z1 - 0.12, i / 6), x = s * (X(z) - 0.012);
      m.add(lathe([[0.012, -0.16], [0.016, 0.02], [0.03, 0.035], [0.02, 0.06], [0.028, 0.13], [0, 0.175]], stuff('beam', 'honey', 0.95), { sides: 6 }), move(x, y, z));
      if (i % 2 === 0) for (const w of [0, 1]) {
        const r = 0.055 + w * 0.016, L = 0.24 + w * 0.04 + rnd() * 0.05;
        m.add(tube(ring(10, (a) => v3(x - s * (0.03 + w * 0.02), y - 0.02 - L / 2 + Math.cos(a) * L / 2, z + Math.sin(a) * r * (1.25 - 0.5 * Math.cos(a)))), 0.017, rope, { sides: 4, closed: true }));
      }
    }
  }
  // the anchors at the bow
  for (const s of [-1, 1]) {
    const zc = -6.75, y = DECK.fore + 0.62, p = hull(zc, y, v3()), out = v3(1, 0.1, -0.35).normalize();
    const a = p.clone().addScaledVector(out, -0.12), b = p.clone().addScaledVector(out, 0.62), o = new Mesh();
    const len = a.distanceTo(b), q = new THREE.Matrix4().makeBasis(out.clone(), v3(0, 1, 0).addScaledVector(out, -out.y).normalize(), out.clone().cross(v3(0, 1, 0)).normalize()).setPosition(a.clone().lerp(b, 0.5));
    o.add(box(len, 0.17, 0.17, stuff('beam', 'beam'), { bevel: 0.025 }), q);
    o.add(plate(circle(0.075, 12), 0.03, stuff('gold', 'gold'), { bevel: 0.012 }), new THREE.Matrix4().multiplyMatrices(q, move(len / 2 - 0.005, 0, 0, 0, Math.PI / 2, 0)));
    const e = b.clone().addScaledVector(out, -0.1).add(v3(0, -0.1, 0)), A = new Mesh();
    o.add(tube([e.clone().add(v3(0, 0.05, 0)), e.clone().add(v3(0, -0.2, 0))], 0.02, rope, { sides: 5 }));
    // ring, shank, wooden stock, arms and flukes, hanging along -y
    A.add(tube(ring(12, (t) => v3(Math.sin(t) * 0.075, -0.08 + Math.cos(t) * 0.075, 0)), 0.016, iron, { sides: 6, closed: true }));
    A.add(tube([v3(0, -0.14, 0), v3(0, -0.7, 0), v3(0, -1.22, 0)], (k) => mix(0.034, 0.05, k), iron, { sides: 8, caps: true }));
    A.add(box(0.1, 0.1, 0.86, dark, { bevel: 0.03 }), move(0, -0.27, 0));
    for (const z of [-0.22, 0.22]) A.add(box(0.11, 0.11, 0.035, iron, { bevel: 0.006 }), move(0, -0.27, z));
    const arc = Array.from({ length: 15 }, (_, i) => { const t = mix(-1.12, 1.12, i / 14); return v3(Math.sin(t) * 0.46, -0.77 - Math.cos(t) * 0.46, 0); });
    A.add(tube(arc, (k) => 0.05 - 0.026 * Math.abs(k * 2 - 1) ** 2, iron, { sides: 8, caps: true }));
    for (const g of [-1, 1]) A.add(plate([[0, 0.14], [0.1, 0.02], [0.075, -0.1], [-0.075, -0.1], [-0.1, 0.02]], 0.026, iron, { bevel: 0.008, back: true }), new THREE.Matrix4().multiplyMatrices(move(g * 0.36, -0.93 + 0.02, 0, 0, 0, -g * 0.72), move(0, 0, 0, 0, g * Math.PI / 2, 0)));
    o.add(A, new THREE.Matrix4().multiplyMatrices(move(e.x, e.y - 0.2, e.z), move(0, 0, 0, 0, Math.PI / 2 - 0.35, 0)));
    m.add(o, s < 0 ? MIRROR : null);
  }
  // port lids along her side
  for (const s of [-1, 1]) for (const zn of [-5.4, -3.6, 2.0, 3.7, 5.4]) {
    const y = sheer(zn) - 0.58, o = new Mesh(), b = bendSide(zn, y);
    const sq = (h) => { const r = 0.05; return [[-h, -h + r], [-h + r, -h], [h - r, -h], [h, -h + r], [h, h - r], [h - r, h], [-h + r, h], [-h, h - r]]; };
    o.add(plate(sq(0.245), 0.03, dark, { bevel: 0.012 }), null, b);
    o.add(plate(sq(0.19), 0.045, stuff('paint', 'crimson'), { bevel: 0.012 }), null, b);
    o.add(plate(sq(0.125), 0.053, stuff('gold', 'gold'), { bevel: 0.008, holes: [sq(0.095)] }), null, b);
    o.add(lathe([[0.05, 0.04], [0.045, 0.065], [0, 0.083]], stuff('gold', 'gold'), { sides: 8 }), move(0, 0, 0, Math.PI / 2, 0, 0), b);
    for (const x of [-0.12, 0.12]) o.add(box(0.045, 0.16, 0.03, iron, { bevel: 0 }), move(x, 0.19, 0.045), b);
    m.add(o, s < 0 ? MIRROR : null);
  }
  // the cabin's side windows, over the painted band
  for (const s of [-1, 1]) for (const zn of [5.0, 6.35]) {
    const y = sheer(zn) + BAND + 0.1, o = new Mesh(), g = new Mesh(), b = bendSide(zn, y), gold = stuff('gold', 'gold');
    o.add(plate(archFrame(0.175, 0.3, 0.065), 0.075, gold, { bevel: 0.02 }), null, b);
    o.add(box(0.6, 0.055, 0.13, gold, { bevel: 0.016, cuts: 2 }), move(0, -0.035, 0.04), b);
    o.add(box(0.022, 0.42, 0.05, gold, { bevel: 0.006 }), move(0, 0.21, 0.02), b);
    g.add(pane(arch(0.18, 0.3, 10)), move(0, 0, 0.018), b);
    m.add(o, s < 0 ? MIRROR : null); glow.add(g, s < 0 ? MIRROR : null);
  }
  // three lanterns over the stern
  const post = (sx, h, up) => {
    const y = taffrail(sx), p = transom(sx, y, v3()), f = v3(p.x, y + up, p.z + 0.2);
    m.add(tube([v3(p.x, y - 0.12, p.z + 0.04), v3(p.x, y + 0.02, p.z + 0.17), v3(p.x, y + up * 0.7, p.z + 0.22), f], 0.024, stuff('iron', 'iron'), { sides: 7 }));
    lantern(m, glow, move(f.x, f.y - 0.01, f.z), h);
  };
  post(0, 0.86, 0.12); post(-0.78, 0.68, 0.16); post(0.78, 0.68, 0.16);
  // the wheel's stand, with the compass on it
  const wz = WHEEL.z - 0.24, y0 = DECK.quarter, brass = stuff('gold', 'brass');
  m.add(box(0.56, 0.1, 0.42, dark, { bevel: 0.025 }), move(0, y0 + 0.05, wz));
  m.add(plate(curve([[-0.22, 0.08, 1], [0.22, 0.08, 1], [0.15, 0.45], [0.13, 0.8], [0.2, 1.12, 1], [-0.2, 1.12, 1], [-0.13, 0.8], [-0.15, 0.45]], { k: 4 }), 0.24, stuff('beam', 'beam', 1.05), { bevel: 0.02, back: true, grain: 'y' }), move(0, y0, wz - 0.13));
  m.add(box(0.5, 0.06, 0.36, dark, { bevel: 0.02 }), move(0, y0 + 1.14, wz));
  m.add(lathe([[0.15, 0], [0.155, 0.03], [0.13, 0.06], [0.13, 0.1], [0.1, 0.17], [0.05, 0.205], [0, 0.215]], brass, { sides: 14 }), move(0, y0 + 1.17, wz));
  // the gun's post
  m.add(lathe([[0.3, 0], [0.3, 0.05], [0.24, 0.09], [0.14, 0.16], [0.11, 0.3], [0.13, 0.42], [0.105, 0.52], [0.13, 0.6], [0.155, 0.63], [0.155, 0.68], [0, 0.68]], stuff('beam', 'beam', 0.95), { sides: 14 }), move(GUN.x, DECK.fore, GUN.z));
  m.add(lathe([[0.118, 0.27], [0.126, 0.3], [0.118, 0.33]], stuff('gold', 'gold'), { sides: 14 }), move(GUN.x, DECK.fore, GUN.z));
  { // the ring and block that hold the mainsheet down
    const [x, y, z] = RIG.sheetRing;
    m.add(tube(ring(10, (a) => v3(x + Math.sin(a) * 0.05, y - 0.02 + Math.cos(a) * 0.05, z)), 0.014, iron, { sides: 5, closed: true }));
    m.add(lathe([[0.08, 0], [0.08, 0.012], [0.03, 0.018]].reverse(), iron, { sides: 12 }), move(x, DECK.quarter, z));
    m.add(box(0.075, 0.17, 0.12, stuff('beam', 'beam'), { bevel: 0.03 }), move(x, y + 0.12, z, 0.1, 0, 0));
  }
  // shot in a rack by the bow, cannonballs like fruit
  { const s = at('shot'), [x, z] = mid(s); const w = s.x[1] - s.x[0], d = s.z[1] - s.z[0]; m.add(box(w, 0.09, d, dark, { bevel: 0.02 }), move(x, DECK.fore + 0.045, z));
    const B = lathe(Array.from({ length: 7 }, (_, i) => [Math.sin(i / 6 * Math.PI) * 0.085, -Math.cos(i / 6 * Math.PI) * 0.085]), stuff('iron', 'iron', 0.75), { sides: 9, hard: 90 });
    for (const [a, b, c] of [[-0.09, 0.15, -0.18], [-0.09, 0.15, 0], [-0.09, 0.15, 0.18], [0.09, 0.15, -0.18], [0.09, 0.15, 0], [0.09, 0.15, 0.18], [0, 0.28, -0.09], [0, 0.28, 0.09]]) m.add(B, move(x + a, DECK.fore + b, z + c)); }
  for (const [x, z, r] of COILS) coil(m, move(x, deckOf(z), z, 0, x, 0), r);
}

// ---- what moves ------------------------------------------------------------------------------------------------------
function rudder() {
  const m = new Mesh(), wood = stuff('beam', 'tar', 1.15), iron = stuff('iron', 'iron');
  const line = [[0.03, -1.27], [0.62, -1.27], [0.7, -1.18], [0.66, -0.5], [0.46, 0.1], [0.36, 0.5], [0.3, 1.22], [0.03, 1.22]];
  const p = plate(line, 0.075, wood, { bevel: 0.03, grain: 'y', back: false }), r = new THREE.Matrix4().makeBasis(v3(0, 0, 1), v3(0, 1, 0), v3(1, 0, 0));
  m.add(p, r).add(p, r.clone().premultiply(MIRROR));
  for (const y of [-0.9, -0.1, 0.75]) for (const s of [-1, 1]) m.add(box(0.03, 0.09, 0.34, iron, { bevel: 0.01 }), move(s * 0.075, y, 0.14));
  return m;
}
function wheel() {
  const m = new Mesh(), wood = stuff('beam', 'beam', 1.2), gold = stuff('gold', 'gold'), R = WHEEL.r, N = 10;
  const turnz = (o, z = 0) => m.add(o, move(0, 0, z, Math.PI / 2, 0, 0));
  const rim = (r0, r1, h, s, e = 0.012) => lathe([[r0, -h + e], [r0 + e, -h], [r1 - e, -h], [r1, -h + e], [r1, h - e], [r1 - e, h], [r0 + e, h], [r0, h - e], [r0, -h + e]], s, { sides: 30, hard: 50 });
  turnz(rim(R * 0.68, R * 0.86, 0.036, wood)); turnz(rim(R * 0.735, R * 0.805, 0.043, gold, 0.008));
  turnz(lathe([[0, -0.08], [0.08, -0.075], [0.12, -0.05], [0.12, 0.05], [0.085, 0.075], [0.045, 0.085], [0.03, 0.11], [0, 0.118]], wood, { sides: 16 }));
  turnz(lathe([[0.05, 0.083], [0.055, 0.1], [0.035, 0.12], [0, 0.128]], gold, { sides: 14 })); turnz(rim(0.112, 0.13, 0.03, gold, 0.006));
  for (let i = 0; i < N; i++) {
    const s = lathe([[0.022, 0.09], [0.024, 0.13], [0.034, 0.17], [0.026, 0.23], [0.019, 0.32], [0.026, R * 0.66], [0.02, R * 0.7], [0.02, R * 0.86], [0.03, R * 0.9], [0.022, R * 0.95], [0.034, R * 1.08], [0.032, R * 1.16], [0.018, R * 1.22], [0, R * 1.235]], wood, { sides: 7, bands: (k) => (i === 0 && k > 7 ? gold : wood) });
    m.add(s, move(0, 0, 0, 0, 0, i / N * Math.PI * 2));
  }
  turnz(lathe([[0.035, -0.26], [0.035, -0.06]], stuff('iron', 'iron'), { sides: 8 }));
  return m;
}
function gunYoke() {
  const m = new Mesh(), iron = stuff('iron', 'iron');
  m.add(lathe([[0, -0.3], [0.05, -0.3], [0.12, -0.285], [0.13, -0.26], [0.09, -0.235], [0.05, -0.23]], iron, { sides: 12 }));
  for (const s of [-1, 1]) m.add(tube([v3(0, -0.25, 0), v3(s * 0.12, -0.235, 0), v3(s * 0.205, -0.15, 0), v3(s * 0.215, -0.02, 0), v3(s * 0.215, 0.03, 0)], 0.034, iron, { sides: 7, caps: true }));
  return m;
}
function gunBarrel() {
  const m = new Mesh(), br = stuff('gold', 'brass', 0.92);
  // turned along +y, its mouth at the top, then laid down looking forward
  const P = [[0, -0.6], [0.035, -0.59], [0.05, -0.555], [0.035, -0.515], [0.03, -0.49], [0.1, -0.475], [0.15, -0.44], [0.172, -0.4], [0.172, -0.355], [0.155, -0.345], [0.152, -0.1], [0.165, -0.09], [0.165, -0.05], [0.142, -0.04], [0.135, 0.18], [0.146, 0.19], [0.146, 0.225], [0.124, 0.235], [0.102, 0.66], [0.112, 0.675], [0.112, 0.7], [0.104, 0.715], [0.122, 0.78], [0.14, 0.83], [0.142, 0.86], [0.125, 0.885], [0.075, 0.885], [0.07, 0.87]];
  const o = lathe(P, br, { sides: 18 });
  o.add(lathe([[0.071, 0.88], [0.066, 0.6], [0, 0.58]].reverse(), stuff('paint', 'soot'), { sides: 12, up: true }));
  o.add(tube([v3(-0.25, 0, 0), v3(0.25, 0, 0)], 0.043, br, { sides: 10, caps: true }));
  for (const s of [-1, 1]) o.add(tube(Array.from({ length: 7 }, (_, i) => { const a = i / 6 * Math.PI; return v3(s * 0.05, 0.02 + Math.cos(a) * 0.075, 0.13 + Math.sin(a) * 0.06); }), 0.014, br, { sides: 6 }));
  o.add(lathe([[0.02, -0.38], [0.02, -0.37]], br, { sides: 6 }));
  o.add(tube([v3(0, -0.57, 0.0), v3(0, -0.78, -0.04), v3(0, -0.95, -0.1)], (k) => mix(0.022, 0.03, k), stuff('beam', 'beam', 1.1), { sides: 7, caps: true }));
  m.add(o, move(0, 0, 0, -Math.PI / 2, 0, 0));
  return m;
}
/** The boom from the mast's middle, running aft along +z at y = 0. */
function boom() {
  const m = new Mesh(), wood = stuff('beam', 'mast'), iron = stuff('iron', 'iron'), gold = stuff('gold', 'gold'), rope = stuff('rope', 'rope'), L = RIG.boom.length;
  m.add(tube([0.3, 2, 4, 6, 8, L].map((z) => v3(0, 0, z)), (k) => 0.075 + 0.045 * Math.sin(clamp(k * 0.85 + 0.12) * Math.PI) ** 0.8, wood, { sides: 11, caps: true, wraps: 2 }));
  jaws(m, wood);
  const turnz = (z, r, w, s) => m.add(lathe([[r - 0.02, -w], [r, -w], [r, w], [r - 0.02, w]], s, { sides: 12 }), move(0, 0, z, Math.PI / 2, 0, 0));
  turnz(L - 0.16, 0.094, 0.06, gold); turnz(RIG.boom.sheet, 0.112, 0.035, iron); turnz(1.0, 0.108, 0.035, iron);
  m.add(lathe([[0, 0.085], [0.05, 0.08], [0.075, 0.05], [0.075, -0.05], [0.05, -0.08], [0, -0.085]], stuff('beam', 'beamDark', 1.2), { sides: 9 }), move(0, -0.19, RIG.boom.sheet));
  // the lacing that holds the foot of the sail
  for (let z = 0.9; z < L - 0.5; z += 0.62) m.add(tube(ring(7, (a) => v3(Math.sin(a) * 0.118, 0.03 + Math.cos(a) * 0.128, z + Math.sin(a) * 0.05)), 0.012, rope, { sides: 3, closed: true }));
  return m;
}
function jaws(m, wood) {
  const r = 0.27;
  const half = curve([[0.02, 0.62, 1], [0.12, 0.5], [r + 0.02, 0.2], [r + 0.05, -0.02], [r + 0.0, -0.2, 1], [r - 0.045, -0.17, 1], [r - 0.02, 0], [r - 0.07, 0.17], [0.09, 0.3], [0.02, 0.33, 1]], { k: 3 });
  for (const s of [-1, 1]) m.add(plate(half.map(([x, z]) => [s * x, -z]), 0.1, wood, { bevel: 0.02, back: true }), move(0, 0.05, 0, Math.PI / 2, 0, 0));
}
/** The gaff from the mast's middle, running aft along +z. */
function gaff() {
  const m = new Mesh(), wood = stuff('beam', 'mast'), iron = stuff('iron', 'iron'), gold = stuff('gold', 'gold'), rope = stuff('rope', 'rope'), L = RIG.gaff.length;
  m.add(tube([0.3, 1.5, 3, 4.5, L].map((z) => v3(0, 0, z)), (k) => 0.06 + 0.035 * Math.sin(clamp(k * 0.85 + 0.12) * Math.PI) ** 0.8, wood, { sides: 10, caps: true, wraps: 2 }));
  jaws(m, wood);
  const turnz = (z, r, w, s) => m.add(lathe([[r - 0.02, -w], [r, -w], [r, w], [r - 0.02, w]], s, { sides: 10 }), move(0, 0, z, Math.PI / 2, 0, 0));
  turnz(L - 0.13, 0.08, 0.05, gold); for (const z of RIG.gaff.halyards) turnz(z, 0.092, 0.03, iron);
  for (let z = 0.8; z < L - 0.35; z += 0.55) m.add(tube(ring(7, (a) => v3(Math.sin(a) * 0.095, -0.03 + Math.cos(a) * 0.108, z + Math.sin(a) * 0.05)), 0.012, rope, { sides: 3, closed: true }));
  return m;
}
/** One metre of rope along +y, for the lines the game stretches between two moving points. */
const line = () => tube([v3(0, 0, 0), v3(0, 0.5, 0), v3(0, 1, 0)], 1, { ...stuff('rope', 'rope') }, { sides: 5 });

/** A wooden ring round the mast, tied to the edge of the sail behind it. */
function hoop() {
  const m = new Mesh(), wood = stuff('beam', 'beam', 1.05), rope = stuff('rope', 'rope');
  m.add(tube(ring(12, (a) => v3(Math.sin(a) * 0.3, Math.cos(a) * 0.03, 0.03 + Math.cos(a) * 0.3)), 0.022, wood, { sides: 5, closed: true }));
  m.add(tube(ring(6, (a) => v3(0.0, 0.02 + Math.sin(a) * 0.05, 0.345 + Math.cos(a) * 0.04)), 0.012, rope, { sides: 4, closed: true }));
  return m;
}

/** Every mesh of the ship: { name: { mesh, at: pivot } }. */
export function build() {
  const body = new Mesh(), glow = new Mesh();
  for (const part of [hullSides, studs, bulwarkInside, rail, stern, backbone, decks, breaks, mast, bowsprit, figurehead, gear]) {
    const was = body.i.length;
    part(body, glow);
    if (process.env.AUDIT) console.log('  ', part.name.padEnd(14), (body.i.length - was) / 3);
  }
  return {
    body: { mesh: body, at: [0, 0, 0] }, glow: { mesh: glow, at: [0, 0, 0] },
    rudder: { mesh: rudder(), at: [0, 0, 7.4] }, wheel: { mesh: wheel(), at: [WHEEL.x, WHEEL.y, WHEEL.z] },
    'gun-yoke': { mesh: gunYoke(), at: [GUN.x, GUN.y, GUN.z] }, 'gun-barrel': { mesh: gunBarrel(), at: [GUN.x, GUN.y, GUN.z] },
    boom: { mesh: boom(), at: [MAST.x, RIG.boom.y, MAST.z] }, gaff: { mesh: gaff(), at: [MAST.x, 0, MAST.z] }, line: { mesh: line(), at: [0, 0, 0] }, hoop: { mesh: hoop(), at: [0, 0, 0] },
  };
}
