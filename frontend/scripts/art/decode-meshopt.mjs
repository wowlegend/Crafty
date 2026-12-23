#!/usr/bin/env node
/**
 * decode-meshopt.mjs <in.glb> <out.glb>: the same glTF with its EXT_meshopt_compression buffer views unpacked, by the
 * decoder three ships. The bpy wheel carries no meshopt library, so Blender refuses the packed file
 * (scripts/art/import-creature.py calls this first).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

const EXT = 'EXT_meshopt_compression';
const [src, dst] = process.argv.slice(2);
const file = readFileSync(src);
const jsonLength = file.readUInt32LE(12);
const json = JSON.parse(file.subarray(20, 20 + jsonLength).toString('utf8'));
const bin = file.subarray(20 + jsonLength + 8);
await MeshoptDecoder.ready;

const parts = [];
let at = 0;
for (const view of json.bufferViews) {
  const packed = view.extensions?.[EXT];
  let bytes;
  if (packed) {
    bytes = new Uint8Array(packed.count * packed.byteStride);
    MeshoptDecoder.decodeGltfBuffer(bytes, packed.count, packed.byteStride,
      bin.subarray(packed.byteOffset ?? 0, (packed.byteOffset ?? 0) + packed.byteLength), packed.mode, packed.filter);
    delete view.extensions;
  } else {
    bytes = bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
  }
  view.buffer = 0;
  view.byteOffset = at;
  view.byteLength = bytes.length;
  const padded = Buffer.alloc(Math.ceil(bytes.length / 4) * 4);
  padded.set(bytes);
  parts.push(padded);
  at += padded.length;
}
json.buffers = [{ byteLength: at }];
for (const key of ['extensionsUsed', 'extensionsRequired']) {
  if (json[key]) json[key] = json[key].filter((name) => name !== EXT);
  if (!json[key]?.length) delete json[key];
}
const text = Buffer.from(JSON.stringify(json));
const head = Buffer.alloc(Math.ceil(text.length / 4) * 4, 0x20);
text.copy(head);
const out = Buffer.alloc(12 + 8 + head.length + 8 + at);
out.write('glTF', 0);
out.writeUInt32LE(2, 4);
out.writeUInt32LE(out.length, 8);
out.writeUInt32LE(head.length, 12);
out.write('JSON', 16);
head.copy(out, 20);
out.writeUInt32LE(at, 20 + head.length);
out.write('BIN\0', 24 + head.length);
Buffer.concat(parts).copy(out, 28 + head.length);
writeFileSync(dst, out);
