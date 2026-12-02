// creatureShape.js — a creature's boxes (game/creatureRoster.js) as flat vertex arrays, one set for its toon-shaded
// body and one for its glowing parts, so the renderer draws each creature in two meshes however many boxes it has
// (P4: a box per mesh would cost 20 to 40 draw calls a creature). A group with `spin` gets its own pair, since it turns.
// Pure: no Three, so the bounds that size a creature's body (game/creatures.js) and the geometry share one walk.

/** Palette keys that glow: unlit and drawn with no outline. */
export const GLOW_KEYS = new Set(['g', 'G', 'h', 'v', 'w']);

// A box's eight corners by sign, and its six faces as corner quads (counter-clockwise from outside) with their normals.
const FACES = [
  [[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1], [1, 0, 0]],
  [[-1, -1, 1], [-1, 1, 1], [-1, 1, -1], [-1, -1, -1], [-1, 0, 0]],
  [[-1, 1, -1], [-1, 1, 1], [1, 1, 1], [1, 1, -1], [0, 1, 0]],
  [[-1, -1, 1], [-1, -1, -1], [1, -1, -1], [1, -1, 1], [0, -1, 0]],
  [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1], [0, 0, 1]],
  [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1], [0, 0, -1]],
];

/** The 3x3 rotation of Euler angles [x, y, z] in Three's default XYZ order, row-major. */
export function eulerMatrix([x, y, z]) {
  const a = Math.cos(x), b = Math.sin(x), c = Math.cos(y), d = Math.sin(y), e = Math.cos(z), f = Math.sin(z);
  const ae = a * e, af = a * f, be = b * e, bf = b * f;
  return [
    c * e, -c * f, d,
    af + be * d, ae - bf * d, -b * c,
    bf - ae * d, be + af * d, a * c,
  ];
}

const mul3 = (A, B) => {
  const o = new Array(9);
  for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) o[r * 3 + k] = A[r * 3] * B[k] + A[r * 3 + 1] * B[3 + k] + A[r * 3 + 2] * B[6 + k];
  return o;
};
const apply3 = (M, v) => [M[0] * v[0] + M[1] * v[1] + M[2] * v[2], M[3] * v[0] + M[4] * v[1] + M[5] * v[2], M[6] * v[0] + M[7] * v[1] + M[8] * v[2]];

/** '#rrggbb' as linear-light RGB, the space Three reads a vertex colour attribute in. */
export function linearRgb(hex) {
  const n = parseInt(String(hex).slice(1), 16);
  const lin = (u) => { const s = u / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return [lin((n >> 16) & 255), lin((n >> 8) & 255), lin(n & 255)];
}

/**
 * Every box of `def` as { corners (8 points in the creature's frame, or its spin group's), color key, group } where
 * group is -1 for the body and the index of its spin group otherwise. A spin group's own pose is returned in `groups`.
 */
export function flattenParts(def) {
  const boxes = [];
  const groups = [];
  const walk = (parts, M, t, group) => {
    for (const q of parts) {
      if (q.kids) {
        // A spinning group's kids are kept in its own frame, so the renderer can turn the group about its Y axis.
        groups.push({ p: q.p, r: q.r, spin: q.spin || 0 });
        walk(q.kids, [1, 0, 0, 0, 1, 0, 0, 0, 1], [0, 0, 0], groups.length - 1);
        continue;
      }
      const R = mul3(M, eulerMatrix(q.r || [0, 0, 0]));
      const c = apply3(M, q.p);
      const ctr = [c[0] + t[0], c[1] + t[1], c[2] + t[2]];
      const half = [q.s[0] / 2, q.s[1] / 2, q.s[2] / 2];
      const corner = (sx, sy, sz) => {
        const v = apply3(R, [sx * half[0], sy * half[1], sz * half[2]]);
        return [v[0] + ctr[0], v[1] + ctr[1], v[2] + ctr[2]];
      };
      boxes.push({ R, corner, c: q.c, group });
    }
  };
  walk(def.parts, [1, 0, 0, 0, 1, 0, 0, 0, 1], [0, 0, 0], -1);
  return { boxes, groups };
}

/** The axis-aligned bounds of `def` at rest (spin groups at their pose), in model units: { min, max }. */
export function shapeBounds(def) {
  const { boxes, groups } = flattenParts(def);
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  const poses = groups.map((g) => ({ R: eulerMatrix(g.r), p: g.p }));
  for (const bx of boxes) {
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
      let v = bx.corner(sx, sy, sz);
      if (bx.group >= 0) {
        const g = poses[bx.group];
        const w = apply3(g.R, v);
        v = [w[0] + g.p[0], w[1] + g.p[1], w[2] + g.p[2]];
      }
      for (let i = 0; i < 3; i++) { if (v[i] < min[i]) min[i] = v[i]; if (v[i] > max[i]) max[i] = v[i]; }
    }
  }
  return { min, max };
}

/** Flat arrays for a list of boxes: 24 vertices and 36 indices a box. */
function arraysFor(boxes, pal) {
  const n = boxes.length;
  const position = new Float32Array(n * 72), normal = new Float32Array(n * 72), color = new Float32Array(n * 72);
  const index = new Uint32Array(n * 36);
  boxes.forEach((bx, i) => {
    const rgb = linearRgb(pal[bx.c] || (bx.c === 'w' ? '#ffffff' : '#ff00ff'));
    FACES.forEach(([q0, q1, q2, q3, nrm], f) => {
      const nv = apply3(bx.R, nrm);
      [q0, q1, q2, q3].forEach((s, k) => {
        const o = (i * 24 + f * 4 + k) * 3;
        const v = bx.corner(s[0], s[1], s[2]);
        position.set(v, o);
        normal.set(nv, o);
        color.set(rgb, o);
      });
      const base = i * 24 + f * 4, io = i * 36 + f * 6;
      index.set([base, base + 1, base + 2, base, base + 2, base + 3], io);
    });
  });
  return { position, normal, color, index, boxes: n };
}

/**
 * The geometry of `def`: { body: { toon, glow }, spinners: [{ p, r, spin, toon, glow }] }, each mesh's arrays or null
 * when it has no boxes.
 */
export function creatureArrays(def) {
  const { boxes, groups } = flattenParts(def);
  const pick = (group, glow) => {
    const list = boxes.filter((b) => b.group === group && GLOW_KEYS.has(b.c) === glow);
    return list.length ? arraysFor(list, def.pal) : null;
  };
  return {
    body: { toon: pick(-1, false), glow: pick(-1, true) },
    spinners: groups.map((g, i) => ({ ...g, toon: pick(i, false), glow: pick(i, true) })),
  };
}
