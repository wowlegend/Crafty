// tavern.mjs: the harbour tavern at the cove: stone below, timber and plaster above, a tall crooked roof, everything on it that a
// harbour sheds. Front along -z, 12 m of level sand under it. Three parts: what wears the ship's sheet, the stone, the lit glass.
import * as THREE from 'three';
import { Mesh, box, curve, lathe, mix, move, plank, plate, random, slack, smooth, stuff, tube, v3 } from '../ship/kit.mjs';
import { archFrame, barrel, circle, coil, crate, lantern, pane, ring } from '../ship/ship.mjs';

const luck = random(1213), pick = (l) => l[Math.floor(luck() * l.length)];
const W = 4.2, F = -3.5, B = 3.5, H1 = 2.66, OUT = 0.42, H2 = 4.95, RIDGE = 9.25, EAVE = 0.62;   // half its width, front, back; storeys; the roof
const lin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const rock = (hex, k = 1) => ({ row: 'paint', v0: 0, vh: 1, m: 1, tint: lin(hex).map((x) => x * k) });
const STONES = ['#cfc0a0', '#bfae8d', '#d8cbb0', '#b3a58c', '#c7b48e', '#a9a08f'], SHINGLE = ['#b1562f', '#c0673a', '#99482a', '#cc7a48', '#a8502d', '#8d4a35'];
const OAK = '#6a4327', TEAL = ['#2f8f92', '#38999a', '#28827f'];

/** The whole house leans to starboard as it goes up, twists a little, and its ridge has sagged. */
const lean = (p) => {
  const y = p.y, up = Math.max(0, y - 1.5), a = 0.012 * up, c = Math.cos(a), s = Math.sin(a), x = p.x, z = p.z;
  p.x = x * c + z * s + 0.02 * up + 0.006 * up * up; p.z = z * c - x * s - 0.012 * up;
  p.y = y - 0.42 * smooth(5, 9, y) * Math.max(0, 1 - ((z + 0.3) / 4.4) ** 2) - 0.02 * x * smooth(2, 5, y);
};
const wallTo = { front: move(0, 0, F, 0, Math.PI, 0), back: move(0, 0, B, 0, 0, 0), left: move(-W, 0, 0, 0, -Math.PI / 2, 0), right: move(W, 0, 0, 0, Math.PI / 2, 0) };

/** A shingle: its top and its three open edges, nothing where the roof is. */
function shingle(w, l, t, s) {
  const m = new Mesh(), x = w / 2, y = l / 2, u = luck() * 2.4, k = luck() * 0.4, P = (a, b, c) => v3(a, b, c), face = (n, ...c) => m.quad(...c.map(([p, q]) => m.vert(p, n, s, u + p.y, q)));
  face(v3(0, 0, 1), [P(-x, -y, t), k], [P(x, -y, t), k + 0.55], [P(x, y, t * 0.4), k + 0.55], [P(-x, y, t * 0.4), k]);
  face(v3(0, -1, 0.15), [P(-x, -y, -0.01), k], [P(x, -y, -0.01), k + 0.55], [P(x, -y, t), k + 0.55], [P(-x, -y, t), k]);
  for (const q of [-1, 1]) face(v3(q, 0, 0), [P(q * x, -y, -0.07), 0.1], [P(q * x, y, -0.05), 0.2], [P(q * x, y, t * 0.4), 0.3], [P(q * x, -y, t), 0.2]);
  return m;
}

