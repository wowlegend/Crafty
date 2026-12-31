// placeWork.ts: what render/place.job.ts does with a place's model, and the page itself where it has no worker.
import { Matrix4 } from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { placeOf, send, type Place, type Sent } from './placeFile.ts';
import { addModel, fireLight, layVillage, mergeVillage, villageLights, type Models } from './villageLaid.ts';
import type { ThingKind } from './villageGeometry.ts';
import { villageGround } from './villageGround.ts';

type Stood = { kind: ThingKind; at: number[] };
const standing = ({ kind, at }: Stood) => ({ kind, matrix: new Matrix4().fromArray(at) });
/** `place`: a file's meshes. `village`: its files by kind, made ready; then `lay`, once it is known where each thing stands.
 *  `waysAt`: where the village's trodden ways ask for the land's height; then `ways`, those heights in the same order. */
export type Ask = { id: number } & ({ type: 'place'; file: ArrayBuffer } | { type: 'village'; files: Record<string, ArrayBuffer>; small: boolean } | { type: 'lay'; things: Stood[]; top: number }
  | { type: 'waysAt' } | { type: 'ways'; heights: Float32Array; things: Stood[]; top: number });
export interface Laid<G> { houses: { kind: ThingKind; geometry: G }[]; about: G; floor: G; far: G; tower: G | null; roofs: G | null }

export const read = async (file: ArrayBuffer) => { await MeshoptDecoder.ready; return placeOf(file, (count, size, source, mode, filter) => MeshoptDecoder.decodeGltfBufferAsync(count, size, source, mode, filter)); };
let village: Promise<Models> = Promise.resolve({});

export async function work(ask: Ask): Promise<Partial<Record<string, Sent>> | Laid<Sent> | Sent | Float32Array | null> {
  if (ask.type === 'place') return Object.fromEntries(Object.entries(await read(ask.file)).map(([name, g]) => [name, send(g!)]));
  if (ask.type === 'village') {
    village = Promise.all(Object.entries(ask.files).map(async ([kind, file]) => [kind, await read(file).catch((err: unknown): Place => { console.warn(`[hub] ${kind} did not load`, err); return {}; })] as const)).then((all) => {
      const models: Models = {};
      for (const [kind, parts] of all) addModel(models, kind, parts, ask.small);
      return models;
    });
    await village;
    return null;
  }
  if (ask.type === 'waysAt') {
    const at: number[] = [];
    villageGround((x, z) => { at.push(x, z); return 0; });
    return new Float32Array(at);
  }
  if (ask.type === 'ways') {
    let i = 0;
    return send(mergeVillage(villageGround(() => ask.heights[i++]!), villageLights(ask.things.map(standing)), fireLight(ask.top)));
  }
  const models = await village;
  village = Promise.resolve({});
  const { houses, about, floor, far, tower, roofs } = layVillage(models, ask.things.map(standing), ask.top);
  return { houses: houses.map(({ kind, geometry }) => ({ kind, geometry: send(geometry) })), about: send(about), floor: send(floor), far: send(far), tower: tower && send(tower), roofs: roofs && send(roofs) };
}
