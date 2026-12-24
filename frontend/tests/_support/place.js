// The models of places as the game's worker reads them (src/render/placeWork.ts), from the repository's own files.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { read } from '../../src/render/placeWork.ts';
import { addModel, layVillage } from '../../src/render/villageLaid.ts';
import { villageThings } from '../../src/render/villageGeometry.ts';
import { BUILDING_MODEL_URLS } from '../../src/render/HubModels.tsx';

/** A model's meshes: `building-lodge`, `landmark-owl`. */
export function placeModel(name) {
  const b = readFileSync(resolve(process.cwd(), `src/render/models/${name}.glb`)), own = new ArrayBuffer(b.length); // jsdom's own kind of buffer
  new Uint8Array(own).set(b);
  return read(own);
}
/** The village laid on that ground. */
export async function laidVillage(ground, top) {
  const models = {};
  for (const kind of Object.keys(BUILDING_MODEL_URLS)) if (kind !== 'chest') addModel(models, kind, await placeModel(`building-${kind}`), false);
  return layVillage(models, villageThings(ground, top), top);
}
