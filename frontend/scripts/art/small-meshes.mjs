/**
 * small-meshes.mjs: the second half of small-models.py, which calls it. A body of src/render/models/small/ keeps those of its near mesh's triangles that
 * its outline and its folds need, two in five at least, and the corners that they and its far mesh stand on. A lock of hair keeps half of its own and never goes.
 *
 *   node scripts/art/small-meshes.mjs file.glb ...
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

/** Of its triangles, and never past this error, a share of the body's height. */
const SHARE = 0.4, ERROR = 0.003;
/** Triangles. */
const SMALL_PIECE = 100;
/** So many small pieces are fur. */
const COAT = 700;
const PACKED = 'EXT_meshopt_compression';
/** What of a corner no phone shows is not sent: its place to half a millimetre, its turn as two numbers and not three, its colour to a hundredth of itself, where it lies in the
 *  pictures to an eighth of their points. Each as [bytes, filter]. */
const ROUNDED = {
  POSITION: (v, n) => [MeshoptEncoder.encodeFilterExp(v, n, 12, 13, 'SharedComponent'), 'EXPONENTIAL'],
  NORMAL: (v, n) => {
    const unit = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { const long = Math.hypot(v[i * 4], v[i * 4 + 1], v[i * 4 + 2]) || 1; for (let k = 0; k < 3; k++) unit[i * 4 + k] = v[i * 4 + k] / long; }
    return [MeshoptEncoder.encodeFilterOct(unit, n, 4, 8), 'OCTAHEDRAL'];
  },
  COLOR_0: (v) => [v.map((x) => { const step = 2 ** Math.max(0, Math.floor(Math.log2(x || 1)) - 6); return Math.min(65535, Math.round(x / step) * step); })],
  TEXCOORD_0: (v) => [v.map((x) => Math.min(65535, Math.round(x / 8) * 8))],
};
const KIND = { 5120: Int8Array, 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);

/** Its triangles in two: what hangs together in one piece, and each small piece by itself, a lock of hair, a rag, a rivet. Among the rest they would be the first to go, and
 *  with them a head has holes. */
function piecesOf(index, place, count) {
  const spots = new Map(), spot = Int32Array.from({ length: count }, (_, i) => { const k = `${place[i * 3]} ${place[i * 3 + 1]} ${place[i * 3 + 2]}`; if (!spots.has(k)) spots.set(k, i); return spots.get(k); });
  const root = Int32Array.from(spot.keys()), find = (i) => { while (root[i] !== i) i = root[i] = root[root[i]]; return i; }, pieces = new Map(), body = [];
  for (let i = 0; i < index.length; i += 3) for (let k = 1; k < 3; k++) root[find(spot[index[i]])] = find(spot[index[i + k]]);
  for (let i = 0; i < index.length; i += 3) { const r = find(spot[index[i]]); pieces.get(r)?.push(...index.subarray(i, i + 3)) ?? pieces.set(r, [...index.subarray(i, i + 3)]); }
  const small = [];
  for (const piece of pieces.values()) if (piece.length / 3 <= SMALL_PIECE) small.push(Uint32Array.from(piece)); else for (const v of piece) body.push(v);
  return { body: Uint32Array.from(body), small };
}

