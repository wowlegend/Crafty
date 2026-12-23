// The bodies and the recorded moves that ship, for a test that needs no browser and no graphics card.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Object3D } from 'three';
import { readMotion } from '../../src/motion/pack.ts';

const read = (at) => { const b = readFileSync(new URL(`../../src/${at}`, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };

/** The moves of the pack `name`. */
export function movesOf(name) { const b = gunzipSync(new Uint8Array(read(`motion/packs/${name}.bin`))); return readMotion(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); }

/** The bones of a model, as three would build them. */
export function skeleton(at) {
  const glb = read(at), doc = JSON.parse(new TextDecoder().decode(new Uint8Array(glb, 20, new DataView(glb).getUint32(12, true))));
  const nodes = doc.nodes.map((n) => { const o = new Object3D(); o.name = n.name ?? ''; o.position.set(...(n.translation ?? [0, 0, 0])); return o; });
  doc.nodes.forEach((n, i) => n.children?.forEach((c) => nodes[i].add(nodes[c])));
  const root = new Object3D();
  for (const n of nodes) if (!n.parent) root.add(n);
  return root;
}
