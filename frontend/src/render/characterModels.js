// Authored character bodies (storybook-voxel V2): rigged, animated glTF models built in the repo by
// scripts/art/build-character.py (Blender 5.3 as a Python module), drawn by render/CharacterBody.jsx in place of the box
// body: the four hub NPCs, and the Bonepicker, the Husk, the Ember Husk, the Moss Brute, the Duskhound, the Ox and the Boar among the mobs. Each file is imported as a URL, so the build hashes it under
// assets/ and the offline copy precaches it. A character with no model, or whose model failed to load, keeps the box.
// This module is all of it that loads at boot: which character draws which model, and the shared load. The body, its
// animation and three's GLTFLoader are one lazy chunk (render/CharacterBody.jsx), fetched with the first model.
import smithUrl from './models/hub-smith.glb?url';
import merchantUrl from './models/hub-merchant.glb?url';
import guideUrl from './models/hub-guide.glb?url';
import healerUrl from './models/hub-healer.glb?url';
import bonepickerUrl from './models/mob-bonepicker.glb?url';
import emberhuskUrl from './models/mob-emberhusk.glb?url';
import oxUrl from './models/mob-ox.glb?url';
import boarUrl from './models/mob-boar.glb?url';
import duskhoundUrl from './models/mob-duskhound.glb?url';
import huskUrl from './models/mob-husk.glb?url';
import mossbruteUrl from './models/mob-mossbrute.glb?url';

/** The model of each hub NPC role (world/npcSpawn.js HUB_NPCS) that has one. */
export const HUB_NPC_MODEL_URLS = Object.freeze({
  smith: smithUrl, merchant: merchantUrl, guide: guideUrl, healer: healerUrl,
});

/** The model of each mob type (game/mobTypes.js MOB_TYPES) that has one. */
export const MOB_MODEL_URLS = Object.freeze({
  skeleton: bonepickerUrl, zombie: huskUrl, emberhusk: emberhuskUrl, moss_brute: mossbruteUrl, duskhound: duskhoundUrl,
  cow: oxUrl, pig: boarUrl,
});

/**
 * The model URL for a mob entity, or null for the box: a hub NPC by its role, a wild mob by its type. A bound ally keeps
 * the box, whose colour carries the bind's jade re-tint (Components.jsx); so does a hybrid, whose body size and gait are
 * its own (game/hybrids.js gives every hybrid a body size; a gait alone is a mob type's own, as the Duskhound's is).
 */
export function characterModelUrl(entity) {
  if (!entity) return null;
  if (entity.isNPC) return HUB_NPC_MODEL_URLS[entity.role] || null;
  if (entity.isAlly || entity.bodySize) return null;
  return MOB_MODEL_URLS[entity.type] || null;
}

const cache = new Map();

async function fetchModel(url) {
  const { loadCharacter } = await import('./CharacterBody.jsx');
  return loadCharacter(url);
}

/**
 * The loaded model at `url`, `{ gltf, Body }` (the glTF and the component that draws it), or null while it loads or
 * after it failed.
 */
export function characterModel(url) {
  return cache.get(url)?.model ?? null;
}

/**
 * Load the model at `url` once for the session; every character drawing it shares the load. Resolves to the model,
 * or to null if it failed (a warning, and the box body stays: the failure is not retried, so it cannot fetch every frame).
 */
export function loadCharacterModel(url, load = fetchModel) {
  let entry = cache.get(url);
  if (!entry) {
    entry = { model: null };
    entry.promise = Promise.resolve()
      .then(() => load(url))
      .then((model) => (entry.model = model))
      .catch((err) => {
        console.warn(`[character] ${url} did not load; the box body stays`, err);
        return null;
      });
    cache.set(url, entry);
  }
  return entry.promise;
}

/** @internal Tests only: forget every load. */
export function _resetCharacterModels() {
  cache.clear();
}
