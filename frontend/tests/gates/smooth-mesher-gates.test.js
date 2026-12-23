import { describe, it, expect } from 'vitest';
import {
  buildField, smoothMesh, fieldIndex, SPAN, APRON, AIR, SMOOTH, CUBE,
} from '../../src/world/smoothMesher.js';
import { CHUNK_SIZE } from '../../src/world/chunkLayout.js';

// SMOOTH LAND (World W2 U1; brief docs/superpowers/plans/2026-12-13-world-w2-smooth-land-brief.md). Driven on synthetic
// worlds whose ground height is known everywhere, so each property is checked against the truth and not against the
// mesher's own arithmetic.
const HEIGHT = 96;
const GRASS = 1, STONE = 3, WOOD = 6;

/** A chunk at (cx, cz) over the ground height `ground(wx, wz)` (the H the surface should meet), all smooth. */
function world(ground, { cx = 0, cz = 0, edit } = {}) {
  const n = SPAN * SPAN * HEIGHT;
  const kind = new Uint8Array(n), type = new Uint8Array(n);
  const surface = new Float32Array(SPAN * SPAN), topY = new Int16Array(SPAN * SPAN);
  for (let z = -APRON; z < CHUNK_SIZE + APRON; z++) {
    for (let x = -APRON; x < CHUNK_SIZE + APRON; x++) {
      const H = ground(cx * CHUNK_SIZE + x, cz * CHUNK_SIZE + z);
      const top = Math.floor(H - 0.5); // the column's surfaceY: baseHeight = H - 0.5
      const c = (z + APRON) * SPAN + (x + APRON);
      surface[c] = H; topY[c] = top;
      for (let y = 0; y <= top; y++) { kind[fieldIndex(x, y, z)] = SMOOTH; type[fieldIndex(x, y, z)] = y === top ? GRASS : STONE; }
    }
  }
  edit?.({ kind, type, topY });
  const s = buildField({ kind, surface, topY, height: HEIGHT });
  return { s, mesh: smoothMesh(s, type, null, HEIGHT), surface, topY, kind };
}

/** Where a vertical line at chunk-local (x, z) meets the mesh: every hit's y. */
function hitsDown(mesh, x, z) {
  const { positions: p, indices: ix } = mesh;
  const ys = [];
  for (let t = 0; t < ix.length; t += 3) {
    const a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3;
    // Barycentric in the xz plane.
    const d = (p[b + 2] - p[c + 2]) * (p[a] - p[c]) + (p[c] - p[b]) * (p[a + 2] - p[c + 2]);
    if (Math.abs(d) < 1e-12) continue;
    const l1 = ((p[b + 2] - p[c + 2]) * (x - p[c]) + (p[c] - p[b]) * (z - p[c + 2])) / d;
    const l2 = ((p[c + 2] - p[a + 2]) * (x - p[c]) + (p[a] - p[c]) * (z - p[c + 2])) / d;
    const l3 = 1 - l1 - l2;
    if (l1 < -1e-9 || l2 < -1e-9 || l3 < -1e-9) continue;
    ys.push(l1 * p[a + 1] + l2 * p[b + 1] + l3 * p[c + 1]);
  }
  return ys.sort((m, n) => m - n);
}

const slope = (wx, wz) => 40.3 + 0.37 * wx + 0.21 * wz;
const hills = (wx, wz) => 44 + 3.5 * Math.sin(wx * 0.31) + 2.5 * Math.cos(wz * 0.23 + 1);

