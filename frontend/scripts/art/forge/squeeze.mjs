// squeeze.mjs in.glb [out.glb]: packs a plain GLB's vertices and triangles with meshopt (render/modelDecoder.ts unpacks them): a third of the size, the same model.
// Its triangles are put in the order a card likes on the way.
import { readFileSync, writeFileSync } from 'node:fs';
import { MeshoptEncoder } from 'meshoptimizer';

const [from, to = from] = process.argv.slice(2);
await MeshoptEncoder.ready;
const file = readFileSync(from), n = file.readUInt32LE(12), doc = JSON.parse(file.subarray(20, 20 + n)), bin = file.subarray(28 + n);
const cut = (v) => new Uint8Array(bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength));
const SIZE = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }, WIDE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const views = doc.bufferViews.map((v) => ({ v, raw: cut(v) }));
for (const { primitives } of doc.meshes) for (const p of primitives) {
  const ia = doc.accessors[p.indices], iv = views[ia.bufferView], index = Uint32Array.from(new Uint16Array(iv.raw.buffer, 0, ia.count));
  const [remap, count] = MeshoptEncoder.reorderMesh(index, true, true);
  for (const a of Object.values(p.attributes)) {
    const acc = doc.accessors[a], w = views[acc.bufferView], own = SIZE[acc.componentType] * WIDE[acc.type], stride = Math.ceil((w.v.byteStride ?? own) / 4) * 4;
    const out = new Uint8Array(count * stride);
    for (let i = 0; i < acc.count; i++) if (remap[i] !== 0xffffffff) out.set(w.raw.subarray(i * (w.v.byteStride ?? own), i * (w.v.byteStride ?? own) + own), remap[i] * stride);
    acc.count = count;
    Object.assign(w, { packed: MeshoptEncoder.encodeGltfBuffer(out, count, stride, 'ATTRIBUTES'), stride, count, mode: 'ATTRIBUTES', whole: out.length });
  }
  Object.assign(iv, { packed: MeshoptEncoder.encodeGltfBuffer(new Uint8Array(Uint16Array.from(index).buffer), index.length, 2, 'TRIANGLES'), stride: 2, count: index.length, mode: 'TRIANGLES', whole: index.length * 2 });
}
const parts = [];
let at = 0, whole = 0;
const lay = (bytes) => { const pad = -at & 3; if (pad) { parts.push(Buffer.alloc(pad)); at += pad; } const o = at; parts.push(Buffer.from(bytes)); at += bytes.length; return o; };
doc.bufferViews = views.map(({ v, raw, packed, stride, count, mode, whole: size }) => {
  if (!packed) return { buffer: 0, byteOffset: lay(raw), byteLength: raw.length };
  const o = whole;
  whole += (size + 3) & ~3;
  return { buffer: 1, byteOffset: o, byteLength: size, ...(mode === 'ATTRIBUTES' ? { byteStride: stride } : {}), target: v.target, extensions: { EXT_meshopt_compression: { buffer: 0, byteOffset: lay(packed), byteLength: packed.length, byteStride: stride, count, mode } } };
});
lay(new Uint8Array(-at & 3));
doc.buffers = [{ byteLength: at }, { byteLength: whole, extensions: { EXT_meshopt_compression: { fallback: true } } }];
for (const k of ['extensionsUsed', 'extensionsRequired']) doc[k] = [...new Set([...(doc[k] ?? []), 'EXT_meshopt_compression'])];
let js = JSON.stringify(doc);
js += ' '.repeat(-Buffer.byteLength(js) & 3);
const head = Buffer.alloc(20), mid = Buffer.alloc(8), body = Buffer.concat(parts);
head.write('glTF', 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + Buffer.byteLength(js) + body.length, 8); head.writeUInt32LE(Buffer.byteLength(js), 12); head.write('JSON', 16);
mid.writeUInt32LE(body.length, 0); mid.write('BIN\0', 4);
writeFileSync(to, Buffer.concat([head, Buffer.from(js), mid, body]));
console.log(`${to}: ${(file.length / 1024).toFixed(0)} KB to ${((28 + js.length + body.length) / 1024).toFixed(0)} KB`);
