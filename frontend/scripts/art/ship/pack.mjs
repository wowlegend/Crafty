// pack.mjs: what every model written with kit.mjs goes through on its way to the game. bake() darkens each corner by how much
// of the sky it sees; pack() thins the triangles and writes one GLB: a mesh a part, no materials (the game has them), meshopt-packed.
import { writeFileSync } from 'node:fs';
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { random } from './kit.mjs';

const tree = (P, I) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setIndex(I); return new MeshBVH(g); };
const put = (pos, idx, m, at) => { const b = pos.length / 3; for (let i = 0; i < m.p.length; i += 3) pos.push(m.p[i] + at[0], m.p[i + 1] + at[1], m.p[i + 2] + at[2]); for (const i of m.i) idx.push(i + b); };

/** Share of the sky a point sees within a few metres, darker the nearer the thing in its way. `parts` is { name: { mesh, at } };
 *  `cast(name)`: the parts whose shade falls on one; `floor(name)`: how high the ground under it is, or null; `skip`: what only glows. */
export function bake(parts, { cast = (name) => [name], floor = () => null, skip = [] } = {}) {
  const rnd = random(5), trees = new Map(), RAYS = 72, FAR = 2.6;
  const dirs = Array.from({ length: RAYS }, (_, i) => { const u = (i + 0.5) / RAYS, a = i * 2.399963, r = Math.sqrt(u); return [r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - u)]; });
  const ray = new THREE.Ray(), n = new THREE.Vector3(), t = new THREE.Vector3(), b = new THREE.Vector3();
  for (const [name, { mesh: m }] of Object.entries(parts)) {
    if (skip.includes(name)) continue;
    const who = cast(name), key = who.join();
    let own = trees.get(key);
    if (!own) {
      const pos = [], idx = [];
      for (const w of who) put(pos, idx, parts[w].mesh, who.length > 1 ? parts[w].at : [0, 0, 0]);
      const y = floor(name);
      if (y !== null) { const b = pos.length / 3; pos.push(-60, y, -60, 60, y, -60, 60, y, 60, -60, y, 60); idx.push(b, b + 2, b + 1, b, b + 3, b + 2); }
      trees.set(key, own = tree(pos, idx));
    }
    const memo = new Map(), sky = new Float32Array(m.count);
    for (let i = 0; i < m.count; i++) {
      const key = [m.p[i * 3], m.p[i * 3 + 1], m.p[i * 3 + 2], m.n[i * 3], m.n[i * 3 + 1], m.n[i * 3 + 2]].map((x) => Math.round(x * 200)).join();
      let ao = memo.get(key);
      if (ao === undefined) {
        n.fromArray(m.n, i * 3).normalize();
        t.set(Math.abs(n.y) > 0.9 ? 1 : 0, Math.abs(n.y) > 0.9 ? 0 : 1, 0).cross(n).normalize(); b.copy(n).cross(t);
        const spin = rnd() * Math.PI * 2, c = Math.cos(spin), s = Math.sin(spin);
        let hit = 0;
        for (const [x, y, z] of dirs) {
          ray.origin.fromArray(m.p, i * 3).addScaledVector(n, 0.012);
          ray.direction.set(0, 0, 0).addScaledVector(t, x * c - y * s).addScaledVector(b, x * s + y * c).addScaledVector(n, z);
          const h = own.raycastFirst(ray, THREE.DoubleSide, 0, FAR);
          if (h) hit += 1 - Math.sqrt(h.distance / FAR);
        }
        ao = Math.max(0, 1 - hit / RAYS * 1.5);
        memo.set(key, ao);
      }
      if (m.open.some(([a, z]) => i >= a && i < z)) ao = 0.7 + 0.3 * ao;
      sky[i] = ao;
      // Shade in old wood is warm and brown, never grey.
      const k = 0.16 + 0.84 * ao;
      m.c[i * 3] *= k ** 0.9; m.c[i * 3 + 1] *= k; m.c[i * 3 + 2] *= k ** 1.12;
    }
    // Faces shut inside other things (a crate's inner boards, a post's foot in the deck): nothing can look at them.
    const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), spots = [[1 / 3, 1 / 3], [0.8, 0.1], [0.1, 0.8], [0.1, 0.1]], kept = [];
    for (let q = 0; q < m.i.length; q += 3) {
      const [i, j, k] = [m.i[q], m.i[q + 1], m.i[q + 2]];
      let seen = Math.max(sky[i], sky[j], sky[k]) > 0.45 || m.keep.some(([a, z]) => i >= a && i < z);
      if (!seen) {
        A.fromArray(m.p, i * 3); B.fromArray(m.p, j * 3).sub(A); C.fromArray(m.p, k * 3).sub(A); n.copy(B).cross(C).normalize();
        t.set(Math.abs(n.y) > 0.9 ? 1 : 0, Math.abs(n.y) > 0.9 ? 0 : 1, 0).cross(n).normalize(); b.copy(n).cross(t);
        out: for (const [u, v] of spots) for (let d = 0; d < dirs.length; d += 2) {
          const [x, y, z] = dirs[d];
          ray.origin.copy(A).addScaledVector(B, u).addScaledVector(C, v).addScaledVector(n, 0.002);
          ray.direction.set(0, 0, 0).addScaledVector(t, x).addScaledVector(b, y).addScaledVector(n, z);
          if (!own.raycastFirst(ray, THREE.DoubleSide, 0, 1.6)) { seen = true; break out; }
        }
      }
      if (seen) kept.push(i, j, k);
    }
    m.i = kept;
  }
}

