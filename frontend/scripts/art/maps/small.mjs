// small.mjs: what the mission's islands hold: the chests with their lids and their gold, the bottle, the fire basket for a skull's
// eye, the crossed planks over the treasure. Each about its own foot, its front along -z; a lid about its own hinge.
import * as THREE from 'three';
import { Mesh, along, box, clamp, curve, lathe, mix, move, plank, plate, random, stuff, sweep, tube, v3 } from '../ship/kit.mjs';
import { HEAPS, heapTop } from '../../../src/missions/maps/props/coins.ts';
import { ring } from '../ship/ship.mjs';

const luck = random(31);
const gold = () => stuff('gold', 'gold'), iron = () => stuff('iron', '#5b5450'), dark = () => stuff('iron', 'iron');
const studs = (m, pts, s, r = 0.02) => { for (const [p, n] of pts) m.add(lathe([[r, 0], [r * 0.9, r * 0.5], [r * 0.5, r * 0.85], [0, r]], s, { sides: 7 }), along(p, p.clone().add(n))); };

/** A strap over a barrel lid from front to back, following an outline of [z, y]. */
const strap = (m, x, line, w, t, s) => {
  const P = line.map(([z, y]) => v3(x, y, z));
  m.add(sweep([[-w, -0.004], [-w, t * 0.7], [-w * 0.8, t], [w * 0.8, t], [w, t * 0.7], [w, -0.004]], P.map((p, i) => { const T = P[Math.min(P.length - 1, i + 1)].clone().sub(P[Math.max(0, i - 1)]).normalize(), y = v3(0, T.z, -T.y); return { p, x: v3(1, 0, 0), y: y.dot(p.clone().sub(v3(x, 0, 0))) < 0 ? y.negate() : y }; }), s));
};

