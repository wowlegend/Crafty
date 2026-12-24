// model.ts: the Shadow Dragon's model (scripts/art/sculpt/cast/dragon.py) and its one shared load. The body that draws it and three's
// GLTFLoader are a lazy chunk of their own (Body.tsx), fetched with it.
import dragonUrl from '../render/models/boss-dragon.glb?url';
import { characterModel, loadCharacterModel } from '../render/characterModels.ts';
import { askAgain } from '../utils/askAgain.ts';

export const DRAGON_MODEL_URL = dragonUrl;

const fetchDragon = (url: string) => askAgain(async () => (await import('./Body.tsx')).loadDragon(url));

export const dragonModel = () => characterModel(DRAGON_MODEL_URL);

/** Resolves to null if it did not come. */
export const loadDragonModel = (load = fetchDragon) => loadCharacterModel(DRAGON_MODEL_URL, load);