const UV = 1 / 1024;
/** `errOf(name)`: metres a thinned triangle may be off, or as much again in shine, grain or shade. `uvs(name)`: whether it wears the sheet.
 *  `STEP`: the metres a corner is kept to. `light`: places on the sheet in whole steps and colour in 42, a third off the file. */
export async function pack(parts, out, { errOf = () => 0.0055, uvs = () => true, STEP = 0.0006, light = false } = {}) {
  await MeshoptEncoder.ready;
  const bin = [], views = [], accessors = [], meshes = [], nodes = [], report = [];
  let size = 0, raw = 0;
  function view(bytes, count, stride, mode) {
    const packed = MeshoptEncoder.encodeGltfBuffer(bytes, count, stride, mode);
    const pad = (4 - (packed.length % 4)) % 4;
    const v = { buffer: 1, byteOffset: raw, byteLength: bytes.length, ...(mode === 'ATTRIBUTES' ? { byteStride: stride } : {}), target: mode === 'ATTRIBUTES' ? 34962 : 34963, extensions: { EXT_meshopt_compression: { buffer: 0, byteOffset: size, byteLength: packed.length, byteStride: stride, mode, count } } };
    bin.push(Buffer.from(packed), Buffer.alloc(pad)); size += packed.length + pad; raw += bytes.length + ((4 - (bytes.length % 4)) % 4);
    views.push(v);
    return views.length - 1;
  }
  /** Take out the triangles nobody would miss: `ERR` metres off, or as much again in shine, grain or shade. */
  function thin(index, verts, locked, err) {
    const P = new Float32Array(verts.length * 3), A = new Float32Array(verts.length * 8);
    verts.forEach((v, i) => { for (let q = 0; q < 3; q++) { P[i * 3 + q] = v[q] * STEP; A[i * 8 + q] = v[3 + q] / 127; A[i * 8 + 5 + q] = v[8 + q] / 255; } A[i * 8 + 3] = v[6] * UV; A[i * 8 + 4] = v[7] * UV / 8; });
    return MeshoptSimplifier.simplifyWithAttributes(index, P, 3, A, 8, [0.018, 0.018, 0.018, 0.5, 0.5, 0.035, 0.035, 0.035], locked, 0, err, ['ErrorAbsolute'])[0];
  }
  for (const [name, { mesh: m, at }] of Object.entries(parts)) {
    // one vertex for each corner that is the same in every way
    const seen = new Map(), map = new Uint32Array(m.count), keep = [];
    const V = (i) => [Math.round(m.p[i * 3] / STEP), Math.round(m.p[i * 3 + 1] / STEP), Math.round(m.p[i * 3 + 2] / STEP), ...[0, 1, 2].map((q) => (light ? Math.round(m.n[i * 3 + q] * 31) * 4 : Math.round(m.n[i * 3 + q] * 127))), Math.round(m.uv[i * 2] / UV), Math.round(m.uv[i * 2 + 1] / UV * 8), ...[0, 1, 2].map((q) => Math.round(light ? Math.round(Math.min(1, m.c[i * 3 + q]) ** (1 / 2) * 42) * 255 / 42 : Math.min(1, m.c[i * 3 + q]) ** (1 / 2) * 255))];
    for (let i = 0; i < m.count; i++) { const v = V(i), k = v.join(); let j = seen.get(k); if (j === undefined) { j = keep.length; keep.push(v); seen.set(k, j); } map[i] = j; }
    let index = new Uint32Array(m.i.length); m.i.forEach((x, i) => { index[i] = map[x]; });
    index = index.filter((_, i, a) => { const t = i - (i % 3); return a[t] !== a[t + 1] && a[t + 1] !== a[t + 2] && a[t] !== a[t + 2]; });
    const locked = new Uint8Array(keep.length); for (const [a, z] of m.keep) for (let i = a; i < z; i++) locked[map[i]] = 1;
    index = thin(index, keep, locked, errOf(name));
    const [order, unique] = MeshoptEncoder.reorderMesh(index, true, true);
    const n = unique, V2 = new Array(n); // only the corners still in use
    keep.forEach((v, i) => { if (order[i] !== 0xffffffff) V2[order[i]] = v; });
    const P = new Int16Array(n * 4), N = new Int8Array(n * 4), U = light ? new Int16Array(n * 2) : new Float32Array(n * 2), C = new Uint8Array(n * 4);
    V2.forEach((v, i) => { P.set(v.slice(0, 3), i * 4); N.set(v.slice(3, 6), i * 4); U.set(light ? [v[6], v[7]] : [v[6] * UV, v[7] * UV / 8], i * 2); C.set([v[8], v[9], v[10], 255], i * 4); });
    const lo = [0, 1, 2].map((q) => Math.min(...V2.map((v) => v[q]))), hi = [0, 1, 2].map((q) => Math.max(...V2.map((v) => v[q])));
    const bytes = (a) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
    const acc = (o) => accessors.push(o) - 1;
    const plain = !uvs(name);
    const attributes = {
      POSITION: acc({ bufferView: view(bytes(P), n, 8, 'ATTRIBUTES'), componentType: 5122, count: n, type: 'VEC3', min: lo, max: hi }),
      NORMAL: acc({ bufferView: view(bytes(N), n, 4, 'ATTRIBUTES'), componentType: 5120, normalized: true, count: n, type: 'VEC3' }),
      ...(plain ? null : { TEXCOORD_0: acc({ bufferView: view(bytes(U), n, light ? 4 : 8, 'ATTRIBUTES'), componentType: light ? 5122 : 5126, count: n, type: 'VEC2' }) }),
      COLOR_0: acc({ bufferView: view(bytes(C), n, 4, 'ATTRIBUTES'), componentType: 5121, normalized: true, count: n, type: 'VEC4' }),
    };
    const I = n < 65536 ? new Uint16Array(index) : new Uint32Array(index);
    const indices = acc({ bufferView: view(bytes(I), I.length, I.BYTES_PER_ELEMENT, 'TRIANGLES'), componentType: I.BYTES_PER_ELEMENT === 2 ? 5123 : 5125, count: I.length, type: 'SCALAR' });
    meshes.push({ name, primitives: [{ attributes, indices }] });
    nodes.push({ name, mesh: meshes.length - 1, translation: at, scale: [STEP, STEP, STEP] });
    report.push([name, index.length / 3, n]);
  }
  const doc = {
    asset: { version: '2.0', generator: 'crafty scripts/art' }, extensionsUsed: ['KHR_mesh_quantization', 'EXT_meshopt_compression'], extensionsRequired: ['KHR_mesh_quantization', 'EXT_meshopt_compression'],
    scene: 0, scenes: [{ name: 'parts', nodes: nodes.map((_, i) => i) }], nodes, meshes, accessors, bufferViews: views, buffers: [{ byteLength: size }, { byteLength: raw, extensions: { EXT_meshopt_compression: { fallback: true } } }],
  };
  let js = Buffer.from(JSON.stringify(doc)); js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 32)]);
  const head = Buffer.alloc(20); head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + js.length + size, 8); head.writeUInt32LE(js.length, 12); head.writeUInt32LE(0x4e4f534a, 16);
  const mid = Buffer.alloc(8); mid.writeUInt32LE(size, 0); mid.writeUInt32LE(0x004e4942, 4);
  writeFileSync(out, Buffer.concat([head, js, mid, ...bin]));
  for (const [n, t, v] of report) console.log(n.padEnd(12), String(t).padStart(6), 'triangles', String(v).padStart(6), 'vertices');
  console.log('total', report.reduce((a, r) => a + r[1], 0), 'triangles,', Math.round((28 + js.length + size) / 1024), 'KB');
  return report;
}