/** A chest: [box, lid], `w` wide, `d` deep, its box `h` high and its lid `r` over that, hinged at the back. */
export function chest({ w, d, h, r, wood, band, bandW = 0.055, bands, lock }) {
  const b = new Mesh(), l = new Mesh(), t = 0.05, tilt = 0.05, W = (y) => w * (1 - tilt * (1 - y / h)), D = (y) => d * (1 - tilt * (1 - y / h));
  const n = Math.max(3, Math.round(h / 0.17));
  for (let i = 0; i < n; i++) {
    const y = (i + 0.5) * h / n, a = h / n - 0.006;
    for (const s of [-1, 1]) {
      b.add(box(W(y), a, t, plank(wood, 0.16), { bevel: 0.01, cuts: 2 }), move(0, y, s * (D(y) / 2 - t / 2), s * -tilt * 0.5, 0, 0));
      b.add(box(t, a, D(y) - t * 1.6, plank(wood, 0.16), { bevel: 0.01 }), move(s * (W(y) / 2 - t / 2), y, 0, 0, 0, s * tilt * 0.5));
    }
  }
  b.add(box(w * 0.94, 0.05, d * 0.92, plank(wood, 0.1, 0.7), { bevel: 0.008 }), move(0, 0.05, 0));
  for (const s of [-1, 1]) b.add(box(0.12, 0.07, d * 0.96, stuff('beam', 'beamDark', 1.2), { bevel: 0.02 }), move(s * w * 0.34, 0.0, 0));
  // iron corners, straps, a rim
  for (const x of [-1, 1]) for (const z of [-1, 1]) b.add(sweep([[0, 0], [0.1, 0], [0.1, 0.018], [0.018, 0.018], [0.018, 0.1], [0, 0.1]], [0.0, h * 0.5, h].map((y) => ({ p: v3(x * (W(y) / 2 + 0.014), y, z * (D(y) / 2 + 0.014)), x: v3(-x, 0, 0), y: v3(0, 0, -z) })), band));
  for (const x of bands) for (const s of [-1, 1]) { b.add(sweep([[-bandW, 0], [-bandW, 0.012], [-bandW * 0.8, 0.018], [bandW * 0.8, 0.018], [bandW, 0.012], [bandW, 0]], [0.01, h].map((y) => ({ p: v3(x * w / 2, y, s * D(y) / 2), x: v3(1, 0, 0), y: v3(0, 0, s) })), band)); studs(b, [0.18, 0.5, 0.82].map((k) => [v3(x * w / 2, k * h, s * (D(k * h) / 2 + 0.016)), v3(0, 0, s)]), band); }
  for (const s of [-1, 1]) { b.add(box(w + 0.03, 0.05, 0.03, band, { bevel: 0.01, cuts: 3 }), move(0, h - 0.025, s * (d / 2 + 0.006))); b.add(box(0.03, 0.05, d + 0.03, band, { bevel: 0.01 }), move(s * (w / 2 + 0.006), h - 0.025, 0)); }
  // ring handles at the ends
  for (const s of [-1, 1]) { b.add(lathe([[0.05, 0], [0.05, 0.012], [0.025, 0.03], [0, 0.034]], band, { sides: 9 }), move(s * (w / 2 + 0.002), h * 0.62, 0, 0, 0, -s * Math.PI / 2)); b.add(tube(ring(14, (a) => v3(s * (w / 2 + 0.05 + 0.02 * Math.cos(a)), h * 0.62 - 0.075 + Math.cos(a) * 0.075, Math.sin(a) * 0.105)), 0.014, band, { sides: 6, closed: true })); }
  // ---- the lid, about its hinge (0, h, d / 2)
  const K = 9, arc = (k, out = 0) => { const a = k * Math.PI; return [Math.cos(a) * -(d / 2 + out) - d / 2, Math.sin(a) * (r + out) + 0.004]; };
  for (let i = 0; i < K; i++) {
    const [z0, y0] = arc(i / K), [z1, y1] = arc((i + 1) / K), len = Math.hypot(z1 - z0, y1 - y0), c = v3(0, (y0 + y1) / 2, (z0 + z1) / 2), th = Math.atan2(y1 - y0, z1 - z0);
    l.add(box(w - 0.004, 0.045, len + 0.006, plank(wood, 0.16), { bevel: 0.008, cuts: 2, grain: 0 }), new THREE.Matrix4().multiplyMatrices(move(c.x, c.y, c.z, -th, 0, 0), move(0, i / K < 0.5 ? -0.02 : -0.02, 0)));
  }
  const cap = [...Array.from({ length: 13 }, (_, i) => arc(i / 12, -0.02))].map(([z, y]) => [z, Math.max(0.002, y)]);
  for (const s of [-1, 1]) { const M = new THREE.Matrix4().makeBasis(v3(0, 0, -s), v3(0, 1, 0), v3(s, 0, 0)).setPosition(s * (w / 2 - 0.05), 0, 0); l.add(plate(cap.map(([z, y]) => [-s * z, y]), 0.045, plank(wood, 0.1), { bevel: 0.006, back: true }), M); }
  for (const x of [-1, ...bands, 1]) strap(l, x * (w / 2 - (Math.abs(x) === 1 ? 0.045 : 0)), Array.from({ length: 13 }, (_, i) => arc(i / 12, 0.006)), Math.abs(x) === 1 ? 0.05 : bandW, 0.018, band);
  for (const x of bands) studs(l, [0.15, 0.38, 0.62, 0.85].map((k) => { const [z, y] = arc(k, 0.022), a = k * Math.PI; return [v3(x * w / 2, y, z), v3(0, Math.sin(a), -Math.cos(a))]; }), band);
  l.add(box(w + 0.02, 0.045, 0.03, band, { bevel: 0.01, cuts: 3 }), move(0, 0.024, -d - 0.004));
  // the lock: a plate on the lid's lip, hanging over the box
  const L = lock.size; l.add(plate(curve([[-L * 0.8, -L], [L * 0.8, -L], [L, -L * 0.1], [L * 0.62, L * 0.55], [0, L * 0.75], [-L * 0.62, L * 0.55], [-L, -L * 0.1]].map((p, i) => (i < 2 ? [...p, 1] : p)), { k: 3 }), 0.035, lock.stuff, { bevel: 0.012 }), move(0, 0.0, -d - 0.014, 0, Math.PI, 0));
  l.add(lathe([[L * 0.3, 0], [L * 0.27, 0.01], [L * 0.14, 0.012], [0, 0.004]], stuff('paint', 'soot'), { sides: 12 }), move(0, -L * 0.2, -d - 0.048, -Math.PI / 2, 0, 0)); l.add(box(L * 0.12, L * 0.42, 0.012, stuff('paint', 'soot'), { bevel: 0 }), move(0, -L * 0.5, -d - 0.05));
  return [b, l];
}

