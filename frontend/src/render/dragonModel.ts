// The Shadow Dragon's authored model (render/models/boss-dragon.glb, scripts/art/sculpt/cast/dragon.py): the file, imported as
// a URL so the build hashes it under assets/ and the offline copy precaches it, and its one shared load. The body that
// draws it and three's GLTFLoader are a lazy chunk (render/DragonBody.jsx), fetched with the model. If it
// fails to load, BossEntity draws the box dragon.
import dragonUrl from './models/boss-dragon.glb?url';
import { characterModel, loadCharacterModel } from './characterModels.ts';

export const DRAGON_MODEL_URL = dragonUrl;

async function fetchDragon(url: string) {
  const { loadDragon } = await import('./DragonBody.jsx');
  return loadDragon(url);
}

/** The loaded dragon, `{ gltf, Body }`, or null while it loads or after it failed. */
export const dragonModel = () => characterModel(DRAGON_MODEL_URL);

/** Load the dragon once for the session. Resolves to the model, or to null if it failed (the box stays). */
export const loadDragonModel = (load = fetchDragon) => loadCharacterModel(DRAGON_MODEL_URL, load);
