// wreck.mjs: the wreck on Wrecker's Isle, to the numbers of src/missions/maps/props/wreckShape.ts. A dead ship is made the way a live one
// was: a skin of real planks over ribs, a plank gone here and there, so what light comes in comes in between timbers.
import * as THREE from 'three';
import { BREACH, DECK_B, KEEL_Z, QUARTER_X, STERN_X, BOW_X, deckB, hullAt, lie, railB, sheerB, skin, sternX, stemX } from '../../../src/missions/maps/props/wreckShape.ts';
import { Mesh, along, box, clamp, lathe, mix, move, plank, plate, random, rnd, slack, smooth, stuff, sweep, tube, v3 } from '../ship/kit.mjs';
import { barrel, coil } from '../ship/ship.mjs';

const luck = random(77);
const V = (p) => v3(...p);
/** Driftwood: silver where the sun has it, brown where it is wet. */
const GREY = ['#b3a084', '#a08a6c', '#bba888', '#94795a', '#a99679'], BAND = ['#3f8f95', '#4d9aa0', '#388289'], BELOW = ['#6e5a3e', '#5f5038', '#776142', '#5c5a3a'];
const pick = (list) => list[Math.floor(luck() * list.length)];

/** A plank as a bent board, both faces, its upper edge and (`edges`) its lower one: through `pts` of { p, n (out of the ship), w (half width there) }. */
function board(m, pts, s, thick = 0.075, edges = false) {
  const n = pts.length; if (n < 2) return;
  const dir = pts.map((_, i) => pts[Math.min(n - 1, i + 1)].p.clone().sub(pts[Math.max(0, i - 1)].p).normalize());
  const up = pts.map((q, i) => q.n.clone().cross(dir[i]).normalize());
  const u0 = luck() * 2.4; let L = 0;
  const rows = pts.map((q, i) => {
    if (i) L += q.p.distanceTo(pts[i - 1].p);
    const k0 = 0.5 - q.w / 0.105 * 0.5, k1 = 1 - k0, at = (sg, out) => q.p.clone().addScaledVector(up[i], sg * q.w).addScaledVector(q.n, out);
    const E = (sg, out, nn, k) => m.vert(at(sg, out), nn, s, u0 + L, clamp(k));
    return { f: [E(-1, thick, q.n, k0), E(1, thick, q.n, k1)], b: [E(-1, 0, q.n.clone().negate(), k0), E(1, 0, q.n.clone().negate(), k1)], t: [E(1, thick, up[i], 0.1), E(1, 0, up[i], 0.45)], ...(edges ? { d: [E(-1, thick, up[i].clone().negate(), 0.1), E(-1, 0, up[i].clone().negate(), 0.45)] } : null) };
  });
  for (let i = 0; i + 1 < n; i++) for (const k of edges ? ['f', 'b', 't', 'd'] : ['f', 'b', 't']) m.quad(rows[i][k][0], rows[i][k][1], rows[i + 1][k][1], rows[i + 1][k][0]);
  for (const i of [0, n - 1]) { const q = pts[i], nn = dir[i].clone().multiplyScalar(i ? 1 : -1), c = [[-1, 0], [1, 0], [1, thick], [-1, thick]].map(([sg, o], j) => m.vert(q.p.clone().addScaledVector(up[i], sg * q.w).addScaledVector(q.n, o), nn, s, u0 + j * 0.03, 0.3 + j * 0.1)); m.quad(...c); }
}

const e = 0.05;
/** The skin's outward normal where it lies. */
function out(x, b, side) {
  const A = V(hullAt(Math.max(BOW_X, x - e), b, side)), B = V(hullAt(Math.min(STERN_X, x + e), b, side)), C = V(hullAt(x, b - e, side)), D = V(hullAt(x, b + e, side));
  const n = B.sub(A).cross(D.sub(C)).normalize(), mid = V(lie(x, 0, 3));
  return n.dot(V(hullAt(x, b, side)).sub(mid)) < 0 ? n.negate() : n;
}
const stationsX = (x0, x1) => { const o = []; for (let x = x0; x < x1 - 0.2;) { o.push(x); x += x < -7 ? 0.4 : x < -4.5 ? 0.7 : 1.05; } o.push(x1); return o; };