/** One coin, its under side left out: nobody sees it. */
const COIN = () => lathe([[0, 0.017], [0.034, 0.016], [0.045, 0.018], [0.047, 0]], gold(), { sides: 12, hard: 30, up: true });
/** The mound a heap's coins lie on (props/coins.ts strews them), with cups and stones in it when it is `rich`. */
function heap({ w, d, y, up }, rich) {
  const m = new Mesh(), top = (x, z) => y + heapTop(x, z, w, d, up);
  const g = gold(), deep = stuff('gold', 'goldDeep', 0.8), nu = 12, nv = 8, id = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const x = mix(-w / 2, w / 2, i / nu), z = mix(-d / 2, d / 2, j / nv), e = 0.02; id.push(m.vert(v3(x, top(x, z) - 0.015, z), v3(-(top(x + e, z) - top(x - e, z)) / (2 * e), 1, -(top(x, z + e) - top(x, z - e)) / (2 * e)).normalize(), deep, x, clamp(0.5 + z))); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const q = j * (nu + 1) + i; m.quad(id[q], id[q + 1], id[q + nu + 2], id[q + nu + 1]); }
  if (rich) {
    const cup = lathe([[0.075, 0], [0.07, 0.012], [0.02, 0.03], [0.014, 0.075], [0.03, 0.09], [0.075, 0.13], [0.088, 0.2], [0.08, 0.2], [0.066, 0.135], [0, 0.11]], g, { sides: 14 });
    m.add(cup, move(-w * 0.24, top(-w * 0.24, -0.05) + 0.02, -0.02, 0.35, 0.3, 0.5)); m.add(cup, move(w * 0.3, top(w * 0.3, 0.08) + 0.0, 0.1, -0.9, 0.2, -0.7, 1.05));
    const crown = new Mesh(); crown.add(lathe([[0.1, 0], [0.112, 0.004], [0.112, 0.05], [0.1, 0.054]], g, { sides: 20 })); for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2; crown.add(lathe([[0.03, 0], [0.006, 0.075], [0.016, 0.09], [0, 0.104]], g, { sides: 6 }), move(Math.sin(a) * 0.106, 0.045, Math.cos(a) * 0.106)); crown.add(lathe([[0.017, 0], [0.012, 0.01], [0, 0.014]], stuff('paint', i % 2 ? '#d8233a' : '#1f9fd0'), { sides: 8 }), move(Math.sin(a) * 0.112, 0.026, Math.cos(a) * 0.112, Math.PI / 2, 0, -a)); }
    m.add(crown, move(w * 0.06, top(w * 0.06, 0.06) + 0.01, 0.07, -0.32, 0.4, 0.12, 1.15));
    [['#e0203c', -0.12, -0.18], ['#17b57a', 0.2, -0.16], ['#2a7fe8', -0.33, 0.12], ['#e0203c', 0.36, -0.03], ['#17b57a', -0.02, 0.2], ['#8a4be0', 0.12, -0.22]].forEach(([c, x, z], i) => { const q = lathe([[0, 0.05], [0.026, 0.045], [0.044, 0.022], [0, -0.03]], stuff('paint', c, 1.15), { sides: 8, hard: 10 }); m.add(q, move(x * w, top(x * w, z * d * 1.8) + 0.024, z * d * 1.8, 0.3, i, 0.4, 1.1 + 0.3 * luck())); });
    for (let k = 0; k < 24; k++) { const a = k / 24, x = mix(-0.42, 0.06, a) * w, z = -d * 0.36 - Math.sin(a * 3.1) * 0.05; m.add(lathe([[0, 0.022], [0.016, 0.016], [0.022, 0], [0.016, -0.016], [0, -0.022]], stuff('paint', '#fdf3e4', 1.15), { sides: 6, hard: 90 }), move(x, Math.max(y + 0.012, top(x, z)) + 0.018, z)); }
  }
  return m;
}