for (const file of process.argv.slice(2)) {
  const all = readFileSync(file), n = all.readUInt32LE(12), doc = JSON.parse(all.subarray(20, 20 + n).toString()), bin = all.subarray(28 + n);
  /** Each view's bytes as they are, unpacked. */
  const views = doc.bufferViews.map((v) => {
    const p = v.extensions?.[PACKED];
    if (!p) return bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength);
    const out = new Uint8Array(p.count * p.byteStride);
    MeshoptDecoder.decodeGltfBuffer(out, p.count, p.byteStride, bin.subarray(p.byteOffset ?? 0, (p.byteOffset ?? 0) + p.byteLength), p.mode, p.filter);
    return out;
  });
  const read = (i) => { const a = doc.accessors[i], v = views[a.bufferView]; return new KIND[a.componentType](v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength)); };
  const [near, far] = doc.meshes.map((m) => m.primitives[0]), at = near.attributes, count = doc.accessors[at.POSITION].count;
  if (Object.entries(at).some(([k, a]) => far.attributes[k] !== a)) throw new Error(`${file}: its far mesh stands on corners of its own`);
  const place = read(at.POSITION), normal = read(at.NORMAL), uv = read(at.TEXCOORD_0), look = new Float32Array(count * 5);
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < 3; k++) look[i * 5 + k] = normal[i * 4 + k] / 127;
    for (let k = 0; k < 2; k++) look[i * 5 + 3 + k] = uv[i * 2 + k] / 65535;
  }
  const was = Uint32Array.from(read(near.indices)), rest = Uint32Array.from(read(far.indices));
  const { body, small } = piecesOf(was, place, count);
  const light = (index, share, error) => MeshoptSimplifier.simplifyWithAttributes(index, place, 3, look, 5, [0.4, 0.4, 0.4, 0.2, 0.2], null, Math.max(2, Math.round(index.length / 3 * share)) * 3, error, [])[0];
  // Under a whole coat nobody sees the skin, and no lock of it stands alone against the sky as one on a head does.
  const coat = small.length > COAT, strands = small.map((piece) => { const less = light(piece, coat ? 0.3 : 0.5, coat ? ERROR * 3 : ERROR / 2); return less.length ? less : piece; });
  const fewer = Uint32Array.from([light(body, coat ? SHARE / 2 : SHARE, coat ? ERROR * 2 : ERROR), ...strands].flatMap((part) => [...part])), to = new Map(), kept = [];
  const seen = (i) => { if (!to.has(i)) { to.set(i, kept.length); kept.push(i); } return to.get(i); };
  const next = { near: Uint16Array.from(fewer, seen), far: Uint16Array.from(rest, seen) };
  if (kept.length > 65535) throw new Error('too many corners');
  const packed = new Map(), give = (accessor, bytes, count, stride, mode, round) => {
    const a = doc.accessors[accessor], v = doc.bufferViews[a.bufferView];
    a.count = count;
    v.byteLength = bytes.length;
    const [less, filter] = round?.(new KIND[a.componentType](bytes.buffer), count) ?? [bytes], sent = new Uint8Array(less.buffer, less.byteOffset, less.byteLength);
    Object.assign(v.extensions[PACKED], { count, byteStride: stride, mode, filter });
    packed.set(a.bufferView, mode === 'ATTRIBUTES' ? MeshoptEncoder.encodeVertexBufferLevel(sent, count, stride, 3, 1) : MeshoptEncoder.encodeGltfBuffer(sent, count, stride, mode));
  };
  for (const [name, a] of Object.entries(at)) {
    const { bufferView } = doc.accessors[a], stride = doc.bufferViews[bufferView].extensions[PACKED].byteStride, from = views[bufferView], out = new Uint8Array(kept.length * stride);
    kept.forEach((old, i) => out.set(from.subarray(old * stride, (old + 1) * stride), i * stride));
    give(a, out, kept.length, stride, 'ATTRIBUTES', ROUNDED[name]);
  }
  for (const [primitive, index] of [[near, next.near], [far, next.far]]) give(primitive.indices, new Uint8Array(index.buffer), index.length, 2, 'TRIANGLES');
  const parts = [];
  let end = 0, plain = 0;
  doc.bufferViews.forEach((v, i) => {
    const p = v.extensions?.[PACKED] ?? v, bytes = packed.get(i) ?? bin.subarray(p.byteOffset ?? 0, (p.byteOffset ?? 0) + p.byteLength), pad = -bytes.length & 3;
    Object.assign(p, { byteOffset: end, byteLength: bytes.length });
    if (p !== v) { v.byteOffset = plain; plain += v.byteLength + (-v.byteLength & 3); }
    parts.push(bytes, Buffer.alloc(pad));
    end += bytes.length + pad;
  });
  doc.buffers[0].byteLength = end;
  doc.buffers[1].byteLength = plain;
  const json = Buffer.from(JSON.stringify(doc)), text = Buffer.concat([json, Buffer.alloc(-json.length & 3, 32)]), head = Buffer.alloc(20), mark = Buffer.alloc(8);
  head.write('glTF', 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + text.length + end, 8); head.writeUInt32LE(text.length, 12); head.write('JSON', 16);
  mark.writeUInt32LE(end, 0); mark.write('BIN\0', 4);
  writeFileSync(file, Buffer.concat([head, text, mark, ...parts]));
  console.log(`${basename(file)}: ${was.length / 3} to ${fewer.length / 3} triangles, ${count} to ${kept.length} corners, ${small.length} small pieces, ${all.length >> 10} to ${(28 + text.length + end) >> 10} KB`);
}
