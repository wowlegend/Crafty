#!/usr/bin/env node
/**
 * Takes moves that nobody plays out of a model or a pack of moves that is made already, and touches nothing else in it: neither can be made again
 * without Blender or the recordings. What makes the file (sculpt/build.py carried, motion/moves/) is to leave them out from then on.
 *
 *   node scripts/art/drop-clips.mjs <model.glb | pack.bin> [clip ...]     with no clip named, a model loses them all
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';

const [file, ...names] = process.argv.slice(2), was = readFileSync(file), made = file.endsWith('.glb') ? model(was) : pack(was);
writeFileSync(file, made);
console.log(`${file}: ${was.length} to ${made.length} bytes`);

function gone(has) {
  const none = names.filter((n) => !has.includes(n));
  if (none.length) throw new Error(`${file} has no ${none.join(', ')}`);
  return new Set(names.length ? names : has);
}

/** glTF: a clip's keys lie each in a stretch of the file of its own, squeezed or not, so whole stretches go and the others are copied. */
function model(b) {
  const long = b.readUInt32LE(12), doc = JSON.parse(b.subarray(20, 20 + long)), bin = b.subarray(28 + long);
  const out = gone((doc.animations ?? []).map((a) => a.name));
  doc.animations = doc.animations.filter((a) => !out.has(a.name));
  if (!doc.animations.length) delete doc.animations;
  /** Every place that names an accessor, and a stretch. */
  const places = (list, key) => (list ?? []).filter((o) => o?.[key] !== undefined).map((o) => [o, key]);
  const accessors = () => [
    ...doc.meshes.flatMap((m) => m.primitives).flatMap((p) => [...places([p], 'indices'), ...[p.attributes, ...(p.targets ?? [])].flatMap((a) => Object.keys(a).map((k) => [a, k]))]),
    ...places(doc.skins, 'inverseBindMatrices'), ...(doc.animations ?? []).flatMap((a) => a.samplers).flatMap((s) => [[s, 'input'], [s, 'output']]),
  ];
  const views = () => [...places(doc.accessors, 'bufferView'), ...places(doc.images, 'bufferView')];
  if (doc.accessors.some((a) => a.sparse)) throw new Error('a sparse accessor is not known here');
  const keep = (list, uses) => {
    const used = new Set(uses.map(([o, k]) => o[k])), now = new Map();
    const left = list.filter((_, i) => used.has(i) && now.set(i, now.size));
    for (const [o, k] of uses) o[k] = now.get(o[k]);
    return left;
  };
  doc.accessors = keep(doc.accessors, accessors());
  doc.bufferViews = keep(doc.bufferViews, views());
  const parts = [];
  let at = 0;
  for (const v of doc.bufferViews) {
    const lies = v.extensions?.EXT_meshopt_compression ?? v;
    if (lies.buffer !== 0) throw new Error('a stretch outside the file');
    const from = lies.byteOffset ?? 0, bytes = bin.subarray(from, from + lies.byteLength), pad = -bytes.length & 3;
    lies.byteOffset = at;
    parts.push(bytes, Buffer.alloc(pad));
    at += bytes.length + pad;
  }
  doc.buffers[0].byteLength = at;
  const text = Buffer.from(JSON.stringify(doc)), json = Buffer.concat([text, Buffer.alloc(-text.length & 3, ' ')]);
  const word = (...n) => { const w = Buffer.alloc(n.length * 4); n.forEach((v, i) => w.writeUInt32LE(v, i * 4)); return w; };
  return Buffer.concat([word(0x46546c67, 2, 28 + json.length + at, json.length, 0x4e4f534a), json, word(at, 0x004e4942), ...parts]);
}

/** motion/pack.py: the clips lie one after another behind the head that says where. */
function pack(b) {
  const raw = gunzipSync(b), long = raw.readUInt32LE(0), head = JSON.parse(raw.subarray(4, 4 + long)), bin = raw.subarray(4 + long), J = head.joints.length;
  const out = gone(Object.keys(head.clips)), parts = [];
  let at = 0;
  for (const [name, c] of Object.entries(head.clips)) {
    if (out.has(name)) { delete head.clips[name]; continue; }
    const tops = c.still.length + (J - c.still.length) * c.n, size = tops + 2 * (tops * 3 + c.n * 3);
    parts.push(bin.subarray(c.at, c.at + size));
    c.at = at;
    at += size;
  }
  const text = Buffer.from(JSON.stringify(head)), size = Buffer.alloc(4);
  size.writeUInt32LE(text.length);
  const zip = gzipSync(Buffer.concat([size, text, ...parts]), { level: 9 });
  zip[9] = 255; // as Python writes it: made on no system in particular
  return zip;
}