/** The iron basket that holds a fire, 2.5 m across on three legs, 2.1 m to its rim: ribs, hoops and a dish of coals. */
function basket() {
  const m = new Mesh(), s = iron(), R = 1.25, n = 14, rim = 2.1, floor = 1.05;
  const prof = (k) => [mix(0.62, R, k ** 0.7), mix(floor, rim, k)];
  for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, P = [0, 0.3, 0.65, 1].map((k) => { const [r, y] = prof(k); return v3(Math.sin(a) * r, y, Math.cos(a) * r); }), tip = v3(Math.sin(a) * (R + 0.2), rim + 0.42, Math.cos(a) * (R + 0.2)); m.add(tube([...P, tip], (k) => (k > 0.95 ? 0.004 : mix(0.055, 0.045, k)), s, { sides: 6, caps: true })); }
  for (const k of [0, 0.42, 1]) { const [r, y] = prof(k), t = k === 1 ? 0.085 : 0.055; m.add(lathe([[r - 0.02, y - t], [r + 0.045, y - t * 0.8], [r + 0.055, y], [r + 0.045, y + t * 0.8], [r - 0.02, y + t]], s, { sides: 28 })); }
  m.add(lathe([[0, floor - 0.06], [0.6, floor - 0.05], [0.66, floor + 0.03]], s, { sides: 24 }));
  for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2 + 0.5, d = v3(Math.sin(a), 0, Math.cos(a)), P = [[0.6, floor], [0.86, 0.72], [0.72, 0.36], [1.05, 0.05], [1.24, 0.1]].map(([r, y]) => d.clone().multiplyScalar(r).add(v3(0, y, 0))); m.add(tube(new THREE.CatmullRomCurve3(P).getPoints(12), (k) => mix(0.085, 0.05, k), s, { sides: 7, caps: true })); }
  m.add(tube(ring(20, (a) => v3(Math.sin(a) * 0.7, 0.4, Math.cos(a) * 0.7)), 0.035, s, { sides: 6, closed: true }));
  // logs and coals
  for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 0.35 + (i % 3) * 0.2, L = 0.8 + luck() * 0.5; m.add(lathe([[0, 0], [0.1, 0], [0.11, 0.04], [0.105, L], [0, L]], stuff('beam', '#3a2a22'), { sides: 8 }), move(Math.sin(a) * r, 1.25 + (i % 3) * 0.1, Math.cos(a) * r, 1.1 + luck() * 0.4, a, luck() * 0.5)); }
  return m;
}
function coals() { const m = new Mesh(); for (let i = 0; i < 26; i++) { const a = i * 2.39996, r = Math.sqrt(i / 26) * 0.82, k = 0.09 + luck() * 0.09; m.add(lathe([[0, k], [k * 0.8, k * 0.6], [k, 0], [k * 0.7, -k * 0.6]], stuff('paint', '#ffffff'), { sides: 6, hard: 20 }), move(Math.sin(a) * r, 1.2 + (1 - r) * 0.22 + luck() * 0.06, Math.cos(a) * r, luck(), luck() * 6, luck())); } return m; }