export function tavern() {
  const wood = new Mesh(), stone = new Mesh(), glow = new Mesh(), w = new Mesh(), st = new Mesh(), g = new Mesh();
  // ---- the ground floor: courses of stone round its openings, each block a little its own
  const doors = { front: [[1.15, 0, 0.72, 2.25, true], [-1.95, 0.95, 0.8, 1.25], [3.25, 1.05, 0.42, 1.05]], back: [[0.6, 1.0, 0.6, 1.1]], left: [[-0.2, 1.0, 0.65, 1.15]], right: [] };
  for (const [side, M] of Object.entries(wallTo)) {
    const half = side === 'front' || side === 'back' ? W : -F, o = new Mesh(), holes = doors[side], rows = 6, h = H1 / rows;
    const clear = (x0, x1, y0, y1) => holes.every(([c, sill, hw, top]) => x1 < c - hw - 0.12 || x0 > c + hw + 0.12 || y0 > sill + top + 0.1 || y1 < sill - 0.06);
    for (let r = 0; r < rows; r++) {
      let x = -half - 0.12 - (r % 2) * 0.25;
      while (x < half + 0.1) {
        let L = 0.55 + luck() * 0.75, x1 = Math.min(half + 0.14, x + L);
        for (const [c, sill, hw, top] of holes) if ((r + 0.8) * h > sill && (r + 0.2) * h < sill + top) { const e0 = c - hw - 0.13, e1 = c + hw + 0.13; if (x < e0 && x1 > e0 - 0.2) x1 = e0; if (x >= e0 - 0.02 && x < e1) { x = e1; x1 = e1 + 0.3 + luck() * 0.4; } }
        if (x1 - x > 0.12 && clear(x + 0.02, x1 - 0.02, r * h + 0.03, (r + 1) * h - 0.03)) o.add(box(x1 - x - 0.03, h - 0.028, 0.34, rock(pick(STONES), 0.9 + luck() * 0.2), { bevel: 0.045, grain: 0 }), move((x + x1) / 2, (r + 0.5) * h, -0.1 + luck() * 0.05, (luck() - 0.5) * 0.03, (luck() - 0.5) * 0.03, (luck() - 0.5) * 0.02));
        x = x1;
      }
    }
    const line = [[-half, 0], [half, 0], [half, H1], [-half, H1]];
    o.add(plate(line, 0.1, rock('#8d7d64'), { bevel: 0.01, holes: holes.map(([c, sill, hw, top]) => [[c - hw, Math.max(0.01, sill)], [c + hw, Math.max(0.01, sill)], [c + hw, sill + top], [c - hw, sill + top]]) }), move(0, 0, -0.1));
    for (const [c, sill, hw, top, isDoor] of holes) if (!isDoor) o.add(box(hw * 2 + 0.5, 0.15, 0.5, rock('#d9ccb2'), { bevel: 0.03, grain: 0 }), move(c, sill - 0.06, 0.0));
    st.add(o, M, null);
  }
  // ---- windows: a frame, glazing bars, lit glass, shutters thrown back
  const window = (M, c, y, hw, h, { shutters = true, frame = '#e8d3a4', panel = '#2f8f92', on = [w, g] } = {}) => {
    const o = new Mesh(), q = new Mesh(), fr = stuff('beam', frame), t = 0.09;
    for (const s of [-1, 1]) o.add(box(t, h + t, 0.16, fr), move(s * (hw + t * 0.3), h / 2, 0.02)); for (const yy of [0, h]) o.add(box(hw * 2 + t * 2.4, t, 0.18, fr), move(0, yy, 0.02));
    o.add(box(0.045, h, 0.07, fr, { bevel: 0.01 }), move(0, h / 2, 0)); o.add(box(hw * 2, 0.045, 0.07, fr, { bevel: 0.01 }), move(0, h * 0.56, 0));
    for (const s of [-1, 1]) q.add(pane([[-hw / 2, 0], [hw / 2, 0], [hw / 2, h], [-hw / 2, h]]), move(s * hw / 2, 0, -0.02));
    if (shutters) for (const s of [-1, 1]) { const S = new Mesh(), n = 3, sw = hw * 0.92, bw = sw / n; for (let i = 0; i < n; i++) S.add(box(bw - 0.008, h + 0.06, 0.04, plank(panel, 0.1), { bevel: 0.008 }), move((i + 0.5) * bw, h / 2, 0)); for (const k of [0.2, 0.8]) S.add(box(sw * 0.94, 0.08, 0.035, plank(panel, 0.1, 0.85), { bevel: 0.008 }), move(sw / 2, h * k, 0.035)); S.add(box(Math.hypot(sw, h * 0.6) * 0.86, 0.06, 0.03, plank(panel, 0.1, 0.85), { bevel: 0.006 }), move(sw / 2, h * 0.5, 0.035, 0, 0, Math.atan2(h * 0.6, sw))); o.add(S, new THREE.Matrix4().multiplyMatrices(move(s * (hw + 0.1), 0, 0.05, 0, s > 0 ? -0.16 - luck() * 0.25 : Math.PI + 0.16 + luck() * 0.25, (luck() - 0.5) * 0.05), move(0, 0, s > 0 ? 0 : -0.03))); }
    const at = new THREE.Matrix4().multiplyMatrices(M, move(c, y, 0)); on[0].add(o, at); on[1].add(q, at);
  };
  window(wallTo.front, -1.95, 0.98, 0.78, 1.2); window(wallTo.front, 3.25, 1.08, 0.4, 1.0, { shutters: false });
  window(wallTo.back, 0.6, 1.02, 0.58, 1.05); window(wallTo.left, -0.2, 1.02, 0.63, 1.1);
  { // the door: round-topped, crimson, iron-strapped, in a frame of ship's timber
    const o = new Mesh(), q = new Mesh(), n = 6, hw = 0.68, h = 1.62;
    for (let i = 0; i < n; i++) { const x0 = mix(-hw, hw, i / n), x1 = mix(-hw, hw, (i + 1) / n), top = (x) => h + Math.sqrt(Math.max(0, 1 - (x / hw) ** 2)) * hw * 0.8; o.add(plate([[x0 + 0.005, 0.02], [x1 - 0.005, 0.02], [x1 - 0.005, top(x1 * 0.98)], [x0 + 0.005, top(x0 * 0.98)]], 0.07, plank('#b3262a', 0.12), { bevel: 0.01, grain: 'y' }), move(0, 0, -0.06)); }
    for (const y of [0.42, 1.5]) { o.add(box(1.12, 0.085, 0.03, stuff('iron', 'iron'), { bevel: 0.01 }), move(-0.06, y, 0.02)); for (let i = 0; i < 5; i++) o.add(lathe([[0.022, 0], [0.016, 0.014], [0, 0.02]], stuff('iron', 'ironLight'), { sides: 7 }), move(-0.5 + i * 0.22, y, 0.034, Math.PI / 2, 0, 0)); }
    o.add(tube(ring(12, (a) => v3(0.46 + Math.sin(a) * 0.07, 0.96 + Math.cos(a) * 0.07, 0.05)), 0.013, stuff('gold', 'brass'), { sides: 6, closed: true }));
    o.add(plate(archFrame(hw, h, 0.17, 12), 0.24, stuff('beam', OAK), { bevel: 0.03 }), move(0, 0, -0.1));
    o.add(plate(circle(0.15, 16), 0.03, stuff('gold', 'brass'), { bevel: 0.012, holes: [circle(0.105, 16)] }), move(0, 1.66, 0.01)); q.add(pane(circle(0.11, 14)), move(0, 1.66, 0.022));
    const at = new THREE.Matrix4().multiplyMatrices(wallTo.front, move(1.15, 0.14, 0)); w.add(o, at); g.add(q, at);
    st.add(box(1.9, 0.16, 0.8, rock('#cbbda0'), { bevel: 0.05, grain: 0 }), move(-1.15, 0.06, F - 0.32));
  }
  // ---- the storey over it: dark oak, cream between, out over the street in front
  const front2 = F - OUT, wall2 = { front: [move(0, 0, front2, 0, Math.PI, 0), W + 0.12, [[-2.35, 0.75, 0.52, 1.05], [0.1, 0.75, 0.52, 1.05], [2.5, 0.75, 0.52, 1.05]]], back: [move(0, 0, B + 0.06, 0, 0, 0), W + 0.12, [[-1.4, 0.75, 0.5, 1.0]]], left: [move(-W - 0.12, 0, (B + front2) / 2, 0, -Math.PI / 2, 0), (B - front2) / 2 + 0.05, [[-1.6, 0.75, 0.48, 1.0], [1.5, 0.75, 0.48, 1.0]]], right: [move(W + 0.12, 0, (B + front2) / 2, 0, Math.PI / 2, 0), (B - front2) / 2 + 0.05, [[0.3, 0.75, 0.5, 1.0]]] };
  const tall = H2 - H1;
  for (const [M, half, holes] of Object.values(wall2)) {
    const o = new Mesh(), beam = (l, x, y, a = 0, t = 0.2) => o.add(box(l, t, 0.16, stuff('beam', OAK, 0.92 + luck() * 0.2), { bevel: 0.025, cuts: 2 }), move(x, y, 0.03, 0, 0, a));
    const plaster = plate([[-half, 0], [half, 0], [half, tall], [-half, tall]], 0.06, stuff('paint', '#f4e6c6'), { bevel: 0.005, holes: holes.map(([c, s, hw, h]) => [[c - hw, s], [c + hw, s], [c + hw, s + h], [c - hw, s + h]]) }); plaster.wide = true; o.add(plaster, move(0, 0, -0.05));
    beam(half * 2 + 0.16, 0, 0.08, 0, 0.26); beam(half * 2 + 0.16, 0, tall - 0.08, 0, 0.22); beam(half * 2, 0, 0.66, 0, 0.13);
    const posts = [-half + 0.06, half - 0.06, ...holes.flatMap(([c, , hw]) => [c - hw - 0.16, c + hw + 0.16])].sort((a, b) => a - b);
    for (const x of posts) beam(tall, x, tall / 2, Math.PI / 2 + (luck() - 0.5) * 0.02, 0.17);
    for (let i = 0; i + 1 < posts.length; i++) { const gap = posts[i + 1] - posts[i], c = (posts[i] + posts[i + 1]) / 2; if (holes.some(([hx]) => Math.abs(hx - c) < 0.3)) continue; if (gap > 0.55) { const s = i % 2 ? 1 : -1; beam(Math.hypot(gap, tall - 0.95) * 0.95, c, 0.72 + (tall - 0.95) / 2, s * Math.atan2(tall - 0.95, gap), 0.13); } }
    w.add(o, new THREE.Matrix4().multiplyMatrices(M, move(0, H1, 0)));
    holes.forEach(([c, s, hw, h], i) => window(new THREE.Matrix4().multiplyMatrices(M, move(0, H1, 0.04)), c, s, hw, h, { shutters: half < 5 && hw > 0.5, panel: i === 1 ? '#c98a2c' : '#2f8f92', on: [w, g] }));
  }
  for (let i = 0; i < 9; i++) w.add(box(0.17, 0.2, 0.75, stuff('beam', OAK), { bevel: 0.03 }), move(mix(-W + 0.1, W - 0.1, i / 8), H1 - 0.02, F - 0.2));   // the joists it stands out on
  // a round-bellied row of brackets under them
  for (const x of [-W + 0.15, -0.15, W - 0.15]) w.add(tube([v3(x, 1.75, F - 0.12), v3(x, 2.2, F - 0.18), v3(x, 2.52, F - 0.5)], 0.085, stuff('beam', OAK), { sides: 6, caps: true }));
  // ---- the gables: boards the colour of the sea, a porthole
  const hw = W + 0.12, slope = Math.atan2(RIDGE - H2, hw);
  for (const [z, ry] of [[front2, Math.PI], [B + 0.06, 0]]) {
    const o = new Mesh(), n = 26, q = new Mesh();
    for (let i = 0; i < n; i++) { const x0 = mix(-hw, hw, i / n), x1 = mix(-hw, hw, (i + 1) / n), top = (x) => (RIDGE - H2) * (1 - Math.abs(x) / hw), y0 = -0.02 - (i % 2) * 0.09; const l = [[x0 + 0.006, y0], [x1 - 0.006, y0], [x1 - 0.006, Math.max(0.02, top(x1))], [x0 + 0.006, Math.max(0.02, top(x0))]]; const b = plate(l, 0.07 + (i % 2) * 0.02, plank(pick(TEAL), 0.14), { bevel: 0.01, grain: 'y' }); b.wide = true; o.add(b, move(0, 0, -0.02)); }
    o.add(plate(circle(0.56, 26), 0.2, stuff('gold', 'brass'), { bevel: 0.045, holes: [circle(0.4, 26)] }), move(0, 1.75, 0.02)); q.add(pane(circle(0.42, 20)), move(0, 1.75, 0.12));
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + 0.2; o.add(lathe([[0.035, 0], [0.026, 0.02], [0, 0.03]], stuff('gold', 'gold'), { sides: 7 }), move(Math.cos(a) * 0.48, 1.75 + Math.sin(a) * 0.48, 0.215, Math.PI / 2, 0, 0)); }
    o.add(box(0.05, 0.84, 0.05, stuff('gold', 'brass'), { bevel: 0.01 }), move(0, 1.75, 0.15)); o.add(box(0.84, 0.05, 0.05, stuff('gold', 'brass'), { bevel: 0.01 }), move(0, 1.75, 0.15));
    const M = move(0, H2, z, 0, ry, 0); w.add(o, M); g.add(q, M);
  }
  // ---- the roof: rows of shingles, no two quite level, two lost and mended with a plank
  const L = Math.hypot(hw, RIDGE - H2), len = L + EAVE / Math.cos(slope), z0 = front2 - 0.55, z1 = B + 0.5, lay = 0.4;
  for (const s of [-1, 1]) {
    const o = new Mesh(), on = (d, z, out = 0) => v3(s * (Math.cos(slope) * d + Math.sin(slope) * out), RIDGE + 0.1 - Math.sin(slope) * d + Math.cos(slope) * out, z);
    const T = new THREE.Matrix4().makeBasis(v3(0, 0, -s), v3(-s * Math.cos(slope), Math.sin(slope), 0), v3(s * Math.sin(slope), Math.cos(slope), 0));
    o.add(box(z1 - z0 - 0.1, len, 0.09, stuff('beam', '#4b3020', 0.9), { bevel: 0.01, cuts: 6 }), T.clone().setPosition(on(len / 2, (z0 + z1) / 2, -0.06)));
    const rows = Math.floor(len / lay);
    for (let r = 0; r <= rows; r++) { let z = z0 - luck() * 0.2; const d = len - r * lay;
      while (z < z1) { const ww = 0.34 + luck() * 0.2, c = z + ww / 2; if (c > z0 - 0.02 && c < z1 + 0.02 && luck() > 0.012) { const moss = luck() < 0.05 + 0.1 * smooth(3, 5.5, d), sh = shingle(ww - 0.012, 0.54, 0.04, plank(moss ? pick(['#7d8a45', '#8b8d4e']) : pick(SHINGLE), 0.16)); o.add(sh, T.clone().setPosition(on(d - 0.25 - luck() * 0.045, c, 0.035)).multiply(move(0, 0, 0, -0.075 - luck() * 0.03, 0, (luck() - 0.5) * 0.07))); } z += ww; } }
    // the edge boards in front and behind, cut in a wave
    for (const z of [z0 + 0.06, z1 - 0.06]) { const b = [], k = 16; for (let i = 0; i <= k; i++) b.push([i / k * len, 0.06]); for (let i = k; i >= 0; i--) b.push([i / k * len, -0.2 - 0.05 * Math.sin(i / k * Math.PI * 7)]); const BM = new THREE.Matrix4().makeBasis(v3(s * Math.cos(slope), -Math.sin(slope), 0), v3(s * Math.sin(slope), Math.cos(slope), 0), v3(0, 0, s * 1)).setPosition(0, RIDGE + 0.1, z - s * 0.035); o.add(plate(b, 0.07, stuff('beam', '#e6cf9d'), { bevel: 0.012, back: true }), BM); }
    w.add(o);
  }
  for (let i = 0; i < 13; i++) w.add(tube([v3(0, RIDGE + 0.14, mix(z0, z1, i / 13) - 0.05), v3(0, RIDGE + 0.18, mix(z0, z1, (i + 1) / 13) + 0.05)], 0.12, plank(pick(SHINGLE), 0.1), { sides: 8, caps: true, wraps: 1 }));
  { // a gilt fish to say where the wind is
    const o = new Mesh(), gold = stuff('gold', 'gold'), fish = curve([[-0.62, 0.02], [-0.42, 0.2], [-0.05, 0.27], [0.3, 0.12], [0.44, 0.02], [0.72, 0.24, 1], [0.64, 0.0], [0.74, -0.22, 1], [0.44, -0.04], [0.2, -0.16], [-0.1, -0.21], [-0.44, -0.12]], { k: 4 });
    o.add(tube([v3(0, 0, 0), v3(0, 1.25, 0)], 0.03, stuff('iron', 'iron'), { sides: 6 })); for (const f of [0, Math.PI]) o.add(plate(fish.map(([x, y]) => [f ? -x : x, y]), 0.045, gold, { bevel: 0.025 }), move(0, 1.42, 0, 0, f, 0)); o.add(lathe([[0, 0.09], [0.06, 0.06], [0.08, 0], [0.06, -0.06], [0, -0.09]], gold, { sides: 10, hard: 90 }), move(0, 1.0, 0));
    for (const s of [-1, 1]) { o.add(box(0.7, 0.028, 0.028, stuff('iron', 'iron'), { bevel: 0.006 }), move(0, 0.75, 0, 0, s > 0 ? Math.PI / 2 : 0, 0)); o.add(lathe([[0.03, 0], [0.024, 0.02], [0, 0.026]], stuff('paint', 'soot'), { sides: 7 }), move(-0.4, 1.49, s * 0.044, s * Math.PI / 2, 0, 0)); }
    w.add(o, move(0, RIDGE + 0.15, front2 - 0.1, 0, 0.5, 0)); }
  { // the chimney, which leans the other way
    const o = new Mesh(); for (let r = 0; r < 13; r++) for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2, y = r * 0.31, c = 0.52 + (r > 10 ? 0.09 : 0) + luck() * 0.03, off = (r % 2 ? 0.16 : -0.16); o.add(box(0.84, 0.28, 0.4, rock(pick(STONES), 0.88 + luck() * 0.2), { bevel: 0.05, grain: 0 }), new THREE.Matrix4().multiplyMatrices(move(0, y, 0, 0, a + (luck() - 0.5) * 0.05, 0), move(off, 0, c - 0.2))); }
    o.add(lathe([[0.4, 3.9], [0.36, 3.95], [0.26, 4.02], [0.24, 4.5], [0.3, 4.55], [0.3, 4.62], [0.2, 4.62], [0.19, 4.0]], rock('#b8583a'), { sides: 14 })); st.add(o, move(-2.55, 6.0, 1.3, 0.02, 0.1, 0.045)); }
  // ---- the lean-to on its side, with the barrels under it
  { const o = new Mesh(), x0 = W + 0.1, x1 = W + 1.95, yA = 2.75, yB = 1.95, a = Math.atan2(yA - yB, x1 - x0);
    for (const z of [-2.4, 0.2, 2.8]) { o.add(tube([v3(x1 - 0.12, 0, z), v3(x1 - 0.14, yB + 0.05, z)], 0.085, stuff('beam', OAK), { sides: 7 })); o.add(box(2.0, 0.12, 0.12, stuff('beam', OAK)), move((x0 + x1) / 2, (yA + yB) / 2 - 0.02, z, 0, 0, -a)); }
    o.add(box(0.13, 0.13, 5.6, stuff('beam', OAK)), move(x1 - 0.14, yB + 0.06, 0.2));
    for (let i = 0; i < 24; i++) o.add(box(2.3, 0.035, 0.225, plank(pick(['#9c7a4e', '#b08a5a', '#8a6a44', '#3a8a8c']), 0.14), { bevel: 0.006, cuts: 2 }), move((x0 + x1) / 2 + 0.06, (yA + yB) / 2 + 0.07 + luck() * 0.03, -2.6 + i * 0.24, 0, 0, -a + (luck() - 0.5) * 0.02));
    w.add(o); }
  // ---- put the house together, leaning; what stands on the sand stands straight
  wood.add(w, null, lean); stone.add(st, null, lean); glow.add(g, null, lean);
  const at = (x, y, z) => { const p = v3(x, y, z); lean(p); return p; };
  { // an old sail for an awning, held out on two oars
    const a0 = at(-3.05, 2.62, F - 0.1), a1 = at(0.3, 2.62, F - 0.1), b0 = v3(-3.25, 2.12, F - 2.25), b1 = v3(0.45, 2.05, F - 2.35), nu = 16, nv = 8, P = (i, j) => { const u = i / nu, v = j / nv; return a0.clone().lerp(a1, u).lerp(b0.clone().lerp(b1, u), v).add(v3(0, -0.3 * Math.sin(Math.PI * v) * (0.75 + 0.25 * Math.cos(u * Math.PI * 4)) - 0.05 * Math.abs(Math.sin(u * Math.PI * 2)), 0)); };
    const cream = stuff('paint', '#f6ead0'), red = stuff('paint', '#c23a32');
    for (const f of [1, -1]) for (let i = 0; i < nu; i++) { const s = Math.floor(i / 2) % 2 ? red : cream, id = [0, 1].map((e) => Array.from({ length: nv + 1 }, (_, j) => { const n = P(Math.min(nu, i + e + 1), j).sub(P(Math.max(0, i + e - 1), j)).cross(P(i + e, Math.min(nv, j + 1)).sub(P(i + e, Math.max(0, j - 1)))).normalize(); if (n.y * f < 0) n.negate(); return wood.vert(P(i + e, j).addScaledVector(n, 0.008), n, s, i * 0.2, (j / nv * 3) % 1); })); for (let j = 0; j < nv; j++) wood.quad(id[0][j], id[1][j], id[1][j + 1], id[0][j + 1]); }
    for (let i = 0; i < 8; i++) { const s = i % 2 ? red : cream, p = P(i * 2, nv), q = P(i * 2 + 2, nv), m = p.clone().lerp(q, 0.5).add(v3(0, -0.26, 0)); for (const f of [1, -1]) { const n = v3(0, 0.1, -f).normalize(); wood.tri(wood.vert(p.clone().addScaledVector(n, 0.006), n, s, 0, 0.1), wood.vert(q.clone().addScaledVector(n, 0.006), n, s, 0.3, 0.1), wood.vert(m.clone().addScaledVector(n, 0.006), n, s, 0.15, 0.9)); } }
    for (const p of [b0, b1]) { const foot = v3(p.x * 1.02, 0, p.z - 0.12), top = p.clone().add(v3(0, 0.12, 0)); wood.add(tube([foot.clone().lerp(top, 0.28), foot.clone().lerp(top, 0.6), top], 0.035, plank('#d9b277'), { sides: 7, caps: true })); const M = move(foot.x, 0, foot.z), d = top.clone().sub(foot).normalize(); M.multiply(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), d))); for (const f of [0, Math.PI]) wood.add(plate(curve([[0, -0.05], [0.085, 0.02], [0.1, 0.3], [0.05, 0.62], [0, 0.75], [-0.05, 0.62], [-0.1, 0.3], [-0.085, 0.02]], { k: 2 }), 0.02, stuff('paint', '#c23a32'), { bevel: 0.008, grain: 'y' }), M.clone().multiply(move(0, 0, 0, 0, f, 0))); wood.add(tube(slack(top, v3(p.x * 1.18, 0, p.z - 0.9), 0.05, 4), 0.012, stuff('rope', 'rope'), { sides: 4 })); }
  }
  { // the sign: a mug of something with a fish's tail standing out of the foam
    const A = at(-W - 0.05, 4.15, front2 - 0.05), S = new Mesh(), iron = stuff('iron', 'iron'), gold = stuff('gold', 'gold');
    const arm = [v3(0, 0, 0), v3(0, 0.02, 0.9), v3(0, 0, 1.75)]; S.add(tube(arm, 0.04, iron, { sides: 7, caps: true })); S.add(tube([v3(0, -0.75, 0.02), v3(0, -0.55, 0.42), v3(0, -0.12, 0.72), v3(0, -0.02, 1.05)], 0.028, iron, { sides: 6 })); S.add(tube(Array.from({ length: 22 }, (_, i) => { const t = i / 21, a = t * 8.2, r = 0.17 * (1 - t * 0.78); return v3(0, 0.17 + Math.cos(a) * -r, 1.75 + Math.sin(a) * r); }), 0.024, iron, { sides: 6, caps: true }));
    const D = new Mesh(), R = 0.68;
    for (const f of [0, Math.PI]) { const o = new Mesh(); o.add(plate(circle(R, 34), 0.05, stuff('paint', '#17807f'), { bevel: 0.01 })); o.add(plate(circle(R + 0.05, 34), 0.085, gold, { bevel: 0.03, holes: [circle(R - 0.045, 34)] }));
      o.add(plate([[-0.26, -0.44], [0.2, -0.44], [0.24, 0.08], [-0.3, 0.08]], 0.115, stuff('plank3', '#e3a04c'), { bevel: 0.03, grain: 'y' })); for (const y of [-0.36, -0.06]) o.add(box(0.56, 0.06, 0.05, gold, { bevel: 0.015 }), move(-0.03, y, 0.11));
      o.add(tube([v3(0.2, -0.04, 0.08), v3(0.4, -0.05, 0.08), v3(0.43, -0.2, 0.08), v3(0.36, -0.33, 0.08), v3(0.18, -0.34, 0.08)], 0.036, gold, { sides: 7 }));
      const tail = curve([[-0.02, 0.0], [-0.09, 0.24], [-0.3, 0.44, 1], [-0.12, 0.43], [-0.01, 0.36], [0.12, 0.46], [0.3, 0.5, 1], [0.1, 0.26], [0.1, 0.0]], { k: 3 }); o.add(plate(tail, 0.095, stuff('paint', '#ff8a5c'), { bevel: 0.02 }));
      for (const [x, y, r] of [[-0.26, 0.1, 0.1], [-0.1, 0.13, 0.12], [0.08, 0.12, 0.11], [0.22, 0.09, 0.085], [-0.31, -0.02, 0.06]]) o.add(lathe([[0, 0.075], [r * 0.7, 0.05], [r, 0]], stuff('paint', '#fff6e4', 1.1), { sides: 12, hard: 90 }), move(x, y, 0.11, Math.PI / 2, 0, 0));
      D.add(o, move(0, 0, 0, 0, f, 0)); }
    for (const x of [-0.42, 0.42]) S.add(tube([v3(0, 0, 1.0 + x), v3(0, -0.24, 1.0 + x * 0.98)], 0.018, iron, { sides: 5 }));
    S.add(D, move(0, -0.86, 1.0, 0, Math.PI / 2, 0));
    wood.add(S, new THREE.Matrix4().multiplyMatrices(move(A.x, A.y, A.z), move(0, 0, 0, 0, Math.PI + 0.72, 0)));
  }
  // lanterns: by the door, under the sign's corner
  const hang = (p, h) => { wood.add(tube([p.clone().add(v3(0, 0.1, 0.32)), p.clone().add(v3(0, 0.14, 0.12)), p.clone().add(v3(0, 0.02, 0))], 0.02, stuff('iron', 'iron'), { sides: 6 })); lantern(wood, glow, move(p.x, p.y - h, p.z), h); };
  hang(at(-2.25, 2.42, F - 0.55), 0.62); hang(at(0.35, 2.5, F - 0.5), 0.5);
  // the boards before the door, a bench, a table made of a hatch
  for (let i = 0; i < 26; i++) wood.add(box(0.205, 0.07, 1.65 + luck() * 0.3, plank(pick(['#c9a26c', '#b88d58', '#d3b07c']), 0.12), { bevel: 0.01 }), move(-3.55 + i * 0.215, 0.075 + luck() * 0.012, F - 1.12, 0, (luck() - 0.5) * 0.02, 0));
  wood.add(box(1.7, 0.07, 0.36, plank('#a8794a'), { bevel: 0.02 }), move(1.95, 0.56, F - 0.62)); for (const x of [1.3, 2.6]) wood.add(box(0.1, 0.45, 0.32, plank('#8a5f38'), { bevel: 0.02 }), move(x, 0.31, F - 0.62));
  const mug = (x, y, z, a) => { const o = new Mesh(); o.add(lathe([[0.062, 0], [0.055, 0.14], [0.047, 0.14], [0.05, 0.1], [0, 0.1]].reverse(), plank('#c98a4a'), { sides: 10 })); for (const y0 of [0.025, 0.115]) o.add(lathe([[0.06, y0 - 0.01], [0.066, y0], [0.06, y0 + 0.01]], stuff('gold', 'brass'), { sides: 10 })); o.add(tube([v3(0.055, 0.11, 0), v3(0.105, 0.1, 0), v3(0.105, 0.045, 0), v3(0.057, 0.03, 0)], 0.01, plank('#c98a4a'), { sides: 5 })); wood.add(o, move(x, y, z, 0, a, 0)); };
  mug(1.55, 0.6, F - 0.6, 1); mug(2.3, 0.6, F - 0.68, 3);
  // ---- what a harbour leaves against a wall
  barrel(wood, move(3.45, 0, F - 0.72, 0, 0.3, 0), 0.38, 0.98, true); barrel(wood, move(4.15, 0, F - 0.42, 0, 1.3, 0), 0.38, 0.98, true); barrel(wood, move(3.85, 0, F - 1.3, 0, 2.3, 0), 0.34, 0.86, true); coil(wood, move(3.85, 0.85, F - 1.3), 0.26, 4);
  for (const [x, z, a] of [[W + 0.75, -1.7, 0], [W + 0.75, -0.75, 1], [W + 0.7, 1.4, 2], [W + 1.3, -1.2, 3]]) barrel(wood, move(x, 0, z, 0, a, 0), 0.4, 1.02, true);
  crate(wood, move(W + 0.9, 0, 2.35, 0, 0.12, 0), 0.8, 0.66, 0.8); crate(wood, move(W + 0.85, 0.7, 2.4, 0, -0.3, 0), 0.55, 0.46, 0.55);
  crate(wood, move(-W - 0.75, 0, -2.5, 0, 0.3, 0), 0.75, 0.6, 0.75);
  { // a net hung up to dry along the side, with its floats, and an anchor nobody came back for
    const X = -W - 0.34, z0 = -1.6, z1 = 2.9, nu = 15, nv = 9, rope = stuff('rope', '#b9965e'), P = (i, j) => { const u = i / nu, v = j / nv; return v3(X - 0.05 - 0.42 * v * v - 0.06 * Math.sin(u * 14), 2.35 - 2.1 * v - 0.34 * Math.sin(Math.PI * (u * 3 % 1)) * (1 - v * 0.6), mix(z0, z1, u) + 0.05 * Math.sin(v * 9 + i)); };
    for (let i = 0; i <= nu; i++) wood.add(tube(Array.from({ length: nv + 1 }, (_, j) => P(i, j)), 0.009, rope, { sides: 3 })); for (let j = 0; j <= nv; j++) wood.add(tube(Array.from({ length: nu + 1 }, (_, i) => P(i, j)), j ? 0.009 : 0.02, rope, { sides: j ? 3 : 5 }));
    for (const [i, j, c] of [[2, 0, '#e0502f'], [5, 0, '#f0b23c'], [8, 0, '#e0502f'], [11, 0, '#2f9a9a'], [14, 0, '#f0b23c'], [4, 6, '#2f9a9a'], [10, 7, '#e0502f']]) wood.add(lathe([[0, 0.12], [0.075, 0.09], [0.11, 0], [0.075, -0.09], [0, -0.12]], stuff('paint', c), { sides: 10, hard: 90 }), move(P(i, j).x - 0.06, P(i, j).y, P(i, j).z, 0.4, 0, i));
    for (const i of [0, 5, 10, 15]) wood.add(tube([P(i, 0), P(i, 0).setX(-W - 0.05)], 0.03, stuff('iron', 'iron'), { sides: 5 }));
    const A = new Mesh(), iron = stuff('iron', '#6a5148'); A.add(tube([v3(0, 0.2, 0), v3(0, 1.75, 0)], 0.055, iron, { sides: 8, caps: true })); A.add(tube(ring(12, (t) => v3(Math.sin(t) * 0.12, 1.88 + Math.cos(t) * 0.12, 0)), 0.025, iron, { sides: 6, closed: true })); A.add(tube(Array.from({ length: 15 }, (_, i) => { const t = mix(-1.15, 1.15, i / 14); return v3(Math.sin(t) * 0.72, 0.86 - Math.cos(t) * 0.72, 0); }), (k) => 0.075 - 0.035 * Math.abs(k * 2 - 1) ** 2, iron, { sides: 8, caps: true })); A.add(box(0.13, 0.13, 1.3, stuff('beam', OAK), { bevel: 0.035 }), move(0, 1.5, 0));
    for (const q of [-1, 1]) A.add(plate([[0, 0.2], [0.14, 0.02], [0.1, -0.14], [-0.1, -0.14], [-0.14, 0.02]], 0.035, iron, { bevel: 0.01, back: true }), new THREE.Matrix4().multiplyMatrices(move(q * 0.6, 0.55, 0, 0, 0, -q * 0.6), move(0, 0, 0, 0, q * Math.PI / 2, 0)));
    wood.add(A, move(-W + 0.1, -0.12, F - 0.75, -0.2, 0.5, 0.05)); }
  return { tavern: wood, 'tavern-stone': stone, 'tavern-glow': glow };
}