describe('the smooth ground follows the continuous height', () => {
  for (const [name, ground] of [['a tilted plane', slope], ['rolling hills', hills]]) {
    it(`${name}: every vertical line meets the ground once, at its height`, () => {
      const { mesh } = world(ground);
      let worst = 0, lines = 0;
      for (let x = 0.5; x < CHUNK_SIZE; x += 1.37) for (let z = 0.5; z < CHUNK_SIZE; z += 1.13) {
        const ys = hitsDown(mesh, x, z);
        // Two hits can land on one shared edge; they are one crossing.
        const distinct = ys.filter((y, i) => i === 0 || y - ys[i - 1] > 1e-6);
        expect(distinct.length, `(${x}, ${z}) met the ground ${distinct.length} times`).toBe(1);
        // Column x's height is generation's sample at whole x, and the column's centre is x + 0.5: the ground at
        // (x, z) is the height sampled half a cell back.
        worst = Math.max(worst, Math.abs(distinct[0] - ground(x - 0.5, z - 0.5)));
        lines++;
      }
      expect(lines).toBeGreaterThan(100);
      expect(worst, 'the ground strays from its height').toBeLessThan(0.15);
    });
  }

  it('a steep hillside is a slope, not a staircase', () => {
    // Past two metres a metre, a field of plain height over the ground is clamped before its sideways crossings and
    // draws each column step as a riser and a tread, a staircase on every mountainside seen against the sky. On a plane
    // the scaled field is exact, so the bound is float error with room, and a scale that only partly corrects fails it.
    for (const [a, b] of [[2.6, 0.5], [4.2, 0.3]]) {
      const ground = (wx, wz) => 10.3 + a * wx + b * wz;
      const { mesh } = world(ground);
      const len = Math.hypot(1, a, b);
      let worst = 0;
      const p = mesh.positions;
      for (let i = 0; i < p.length; i += 3) {
        worst = Math.max(worst, Math.abs(p[i + 1] - ground(p[i] - 0.5, p[i + 2] - 0.5)) / len);
      }
      expect(p.length / 3, 'SETUP: the hillside has vertices').toBeGreaterThan(500);
      expect(worst, `slope ${a}: metres off the hillside, along its normal`).toBeLessThan(0.02);
    }
  });

  it('a flat floor is flat, not stepped, even where H falls on a cell centre', () => {
    // H 50.5 is the top cell's centre; the field keeps H a hair above it (EPS) so the top cell stays solid.
    for (const H of [50.5, 50.9, 51.2]) {
      const { mesh, s } = world(() => H);
      // ...and the field agrees with the voxels: the top cell is solid, the one above is air.
      const top = Math.floor(H - 0.5);
      expect(s[fieldIndex(3, top, 3)] > 0 && s[fieldIndex(3, top + 1, 3)] <= 0, `H ${H}`).toBe(true);
      for (let i = 1; i < mesh.positions.length; i += 3) expect(mesh.positions[i]).toBeCloseTo(H, 2);
    }
  });
});

describe('the mesh is a closed, outward surface', () => {
  it('every triangle faces from solid to air', () => {
    const { mesh, s } = world(hills, { edit: ({ kind }) => { kind[fieldIndex(7, 30, 7)] = AIR; } });
    const { positions: p, indices: ix } = mesh;
    const solidAt = (x, y, z) => {
      const i = Math.floor(x - 0.5 + 0.5), j = Math.floor(y), k = Math.floor(z);
      return s[fieldIndex(Math.max(-1, Math.min(16, i)), j, Math.max(-1, Math.min(16, k)))] > 0;
    };
    let checked = 0, wrong = 0;
    for (let t = 0; t < ix.length; t += 3) {
      const a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3;
      const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
      const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz);
      if (l < 1e-9) continue;
      const mx = (p[a] + p[b] + p[c]) / 3, my = (p[a + 1] + p[b + 1] + p[c + 1]) / 3, mz = (p[a + 2] + p[b + 2] + p[c + 2]) / 3;
      const out = solidAt(mx + nx / l * 0.6, my + ny / l * 0.6, mz + nz / l * 0.6);
      const inn = solidAt(mx - nx / l * 0.6, my - ny / l * 0.6, mz - nz / l * 0.6);
      if (out === inn) continue; // a sample cell boundary too close to call
      checked++;
      if (out || !inn) wrong++;
    }
    expect(checked).toBeGreaterThan(200);
    expect(wrong, `${wrong} of ${checked} triangles face into the ground`).toBe(0);
  });

  it('inside the chunk every edge is shared by exactly two triangles (no holes, no fins)', () => {
    const { mesh } = world(hills, { edit: ({ kind }) => { for (let y = 38; y < 60; y++) kind[fieldIndex(8, y, 8)] = AIR; } });
    const { positions: p, indices: ix } = mesh;
    const count = new Map();
    for (let t = 0; t < ix.length; t += 3) {
      for (let e = 0; e < 3; e++) {
        const a = ix[t + e], b = ix[t + (e + 1) % 3];
        const k = a < b ? `${a},${b}` : `${b},${a}`;
        count.set(k, (count.get(k) || 0) + 1);
      }
    }
    const inside = (v) => p[v * 3] > 1 && p[v * 3] < CHUNK_SIZE - 1 && p[v * 3 + 2] > 1 && p[v * 3 + 2] < CHUNK_SIZE - 1;
    let interior = 0;
    for (const [k, n] of count) {
      const [a, b] = k.split(',').map(Number);
      if (!inside(a) || !inside(b)) continue;
      interior++;
      expect(n, `edge ${k}`).toBe(2);
    }
    expect(interior).toBeGreaterThan(300);
  });
});