/** A bottle a metre long lying along z, its neck to -z: [cork and rope, the scroll inside]. The glass is the game's. */
function stopper() {
  const m = new Mesh();
  m.add(lathe([[0, -0.07], [0.052, -0.07], [0.058, 0], [0.066, 0.05], [0.06, 0.085], [0, 0.09]], stuff('plank3', '#c99a62'), { sides: 14 }), move(0, 0.2, -0.47, -Math.PI / 2, 0, 0));
  for (const z of [-0.4, -0.365, -0.33]) m.add(tube(ring(14, (a) => v3(Math.sin(a) * 0.078, 0.2 + Math.cos(a) * 0.078, z + 0.004 * Math.sin(a))), 0.018, stuff('rope', 'rope'), { sides: 5, closed: true }));
  m.add(tube([v3(0.06, 0.15, -0.35), v3(0.12, 0.1, -0.3), v3(0.15, 0.02, -0.2)], 0.014, stuff('rope', 'rope'), { sides: 5, caps: true }));
  const paper = stuff('paint', '#f1dfb0'), roll = Array.from({ length: 30 }, (_, i) => { const a = i / 29 * Math.PI * 5, r = 0.03 + a * 0.0044; return [Math.cos(a) * r, Math.sin(a) * r]; });
  for (const f of [1, -1]) { const rows = [-0.2, 0.32].map((z) => roll.map(([x, y], i) => { const q = roll[Math.min(29, i + 1)], o = roll[Math.max(0, i - 1)], n = v3(q[1] - o[1], -(q[0] - o[0]), 0).normalize().multiplyScalar(f); return m.vert(v3(x + n.x * 0.001, 0.19 + y + n.y * 0.001, z), n, paper, i * 0.02, z < 0 ? 0.05 : 0.95); })); for (let i = 0; i < 29; i++) m.quad(rows[0][i], rows[0][i + 1], rows[1][i + 1], rows[1][i]); }
  m.add(tube(ring(12, (a) => v3(Math.sin(a) * 0.106, 0.19 + Math.cos(a) * 0.106, 0.05)), 0.012, stuff('paint', '#c8331f'), { sides: 5, closed: true }));
  return m;
}

/** The X over the treasure: two arms of two dark planks each, 4 m from end to end, so that one can be thrown aside at a time. */
function arm(ry, y, rz) {
  const m = new Mesh();
  for (const s of [-1, 1]) {
    const L = 4 + luck() * 0.2, w = 0.27, line = [[-L / 2, -w / 2], [L / 2 - 0.12, -w / 2], [L / 2, 0], [L / 2 - 0.2, w / 2], [-L / 2 + 0.1, w / 2]];
    m.add(plate(line, 0.075, stuff(`plank${s > 0 ? 1 : 4}`, s > 0 ? '#7a4229' : '#693a25'), { bevel: 0.016, grain: 'x' }), new THREE.Matrix4().multiplyMatrices(move(0, y, 0, rz, ry, 0), new THREE.Matrix4().makeBasis(v3(0, 0, 1), v3(1, 0, 0), v3(0, 1, 0)).setPosition(s * w * 0.51, 0, (luck() - 0.5) * 0.2)));
  }
  if (y > 0.05) for (const [x, z] of [[-0.18, -0.02], [0.18, 0.05], [0, 0.2], [0.02, -0.2]]) m.add(lathe([[0.05, 0], [0.045, 0.025], [0.02, 0.04], [0, 0.042]], dark(), { sides: 9 }), move(x, y + 0.073, z));
  return m;
}

export function small() {
  const out = {};
  const put = (name, [b, l]) => { out[name] = b; out[`${name}-lid`] = l; };
  put('strongbox', chest({ w: 1.1, d: 0.7, h: 0.5, r: 0.2, wood: '#6f4526', band: iron(), bandW: 0.05, bands: [-0.5, 0, 0.5], lock: { size: 0.11, stuff: stuff('gold', 'brass') } }));
  put('treasure', chest({ w: 1.6, d: 0.98, h: 0.66, r: 0.4, wood: '#9c4a26', band: gold(), bandW: 0.06, bands: [-0.42, 0.42], lock: { size: 0.17, stuff: gold() } }));
  put('hoard', chest({ w: 0.9, d: 0.58, h: 0.4, r: 0.22, wood: '#3d7f86', band: stuff('gold', 'brass'), bandW: 0.045, bands: [-0.45, 0.45], lock: { size: 0.1, stuff: stuff('gold', 'brass') } }));
  out['treasure-gold'] = heap(HEAPS.treasure, true); out['hoard-gold'] = heap(HEAPS.hoard, false); out.coin = COIN();
  out.basket = basket(); out.coals = coals(); out.stopper = stopper(); out['cross-a'] = arm(Math.PI / 4 + 0.05, 0.02, 0.008); out['cross-b'] = arm(-Math.PI / 4 + 0.03, 0.1, -0.012);
  return out;
}
