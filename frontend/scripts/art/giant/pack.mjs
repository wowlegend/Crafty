// The parts build.py cut, as one .glb that three's plain GLTFLoader reads (KHR_mesh_quantization): 16-bit places and picture
// coordinates, 8-bit normals and tints; then gzipped, which halves it (body.ts unzips it with the browser's own stream). A
// part that stands in many places carries them in one accessor (extras.at).
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const [src, out] = process.argv.slice(2);
const { parts, extras } = JSON.parse(readFileSync(join(src, 'parts.json'), 'utf8'));
const raw = readFileSync(join(src, 'parts.bin'));
const floats = ([at, n]) => new Float32Array(raw.buffer.slice(raw.byteOffset + at, raw.byteOffset + at + n * 4));
const ints = ([at, n]) => new Uint32Array(raw.buffer.slice(raw.byteOffset + at, raw.byteOffset + at + n * 4));
const chunks = [], views = [], accessors = [];
let size = 0;
function put(array, type, componentType, count, { normalized, stride, target, min, max } = {}) {
  const bytes = Buffer.from(array.buffer, array.byteOffset, array.byteLength), pad = (4 - (bytes.length % 4)) % 4;
  views.push({ buffer: 0, byteOffset: size, byteLength: bytes.length, ...(stride && { byteStride: stride }), ...(target && { target }) });
  chunks.push(bytes, Buffer.alloc(pad)); size += bytes.length + pad;
  accessors.push({ bufferView: views.length - 1, componentType, count, type, ...(normalized && { normalized }), ...(min && { min, max }) });
  return accessors.length - 1;
}
const nodes = [], meshes = [];
let tris = 0, drawn = 0;
for (const p of parts) {
  const v = floats(p.v), n = floats(p.n), uv = floats(p.uv), c = floats(p.c), t = ints(p.t), count = v.length / 3;
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  v.forEach((x, i) => { lo[i % 3] = Math.min(lo[i % 3], x); hi[i % 3] = Math.max(hi[i % 3], x); });
  const mid = lo.map((x, k) => (x + hi[k]) / 2), half = Math.max(...hi.map((x, k) => (x - lo[k]) / 2), 1e-4);
  const V = new Int16Array(count * 4), N = new Int8Array(count * 4), C = new Uint8Array(count * 4), U = new Uint16Array(count * 2);
  const uvMax = Math.max(1, Math.ceil(uv.reduce((a, b) => Math.max(a, b), 0)));
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < 3; k++) {
      V[i * 4 + k] = Math.round((v[i * 3 + k] - mid[k]) / half * 32767);
      N[i * 4 + k] = Math.round(Math.max(-1, Math.min(1, n[i * 3 + k])) * 127);
      C[i * 4 + k] = Math.round(Math.max(0, Math.min(1, c[i * 3 + k] / 2)) * 255); // tints run to 2
    }
    C[i * 4 + 3] = 255;
    U[i * 2] = Math.round(uv[i * 2] / uvMax * 65535); U[i * 2 + 1] = Math.round(uv[i * 2 + 1] / uvMax * 65535);
  }
  const min = [0, 1, 2].map((k) => (lo[k] - mid[k]) / half), max = [0, 1, 2].map((k) => (hi[k] - mid[k]) / half);
  const attributes = {
    POSITION: put(V, 'VEC3', 5122, count, { normalized: true, stride: 8, target: 34962, min, max }),
    NORMAL: put(N, 'VEC3', 5120, count, { normalized: true, stride: 4, target: 34962 }),
    TEXCOORD_0: put(U, 'VEC2', 5123, count, { normalized: true, target: 34962 }),
    COLOR_0: put(C, 'VEC4', 5121, count, { normalized: true, target: 34962 }),
  };
  const I = count < 65536 ? new Uint16Array(t) : t;
  const mesh = { primitives: [{ attributes, indices: put(I, 'SCALAR', count < 65536 ? 5123 : 5125, I.length, { target: 34963 }) }] };
  const about = { mesh: p.mesh, bone: p.bone, uv: uvMax };
  if (p.at) {
    // x, y, z / yaw, pitch, roll / how big each way / tint: twelve to a place.
    const S = [64, 64, 64, Math.PI, Math.PI, Math.PI, 8, 8, 8, 2, 2, 2], A = new Int16Array(p.at.length * 12);
    p.at.forEach((row, i) => row.forEach((x, k) => {
      const y = k > 2 && k < 6 ? Math.atan2(Math.sin(x), Math.cos(x)) : x;
      A[i * 12 + k] = Math.round(Math.max(-1, Math.min(1, y / S[k])) * 32767);
    }));
    about.at = put(A, 'SCALAR', 5122, A.length, { normalized: true });
  }
  meshes.push(mesh);
  nodes.push({ name: p.name, mesh: meshes.length - 1, translation: mid, scale: [half, half, half], extras: about });
  tris += t.length / 3; drawn += t.length / 3 * (p.at ? p.at.length : 1);
}
const doc = {
  asset: { version: '2.0', generator: 'crafty giant' }, extensionsUsed: ['KHR_mesh_quantization'], extensionsRequired: ['KHR_mesh_quantization'],
  scene: 0, scenes: [{ name: 'giant', nodes: nodes.map((_, i) => i), extras }], nodes, meshes, accessors, bufferViews: views, buffers: [{ byteLength: size }],
};
let json = Buffer.from(JSON.stringify(doc)); json = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 32)]);
const head = Buffer.alloc(20), mid = Buffer.alloc(8);
head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + json.length + size, 8); head.writeUInt32LE(json.length, 12); head.writeUInt32LE(0x4e4f534a, 16);
mid.writeUInt32LE(size, 0); mid.writeUInt32LE(0x004e4942, 4);
const file = join(out, 'giant.glb.gz'), glb = Buffer.concat([head, json, mid, ...chunks]);
writeFileSync(file, gzipSync(glb, { level: 9 }));
console.log(`  giant.glb.gz ${statSync(file).size >> 10} KB (${glb.length >> 10} unzipped), ${parts.length} parts, ${tris | 0} triangles kept, ${drawn | 0} placed`);