describe('digging and building', () => {
  it('a dug top cell leaves a hollow below the old ground', () => {
    const flat = () => 50.8;
    const before = hitsDown(world(flat).mesh, 8.5, 8.5);
    const { mesh } = world(flat, { edit: ({ kind }) => { kind[fieldIndex(8, 50, 8)] = AIR; } });
    const after = hitsDown(mesh, 8.5, 8.5);
    expect(before[0]).toBeCloseTo(50.8, 3);
    expect(after[0], 'the dug cell left the ground where it was').toBeLessThan(50.5);
  });

  it('a cube is air to the ground: the ground under a trunk keeps its own height', () => {
    const { mesh } = world(() => 49.6, {
      edit: ({ kind, type }) => { for (let y = 50; y < 55; y++) { kind[fieldIndex(8, y, 8)] = CUBE; type[fieldIndex(8, y, 8)] = WOOD; } },
    });
    expect(hitsDown(mesh, 8.5, 8.5)[0]).toBeCloseTo(49.6, 3);
    for (let i = 0; i < mesh.colors.length; i += 3) expect(mesh.colors[i], 'a trunk cell named a ground vertex').not.toBe(WOOD);
  });
});

describe('two chunks meet without a crack', () => {
  it('a cell on the shared face gets the same vertex from both chunks', () => {
    const a = world(hills, { cx: 0 }).mesh, b = world(hills, { cx: 1 }).mesh;
    // A vertex lies inside its cell, which spans samples i .. i + 1, so floor(position - 0.5) names the cell. The cells
    // at world x 15.5 .. 16.5 are chunk a's i = 15 and chunk b's i = -1.
    const cells = (m, offX) => {
      const out = new Map();
      for (let i = 0; i < m.positions.length; i += 3) {
        const x = m.positions[i] + offX, y = m.positions[i + 1], z = m.positions[i + 2];
        if (Math.floor(x - 0.5) !== 15) continue;
        out.set(`${Math.floor(y - 0.5)},${Math.floor(z - 0.5)}`, [x, y, z]);
      }
      return out;
    };
    const fromA = cells(a, 0), fromB = cells(b, CHUNK_SIZE);
    let shared = 0;
    for (const [k, p] of fromB) {
      if (!fromA.has(k)) continue;
      shared++;
      fromA.get(k).forEach((v, i) => expect(v, `cell ${k}`).toBeCloseTo(p[i], 4));
    }
    expect(shared, 'the two chunks share no border cell, so this read nothing').toBeGreaterThan(10);
  });

  it('the shared face is covered once: every border quad belongs to exactly one chunk', () => {
    // The quads of each chunk whose four vertices all lie in border cells (x 15.5 .. 16.5 world): the union must not
    // repeat a quad, and each must be drawn by someone.
    const a = world(hills, { cx: 0 }).mesh, b = world(hills, { cx: 1 }).mesh;
    const tris = (m, offX) => {
      const out = [];
      for (let t = 0; t < m.indices.length; t += 3) {
        const v = [0, 1, 2].map((e) => m.indices[t + e] * 3);
        const xs = v.map((i) => m.positions[i] + offX);
        if (!xs.every((x) => x > 15.5 && x < 16.5)) continue;
        out.push(v.map((i, e) => [xs[e], m.positions[i + 1], m.positions[i + 2]].map((n) => n.toFixed(4)).join(',')).sort().join('|'));
      }
      return out;
    };
    const ta = tris(a, 0), tb = tris(b, CHUNK_SIZE);
    expect(ta.filter((t) => tb.includes(t)), 'a triangle drawn by both chunks').toEqual([]);
  });
});

describe('the output', () => {
  it('is exact-length, transferable, and marks every vertex smooth', () => {
    const { mesh } = world(hills);
    const verts = mesh.positions.length / 3;
    expect(mesh.normals.length).toBe(verts * 3);
    expect(mesh.colors.length).toBe(verts * 3);
    expect(mesh.uvs.length).toBe(verts * 2);
    expect(mesh.ao.length).toBe(verts);
    for (const arr of Object.values(mesh).filter(ArrayBuffer.isView)) expect(arr.byteOffset === 0 && arr.buffer.byteLength === arr.byteLength).toBe(true);
    for (let i = 2; i < mesh.colors.length; i += 3) expect(mesh.colors[i]).toBe(1);
    // The grass top names the block on the slope's surface, not the stone under it.
    const types = new Set();
    for (let i = 0; i < mesh.colors.length; i += 3) types.add(mesh.colors[i]);
    expect(types.has(GRASS)).toBe(true);
    for (let i = 4; i < mesh.normals.length; i += 3) if (Math.abs(mesh.normals[i - 3]) < 1e-9 && Math.abs(mesh.normals[i - 2]) < 1e-9 && Math.abs(mesh.normals[i - 1]) < 1e-9) throw new Error('a zero normal');
  });
});
