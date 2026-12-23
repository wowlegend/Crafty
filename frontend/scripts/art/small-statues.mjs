/**
 * small-statues.mjs: the seven statues of the land as small ones for home (missions/secrets/stands.ts), one file, a mesh to a kind:
 *   node scripts/art/small-statues.mjs && node scripts/art/forge/squeeze.mjs src/render/models/small-statues.glb
 * Each is the carving alone out of its landmark's near model (the largest piece of it that hangs together), made light and
 * set on the origin at the height it stands at home. Run it again when build-landmark.py has changed one.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { MeshoptSimplifier } from 'meshoptimizer';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

/** How tall each stands, metres. */
const TALL = { owl: 1.5, king: 1.2, head: 1.1, guardian: 1.75, gate: 1.05, spirit: 1.45, skull: 1.15 };
const TRIS = 2400, OUT = 'src/render/models/small-statues.glb';
globalThis.self = globalThis;
await MeshoptSimplifier.ready;

const parts = [], doc = { asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [] }], nodes: [], meshes: [], accessors: [], bufferViews: [], buffers: [], extensionsUsed: ['KHR_mesh_quantization'], extensionsRequired: ['KHR_mesh_quantization'] };
let at = 0;
const lay = (typed, stride) => {
  const bytes = Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength), pad = -bytes.length & 3;
  parts.push(bytes, Buffer.alloc(pad));
  doc.bufferViews.push({ buffer: 0, byteOffset: at, byteLength: bytes.length, ...(stride ? { byteStride: stride } : {}), target: stride ? 34962 : 34963 });
  at += bytes.length + pad;
  return doc.bufferViews.length - 1;
};
const accessor = (a) => doc.accessors.push(a) - 1;

for (const [kind, tall] of Object.entries(TALL)) {
  const file = readFileSync(`src/render/models/landmark-${kind}.glb`);
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.length), '');
  const mesh = scene.getObjectByName('near'), g = mesh.geometry, n = g.getAttribute('position').count, index = Uint32Array.from(g.index.array);
  mesh.updateMatrixWorld(true);
  const pos = new Float32Array(n * 3), v = mesh.position.clone();
  for (let i = 0; i < n; i++) v.fromBufferAttribute(g.getAttribute('position'), i).applyMatrix4(mesh.matrixWorld).toArray(pos, i * 3);

  // The largest piece whose triangles share their corners.
  const spot = new Map(), same = Int32Array.from({ length: n }, (_, i) => { const k = [0, 1, 2].map((c) => Math.round(pos[i * 3 + c] * 50)).join(); if (!spot.has(k)) spot.set(k, i); return spot.get(k); });
  const root = Int32Array.from(same.keys()), find = (i) => { while (root[i] !== i) i = root[i] = root[root[i]]; return i; };
  for (let i = 0; i < index.length; i += 3) for (let k = 1; k < 3; k++) root[find(same[index[i]])] = find(same[index[i + k]]);
  const size = new Map();
  for (const i of index) { const r = find(same[i]); size.set(r, (size.get(r) ?? 0) + 1); }
  const best = [...size].sort((a, b) => b[1] - a[1])[0][0], carving = index.filter((i) => find(same[i]) === best);

  const own = (name, wide) => { const a = g.getAttribute(name), out = new Float32Array(n * wide); for (let i = 0; i < n; i++) for (let k = 0; k < wide; k++) out[i * wide + k] = a.getComponent(i, k); return out; };
  const normal = own('normal', 3), color = own('color', 4), fx = own('_fx', 4);
  const look = new Float32Array(n * 7);
  for (let i = 0; i < n; i++) { look.set(normal.subarray(i * 3, i * 3 + 3), i * 7); look.set(color.subarray(i * 4, i * 4 + 4), i * 7 + 3); }
  const [light] = MeshoptSimplifier.simplifyWithAttributes(carving, pos, 3, look, 7, [0.25, 0.25, 0.25, 0.15, 0.15, 0.15, 0.3], null, TRIS * 3, 0.05, []);

  const used = [...new Set(light)], to = new Map(used.map((old, i) => [old, i]));
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const i of used) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], pos[i * 3 + k]); hi[k] = Math.max(hi[k], pos[i * 3 + k]); }
  const foot = Math.max(lo[1], 0), scale = tall / (hi[1] - foot), mid = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2], half = Math.max(...hi.map((h, k) => h - mid[k]));
  const P = new Int16Array(used.length * 4), N = new Int8Array(used.length * 4), C = new Uint8Array(used.length * 4), F = new Uint8Array(used.length * 4);
  used.forEach((old, i) => {
    for (let k = 0; k < 3; k++) { P[i * 4 + k] = Math.round(((pos[old * 3 + k] - mid[k]) / half) * 32767); N[i * 4 + k] = Math.round(normal[old * 3 + k] * 127); }
    for (let k = 0; k < 4; k++) { C[i * 4 + k] = Math.round(color[old * 4 + k] * 255); F[i * 4 + k] = Math.round(fx[old * 4 + k] * 255); }
  });
  const edge = (f) => [0, 1, 2].map((k) => { let m = P[k]; for (let i = 1; i < used.length; i++) m = f(m, P[i * 4 + k]); return m; });
  const vert = (view, componentType, type, more = {}) => accessor({ bufferView: view, componentType, normalized: true, count: used.length, type, ...more });
  doc.meshes.push({ name: kind, primitives: [{
    attributes: { POSITION: vert(lay(P, 8), 5122, 'VEC3', { min: edge(Math.min), max: edge(Math.max) }), NORMAL: vert(lay(N, 4), 5120, 'VEC3'), COLOR_0: vert(lay(C, 4), 5121, 'VEC4'), _FX: vert(lay(F, 4), 5121, 'VEC4') },
    indices: accessor({ bufferView: lay(Uint16Array.from(light, (i) => to.get(i))), componentType: 5123, count: light.length, type: 'SCALAR' }),
  }] });
  doc.nodes.push({ name: kind, mesh: doc.meshes.length - 1, scale: [half * scale, half * scale, half * scale], translation: [0, (mid[1] - foot) * scale, 0] });
  doc.scenes[0].nodes.push(doc.nodes.length - 1);
  console.log(kind, `${carving.length / 3} to ${light.length / 3} triangles, ${used.length} corners, ${[0, 1, 2].map((k) => ((hi[k] - lo[k]) * scale).toFixed(2)).join(' x ')} m`);
}
doc.buffers.push({ byteLength: at });
const json = Buffer.from(JSON.stringify(doc)), text = Buffer.concat([json, Buffer.alloc(-json.length & 3, 32)]), bin = Buffer.concat(parts), head = Buffer.alloc(20), mark = Buffer.alloc(8);
head.write('glTF', 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + text.length + bin.length, 8); head.writeUInt32LE(text.length, 12); head.write('JSON', 16);
mark.writeUInt32LE(bin.length, 0); mark.write('BIN\0', 4);
writeFileSync(OUT, Buffer.concat([head, text, mark, bin]));
