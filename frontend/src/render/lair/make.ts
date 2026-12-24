// make.ts — everything of the lair that is worked out ahead of time: three seconds' work, done off the page (lair.worker.ts).
import { crown, heart } from './crown.ts';
import { bones, chains, snags, type Skin } from './remains.ts';
import type { Pile } from './shards.ts';
import { flakes, floor, veins, type Picture } from './fields.ts';

export interface Glass { position: Float32Array; normal: Int8Array; facet: Float32Array; vein: Float32Array }
export interface Shape { position: Float32Array; normal: Float32Array; color: Float32Array; index: Uint32Array }
export interface Lair { bones: Shape; chains: Shape; snags: Shape; glass: Glass; heart: Glass; veins: Picture; flakes: Picture; split: Picture; plates: Picture }
const packed = (s: Skin): Shape => ({ position: new Float32Array(s.position), normal: new Float32Array(s.normal), color: new Float32Array(s.color), index: new Uint32Array(s.index) });
function cutGlass(p: Pile): Glass {
  const normal = new Int8Array((p.normal.length / 3) * 4);
  p.normal.forEach((v, i) => { normal[Math.floor(i / 3) * 4 + (i % 3)] = Math.round(v * 127); });
  return { position: new Float32Array(p.position), normal, facet: new Float32Array(p.facet), vein: new Float32Array(p.vein) };
}
export const make = (): Lair => ({ glass: cutGlass(crown()), heart: cutGlass(heart()), bones: packed(bones()), chains: packed(chains()), snags: packed(snags()), veins: veins(), flakes: flakes(), ...floor() });
