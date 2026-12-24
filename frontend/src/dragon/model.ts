// The Shadow Dragon's authored model (render/models/boss-dragon.glb, scripts/art/sculpt/cast/dragon.py): the file, imported as
// a URL so the build hashes it under assets/ and the offline copy precaches it, and its one shared load. The body that
// draws it and three's GLTFLoader are a lazy chunk (dragon/Body.tsx), fetched with the model. Until then
// only its eyes are in the dark (Dragon.tsx), which asks again for one that did not come.
import dragonUrl from '../render/models/boss-dragon.glb?url';
import { characterModel, loadCharacterModel } from '../render/characterModels.ts';
import { askAgain } from '../utils/askAgain.ts';

export const DRAGON_MODEL_URL = dragonUrl;

const fetchDragon = (url: string) => askAgain(async () => (await import('./Body.tsx')).loadDragon(url));

/** The loaded dragon, `{ gltf, Body }`, or null while it loads or after it failed. */
export const dragonModel = () => characterModel(DRAGON_MODEL_URL);

/** Load the dragon once for the session. Resolves to the model, or to null if it did not come. */
export const loadDragonModel = (load = fetchDragon) => loadCharacterModel(DRAGON_MODEL_URL, load);