/** Which strakes there are: their middle's height as a share from the keel to the sheer, and above it in rows. */
const N = 20;
const strakes = [];
{ // even steps round her girth amidships
  const P = Array.from({ length: 201 }, (_, i) => { const b = i / 200 * 4.9; return [skin(0, b).a, b]; }), G = [0];
  for (let i = 1; i <= 200; i++) G.push(G[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const at = (g) => { let i = 1; while (i < 200 && G[i] < g) i++; return mix(P[i - 1][1], P[i][1], (g - G[i - 1]) / (G[i] - G[i - 1])) / 4.9; };
  for (let j = 0; j < N; j++) strakes.push({ d0: at(j / N * G[200]), d1: at((j + 1) / N * G[200]), j });
}
const bLow = (s, x) => s.d0 * sheerB(x), bHigh = (s, x) => s.d1 * sheerB(x);

/** What the shot takes out of her: over x, how high it goes. Narrower at the top, with a torn edge. */
const inBreach = (x, y, tear) => Math.abs(x - BREACH.x) < (BREACH.half + 0.22 + tear) * Math.sqrt(clamp(1 - ((y - 0.6) / (BREACH.high + 0.45 - 0.6)) ** 3 * (y > 0.6 ? 1 : 0)));

export function wreck() {
  const body = new Mesh(), plug = new Mesh(), torn = new Mesh();
  // ---- her planks
  const run = (side, b0, b1, colours, j, holes) => {
    // boards end on ribs, never two rows on the same one
    const ends = [BOW_X]; let x = BOW_X + 1.6 + (j * 1.37 % 3.1); while (x < STERN_X - 1) { ends.push(x); x += 2.6 + luck() * 1.7; } ends.push(STERN_X);
    for (let i = 0; i + 1 < ends.length; i++) {
      const xa = ends[i] + (i ? 0.012 : 0), xb = ends[i + 1] - 0.012, s = { ...stuff(`plank${Math.floor(luck() * 6)}`, pick(colours), 0.9 + luck() * 0.24) };
      if (holes(i, (xa + xb) / 2, side)) continue;
      const spring = luck() < 0.1 ? 0.12 + luck() * 0.2 : 0;                    // a board sprung from its nails
      const pts = (x0, x1, open) => {
        const list = stationsX(x0, x1);
        return list.map((q, k) => {
          const lo = b0(q), hi = Math.min(b1(q), railB(q)); if (hi - lo < 0.02) return null;
          const b = (lo + hi) / 2, nn = out(q, b, side), p = V(hullAt(q, b, side)), A = V(hullAt(q, lo, side)), B = V(hullAt(q, hi, side));
          const end = open === 1 ? list.at(-1) - q : open === -1 ? q - list[0] : 9;   // toward a torn end it frays to a splinter
          return { p: p.addScaledVector(nn, 0.01 + spring * smooth(0.6, 1, k / (list.length - 1))), n: nn, w: Math.max(0.006, (A.distanceTo(B) / 2 - 0.006) * (end < 0.42 ? mix(0.08, 0.95, end / 0.42) : 1)) };
        }).filter(Boolean);
      };
      const y = hullAt(BREACH.x, (b0(0) + Math.min(b1(0), railB(0))) / 2, side)[1];
      const tear = 0.12 + luck() * 0.4, tear2 = 0.12 + luck() * 0.4;
      if (side > 0 && y < BREACH.high + 0.4 && y > -1.2 && xa < BREACH.x + 1.6 && xb > BREACH.x - 1.6) {
        let a = null, b = null;
        for (let q = -2.2; q <= 0; q += 0.02) if (a === null && inBreach(q, y, tear)) a = q;
        for (let q = 2.2; q >= 0; q -= 0.02) if (b === null && inBreach(q, y, tear2)) b = q;
        if (a !== null && b !== null && b > xa && a < xb) {
          if (a - xa > 0.35) board(body, fray(pts(xa, a, 1), 1), s);
          if (xb - b > 0.35) board(body, fray(pts(b, xb, -1), -1), s);
          continue;
        }
      }
      board(body, pts(xa, xb, 0), s);
    }
  };
  // The torn ends stand out of her, the way they were blown (from outside in, and back).
  const fray = (pts, way) => { const bend = 0.1 + luck() * 0.25, n = pts.length; return pts.map((q, i) => { const k = way > 0 ? i / (n - 1) : 1 - i / (n - 1), last = Math.max(0, k - 0.55) / 0.45; return { ...q, p: q.p.clone().addScaledVector(q.n, -bend * last * last) }; }); };
  const gone = new Set(['1:15:2', '1:16:2', '1:17:4', '1:11:4', '1:12:4', '1:18:1', '1:9:1', '1:14:3']);
  for (const side of [1, -1]) {
    for (const s of strakes) {
      if (side < 0 && s.j < 9) continue;                                         // under the sand
      const colours = s.d0 * 4.9 < 1.7 ? BELOW : s.j === N - 2 || s.j === N - 3 ? BAND : GREY;
      run(side, (x) => bLow(s, x), (x) => bHigh(s, x), colours, s.j, (i) => gone.has(`${side}:${s.j}:${i}`));
    }
    for (let j = 0; j < 14; j++) run(side, (x) => sheerB(x) + j * 0.24, (x) => sheerB(x) + j * 0.24 + 0.24, j < 1 ? BAND : GREY, j + 5, (i, x) => luck() < (x > 3 ? 0.13 : 0.24) || (side > 0 && x < -5.5 && x > -8 && j > 1));
  }
  // ---- the odd boards somebody once nailed over the weak place: new wood on old, every which way
  for (let j = 0; j < 12; j++) {
    const y = -0.5 + j * 0.285, half = 1.5 + luck() * 0.55 - Math.max(0, j - 8) * 0.12, tilt = (luck() - 0.5) * 0.16, s = stuff(`plank${j % 6}`, pick(['#e0a45c', '#d39149', '#e8b270', '#c98240']), 0.95 + luck() * 0.15);
    const pts = Array.from({ length: 7 }, (_, i) => {
      const x = mix(-half, half, i / 6) + (luck() - 0.5) * 0.02, want = y + tilt * x; let b = 0.05; while (b < 5 && hullAt(x, b, 1)[1] < want) b += 0.02;
      const n = out(x, b, 1); return { p: V(hullAt(x, b, 1)).addScaledVector(n, 0.1 + (j % 2) * 0.018), n, w: 0.142 };
    });
    board(plug, pts, s, 0.06, true);
    for (const i of [0, 6]) for (const q of [-0.06, 0.06]) { const at = pts[i], d = pts[3].p.clone().sub(at.p).normalize(), up = at.n.clone().cross(d); plug.add(lathe([[0.03, 0], [0.024, 0.014], [0, 0.02]], stuff('iron', 'iron'), { sides: 6 }), new THREE.Matrix4().multiplyMatrices(along(at.p.clone().addScaledVector(at.n, 0.058).addScaledVector(d, 0.12).addScaledVector(up, q), at.p.clone().addScaledVector(at.n, 1)), move(0, 0, 0))); }
  }
  // a painted cross on them: the sign of whoever left the powder
  for (const t of [-1, 1]) { const pts = Array.from({ length: 9 }, (_, i) => { const k = mix(-0.8, 0.8, i / 8), x = k, want = 1.25 + t * k; let b = 0.05; while (b < 5 && hullAt(x, b, 1)[1] < want) b += 0.02; const n = out(x, b, 1); return { p: V(hullAt(x, b, 1)).addScaledVector(n, 0.176), n, w: 0.095 * (1 - 0.25 * Math.abs(k)) }; }); board(plug, pts, stuff('paint', '#c8331f'), 0.012); }
  // ---- ribs: they show in every gap, and the light goes between them
  const rib = (x, side, b0, b1, m = body) => {
    const n = Math.max(3, Math.round((b1 - b0) / 0.42)), s = stuff('beam', pick(['#8d7253', '#7d6245', '#977d5e']));
    const path = Array.from({ length: n + 1 }, (_, i) => { const b = mix(b0, b1, i / n), N1 = out(x, b, side), p = V(hullAt(x, b, side)).addScaledVector(N1, -0.1); return { p, x: v3(1, 0, 0), y: N1 }; });
    m.add(sweep([[-0.085, -0.09], [-0.085, 0.1], [0.085, 0.1], [0.085, -0.09]], path, s));
  };
  for (let x = -9.2; x < 9.2; x += 0.92) {
    const mid = Math.abs(x - BREACH.x) < BREACH.half + 0.25;
    let from = 0.12; if (mid) { while (hullAt(x, from, 1)[1] < BREACH.high + 0.12) from += 0.02; }
    rib(x, 1, from, railB(x) - (luck() < 0.4 ? 0.2 : -0.15 - luck() * 0.35)); rib(x, -1, 2.6, railB(x) - (luck() < 0.5 ? 0.5 * luck() : -0.2));
  }
  // ---- wales, keel, stem and sternpost
  const wale = (f, side, r, s, x0 = BOW_X, x1 = STERN_X) => body.add(sweep([[-0.02, -r], [0.07, -r * 0.8], [0.095, 0], [0.07, r * 0.8], [-0.02, r]], stationsX(x0, x1).map((x) => { const N1 = out(x, f(x), side), T = V(hullAt(Math.min(STERN_X, x + e), f(x + e), side)).sub(V(hullAt(Math.max(BOW_X, x - e), f(x - e), side))).normalize(); return { p: V(hullAt(x, f(x), side)).addScaledVector(N1, 0.07), x: N1, y: T.cross(N1).normalize() }; }), s));
  for (const side of [1, -1]) { wale((x) => sheerB(x) * 0.985, side, 0.11, stuff('beam', '#6b4c31')); wale((x) => sheerB(x) * 0.79, side, 0.13, stuff('beam', '#6b4c31')); wale((x) => railB(x), side, 0.09, stuff('beam', '#8a6a49'), side > 0 ? -5.4 : BOW_X, STERN_X); }
  const spine = (line, w, s) => { const pts = line.map(([x, b]) => V(lie(x, 0, b))), up = V(lie(0, 0, 1)).sub(V(lie(0, 0, 0))).normalize(), ac = V(lie(0, 1, 0)).sub(V(lie(0, 0, 0))).normalize(); body.add(sweep([[-w, -0.16], [-w, 0.16], [w, 0.16], [w, -0.16]], pts.map((p, i) => { const T = pts[Math.min(pts.length - 1, i + 1)].clone().sub(pts[Math.max(0, i - 1)]).normalize(); return { p, x: ac, y: T.clone().cross(ac).normalize().multiplyScalar(up.dot(T.clone().cross(ac)) < 0 ? -1 : 1) }; }), s)); };
  spine([[-6.6, -0.12], [-3, -0.14], [0, -0.14], [4, -0.14], [8.7, -0.12]], 0.15, stuff('beam', '#54432f'));
  spine([0, 0.3, 0.8, 1.5, 2.3, 3.2, 4.2, 5.2, 6.2, 7.1].map((b) => [stemX(b) - 0.12, b]), 0.14, stuff('beam', '#6b4c31'));
  spine([0, 1, 2, 3].map((b) => [sternX(b) + 0.1, b]), 0.13, stuff('beam', '#5d432c'));
  // ---- the stern: upright boards, and three windows with their shutters hanging
  const sternAt = (t, b) => { const p = skin(STERN_X, b); return V(lie(p.x + 0.1 * (1 - t * t), t * p.a, b)); };
  for (let i = 0; i < 24; i++) {
    const t0 = mix(-1, 1, i / 24), t1 = mix(-1, 1, (i + 1) / 24), t = (t0 + t1) / 2, top = railB(STERN_X) - 0.1 + 0.5 * (1 - t * t) - (luck() < 0.3 ? luck() * 1.1 : 0);
    const s = stuff(`plank${i % 6}`, i % 9 === 4 ? '#3f8f95' : pick(GREY), 0.95), pts = [], n = v3(1, 0, 0).applyAxisAngle(v3(0, 0, 1), 0);
    for (let k = 0; k <= 6; k++) { const b = mix(0.9, top, k / 6), A = sternAt(t0, b), B = sternAt(t1, b); pts.push({ p: A.clone().lerp(B, 0.5), n, w: A.distanceTo(B) / 2 - 0.006 }); }
    if (luck() > 0.07) board(body, pts, s);
  }
  for (const t of [-0.55, 0, 0.55]) {
    const c = sternAt(t, 7.05), up = V(lie(0, 0, 1)).sub(V(lie(0, 0, 0))).normalize(), ac = V(lie(0, 1, 0)).sub(V(lie(0, 0, 0))).normalize(), M = new THREE.Matrix4().makeBasis(ac.clone().negate(), up, v3(1, 0, 0)).setPosition(c.clone().add(v3(0.09, 0, 0)));
    body.add(plate([[-0.36, -0.4], [0.36, -0.4], [0.36, 0.3], [0.2, 0.46], [-0.2, 0.46], [-0.36, 0.3]], 0.09, stuff('gold', '#b98a3a'), { bevel: 0.02, holes: [[[-0.27, -0.31], [0.27, -0.31], [0.27, 0.26], [0.15, 0.37], [-0.15, 0.37], [-0.27, 0.26]]] }), M);
    body.add(box(0.56, 0.72, 0.02, stuff('paint', '#1c1a22'), { bevel: 0 }), M.clone().multiply(move(0, 0, 0.01)));
    body.add(box(0.035, 0.7, 0.05, stuff('beam', '#8a6a49')), M.clone().multiply(move(0, 0, 0.04)));
  }
  for (const b of [6.2, 7.9]) body.add(tube(Array.from({ length: 9 }, (_, i) => sternAt(mix(-1, 1, i / 8), b).add(v3(0.12, 0, 0))), 0.07, stuff('beam', '#6b4c31'), { sides: 6, caps: true }));
  // ---- her deck, which is the roof of whoever walks in: beams, and boards with the sky between them
  const dk = (x, a, b = deckB(x)) => V(lie(x, a, b)), dn = V(lie(0, 0, 1)).sub(V(lie(0, 0, 0))).normalize(), da = V(lie(0, 1, 0)).sub(V(lie(0, 0, 0))).normalize();
  const edge = (x, b = deckB(x)) => { let q = x; for (let k = 0; k < 6; k++) q += x - skin(clamp((q - BOW_X) / (STERN_X - BOW_X)) * (STERN_X - BOW_X) + BOW_X, b).x; return skin(Math.max(BOW_X, Math.min(STERN_X, q)), b).a - 0.12; };
  for (let x = -8.7; x < QUARTER_X; x += 1.16) { const w = edge(x) - 0.05, s = stuff('beam', '#7d6245'); body.add(sweep([[-0.09, -0.2], [-0.09, 0], [0.09, 0], [0.09, -0.2]], [-1, -0.33, 0.33, 1].map((k) => ({ p: dk(x, k * w).addScaledVector(dn, -0.03 + 0.05 * (1 - k * k)), x: v3(1, 0, 0), y: dn })), s)); }
  const HATCH = { x: [-3.4, -1.7], a: [-0.95, 0.95] };
  for (let r = 0; r < 28; r++) {
    const a = -3.36 + r * 0.24; let x = -9.6 + (r * 0.83 % 1.9);
    while (x < QUARTER_X) {
      const len = 1.9 + luck() * 1.8, x1 = Math.min(QUARTER_X, x + len), s = stuff(`plank${Math.floor(luck() * 6)}`, pick(['#c6ab82', '#b89a70', '#cdb48e', '#a98a62']), 0.92 + luck() * 0.18);
      const parts = a > HATCH.a[0] && a < HATCH.a[1] ? [[x, Math.min(x1, HATCH.x[0])], [Math.max(x, HATCH.x[1]), x1]] : [[x, x1]];
      if (luck() > 0.17) for (const [p0, p1] of parts) if (p1 - p0 > 0.3) board(body, stationsX(p0 + 0.01, p1 - 0.01).filter((q) => edge(q) > Math.abs(a) - 0.02).map((q) => ({ p: dk(q, a), n: dn, w: 0.114 })), s, 0.05);
      x = x1;
    }
  }
  for (const [x, w] of [[HATCH.x[0], 0], [HATCH.x[1], 0]]) body.add(box(0.14, 0.3, 2.1, stuff('beam', '#6b4c31')), new THREE.Matrix4().makeBasis(v3(1, 0, 0), dn, v3(1, 0, 0).cross(dn)).setPosition(dk(x, w).addScaledVector(dn, 0.08)));
  for (const a of HATCH.a) body.add(box(1.84, 0.3, 0.14, stuff('beam', '#6b4c31')), new THREE.Matrix4().makeBasis(v3(1, 0, 0), dn, v3(1, 0, 0).cross(dn)).setPosition(dk(-2.55, a).addScaledVector(dn, 0.08)));
  // the after deck and the wall under it, which shuts the hold
  for (let r = 0; r < 28; r++) { const a = -3.3 + r * 0.24, s = stuff(`plank${r % 6}`, pick(['#c6ab82', '#b89a70', '#cdb48e']), 0.95), w = edge(QUARTER_X + 0.1, 5.5);
    if (Math.abs(a) < edge(6.5, deckB(6)) + 0.1 && luck() > 0.12) board(body, stationsX(QUARTER_X, STERN_X - 0.05).filter((q) => edge(q, 6.5) > Math.abs(a) - 0.03).map((q) => ({ p: V(lie(q, a, 6.5)), n: dn, w: 0.114 })), s, 0.05);
    if (Math.abs(a) < w) board(body, [0.4, 2.4, 4.4, 6.5].map((b) => ({ p: V(lie(QUARTER_X, a, b)), n: v3(-1, 0, 0), w: skin(QUARTER_X, b).a > Math.abs(a) ? 0.116 : 0.01 })), stuff(`plank${r % 6}`, pick(GREY), 0.9), 0.06); }
  // ---- the mast, broken off, its upper half still hanging in its own rigging; the bowsprit's stump
  const mast = (a, b, r0, r1, s = stuff('beam', '#a9875c')) => body.add(tube([a, a.clone().lerp(b, 0.5), b], (k) => mix(r0, r1, k), s, { sides: 12, caps: true }));
  const foot = dk(2.75, 0, 0.6), top = dk(2.5, 0.05, 11.6); mast(foot, top, 0.3, 0.24);
  for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2, q = top.clone().addScaledVector(da, Math.cos(a) * 0.14).add(v3(Math.sin(a) * 0.14, 0, 0)); body.add(lathe([[0.075, 0], [0.05, 0.3], [0, 0.45 + luck() * 0.5]], stuff('plank2', '#e2bb80'), { sides: 4 }), along(q.addScaledVector(dn, -0.08), q.clone().addScaledVector(dn, 1).addScaledVector(da, (luck() - 0.5) * 0.4))); }
  for (const b of [6.3, 9.3]) body.add(lathe([[0.3, -0.09], [0.32, -0.06], [0.32, 0.06], [0.3, 0.09]], stuff('iron', '#6a5a4c'), { sides: 14 }), along(dk(2.65, 0.02, b), dk(2.63, 0.022, b + 1)));
  const fallen = [dk(2.2, 0.5, 10.6), V([-1, 4, 9.6]), V([-3.4, 0.55, 11.6])]; mast(fallen[0], fallen[2], 0.2, 0.13);
  const yard = [V([-4.6, 1.2, 9.0]), V([1.0, 3.4, 11.6])]; mast(yard[0], yard[1], 0.08, 0.1);
  // the foremast still stands as she lies, with a rag of its topsail: what a ship sees of her over the trees
  const fore = dk(-5.3, 0.02, 13.4); mast(dk(-5.1, 0, 4.4), fore, 0.24, 0.11);
  const cross = [dk(-7.4, -1.2, 10.9), dk(-3.1, 1.5, 11.7)]; mast(cross[0], cross[1], 0.09, 0.07);
  mast(dk(-8.2, 0, 5.4), V(lie(-13.4, 0.12, 7.9)), 0.23, 0.13);
  // what is left of a sail, on the broken mast's yard: ragged, both sides of it
  const canvas = (a, b, drop, seed, colour) => { const s = stuff('paint', colour), nu = 16, nv = 9, rr = random(seed), tear = Array.from({ length: nu + 1 }, () => 0.45 + rr() * 0.55), at = (i, j) => { const u = i / nu, v = j / nv * tear[i]; return a.clone().lerp(b, u).add(v3(0.22 * Math.sin(u * 9 + v * 2) * v, -drop * v * (1 - 0.12 * Math.sin(u * 12)), 0.3 * Math.sin(u * 7 + 1) * v)); };
    for (const f of [1, -1]) { const id = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const p = at(i, j), n = at(Math.min(nu, i + 1), j).sub(at(Math.max(0, i - 1), j)).cross(at(i, Math.min(nv, j + 1)).sub(at(i, Math.max(0, j - 1)))).normalize().multiplyScalar(-f); id.push(body.vert(p.addScaledVector(n, 0.006), n, s, i * 0.3, (j / nv * 3) % 1, 0.82 + 0.18 * Math.sin(i * 1.7))); } for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const q = j * (nu + 1) + i; body.quad(id[q], id[q + 1], id[q + nu + 2], id[q + nu + 1]); } } };
  canvas(yard[0], yard[1], 1.5, 9, '#e9dcbd'); canvas(cross[0], cross[1], 3.2, 21, '#efe2c4');
  // ropes: from the stump to her rail, and one swinging
  const rope = stuff('rope', '#b39a6d');
  for (const [x, side] of [[0.4, 1], [2.2, 1], [3.9, 1], [1.0, -1], [3.4, -1]]) body.add(tube(slack(dk(2.55, 0.05 * side, 10.7), V(hullAt(x, railB(x), side)), 0.25 + luck() * 0.3, 9), 0.026, rope, { sides: 5 }));
  body.add(tube(slack(dk(-5.3, 0, 12.9), V(lie(-13.0, 0.12, 7.8)), 0.5, 12), 0.026, rope, { sides: 5 }));
  body.add(tube(slack(dk(2.5, 0, 11.3), dk(-5.2, 0, 10.8), 0.9, 12), 0.026, rope, { sides: 5 }));
  for (const [x, side] of [[-6.4, 1], [-4.4, 1], [-5.8, -1]]) body.add(tube(slack(dk(-5.3, 0, 11.4), V(hullAt(x, railB(x), side)), 0.3, 9), 0.024, rope, { sides: 5 }));
  // ---- the hold: a post or two, what the sea left
  for (const x of [-5.2]) body.add(tube([v3(x, -0.6, -0.4), dk(x, 1.15).addScaledVector(dn, -0.2)], 0.11, stuff('beam', '#7d6245'), { sides: 8 }));
  barrel(body, move(-5.6, 0.3, 0.9, -1.5, 0.4, 0), 0.34, 0.86); barrel(body, move(-6.3, -0.15, -0.6, 0.12, 1, 0.1), 0.34, 0.86);
  coil(body, move(2.2, 0.02, -0.7), 0.34, 4);
  // ---- beside her, only while she is whole: powder
  for (const [x, z, r, h, rx, ry, rz, y] of [[-1.45, -4.15, 0.36, 0.86, 0.04, 0.5, 0, -0.3], [-0.62, -4.4, 0.36, 0.86, 0, 2, 0.05, -0.32], [0.24, -4.2, 0.36, 0.86, -0.04, 4, 0, -0.3], [-1.0, -4.28, 0.34, 0.8, 0, 1, 0, 0.55], [1.5, -3.9, 0.34, 0.82, -1.5, 0.35, 0, 0.02]]) {
    const at = move(x, y, z, rx, ry, rz); barrel(plug, at, r, h);
    plug.add(lathe([[r * 1.0, h * 0.385], [r * 1.035, h * 0.4], [r * 1.045, h * 0.5], [r * 1.035, h * 0.6], [r * 1.0, h * 0.615]], stuff('paint', '#c8331f'), { sides: 14 }), at);
  }
  plug.add(tube([v3(-1.0, 1.33, -4.3), v3(-0.9, 1.5, -4.36), v3(-0.72, 1.46, -4.5), v3(-0.5, 0.9, -4.86), v3(0.2, 0.05, -5.0), v3(1.1, -0.2, -5.3), v3(2.2, -0.26, -5.1)], 0.022, rope, { sides: 5 }));
  // ---- and after: boards thrown about, and soot on what is left
  for (let i = 0; i < 15; i++) { const a = luck() * 6.3, far = i < 5 ? 0.3 + luck() * 0.9 : 1.2 + luck() * 2.6, x = Math.cos(a) * far * 1.2, z = i < 5 ? -1.4 + luck() * 1.2 : -3.5 - Math.abs(Math.sin(a)) * far, L = 0.5 + luck() * 1.1; const pts = Array.from({ length: 4 }, (_, k) => ({ p: v3((k / 3 - 0.5) * L, 0, 0), n: v3(0, 1, 0), w: [0.01, 0.1, 0.105, k === 3 ? 0.015 : 0.1][k] })), m = new Mesh(); board(m, pts, stuff(`plank${i % 6}`, pick(['#e0a45c', '#b98a55', '#7a5f44', '#4a3c30'])), 0.05, true); torn.add(m, move(x, z > -2 ? 0.02 : -0.16 + (z + 3.5) * 0.09, z, (luck() - 0.5) * 0.25, luck() * 6, (luck() - 0.5) * 0.3)); }
  return { wreck: body, 'wreck-patch': plug, 'wreck-torn': torn };
}
