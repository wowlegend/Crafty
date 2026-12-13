// The hub NPCs' authored bodies (storybook-voxel V2): rigged, animated glTF models built in the repo by
// scripts/art/build-hub-npc.py (Blender 5.3 as a Python module), drawn by render/HubNpcBody.jsx in place of the box
// villager. The file is imported as a URL, so the build hashes it under assets/ and the offline copy precaches it.
// A role with no model, or a model that failed to load, keeps the box body.
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import smithUrl from './models/hub-smith.glb?url';
import merchantUrl from './models/hub-merchant.glb?url';
import guideUrl from './models/hub-guide.glb?url';
import healerUrl from './models/hub-healer.glb?url';

/** The model of each hub NPC role (world/npcSpawn.js HUB_NPCS) that has one. */
export const HUB_NPC_MODEL_URLS = Object.freeze({
  smith: smithUrl, merchant: merchantUrl, guide: guideUrl, healer: healerUrl,
});

/** The model URL for a mob entity, or null: only a hub NPC whose role has a model draws one. */
export function hubNpcModelUrl(entity) {
  return (entity && entity.isNPC && HUB_NPC_MODEL_URLS[entity.role]) || null;
}

// The walk clip's stride is authored for this ground speed: two steps a second of about 0.65 m each (the legs swing 26
// degrees either way from a 0.75 m hip). A slower or faster walk plays the clip slower or faster, so the feet keep pace
// with the ground; the patrol's 0.5 m/s (game/npcRoutine.js) plays it at about 0.4.
export const WALK_MPS = 1.3;
// Below this ground speed, in m/s, the body stands.
export const WALK_FROM_MPS = 0.15;
// How fast the walk fades in and out, a second: about a quarter second either way.
const BLEND_RATE = 4;

const cache = new Map();

async function fetchModel(url) {
  const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
  return new GLTFLoader().loadAsync(url);
}

/** The loaded model at `url`, or null while it loads or after it failed. */
export function hubNpcModel(url) {
  return cache.get(url)?.gltf ?? null;
}

/**
 * Load the model at `url` once for the session; every NPC drawing it shares the load. Resolves to the glTF, or to null
 * if it failed (a warning, and the box body stays: the failure is not retried, so it cannot fetch every frame).
 */
export function loadHubNpcModel(url, load = fetchModel) {
  let entry = cache.get(url);
  if (!entry) {
    entry = { gltf: null };
    entry.promise = Promise.resolve()
      .then(() => load(url))
      .then((gltf) => (entry.gltf = gltf))
      .catch((err) => {
        console.warn(`[hub-npc] ${url} did not load; the box body stays`, err);
        return null;
      });
    cache.set(url, entry);
  }
  return entry.promise;
}

/** @internal Tests only: forget every load. */
export function _resetHubNpcModels() {
  cache.clear();
}

/**
 * One drawable copy of a loaded model: its own bones and skinned meshes (SkeletonUtils.clone, so two NPCs never share a
 * pose), an AnimationMixer on them, and the idle and walk clips playing, the walk at weight 0. `meshes` lists each
 * skinned mesh with whether it wears the ink outline: the body does, its face paint (a mesh named `*-face`) does not.
 */
export function makeHubNpcInstance(gltf) {
  const root = cloneSkinned(gltf.scene);
  const meshes = [];
  root.traverse((o) => { if (o.isSkinnedMesh) meshes.push({ mesh: o, outline: !/-face$/.test(o.name) }); });
  if (!meshes.some((m) => m.outline)) throw new Error('hub NPC model has no skinned body');
  const mixer = new THREE.AnimationMixer(root);
  const clip = (name) => gltf.animations.find((a) => a.name === name) || null;
  const idle = clip('idle') && mixer.clipAction(clip('idle'));
  const walk = clip('walk') && mixer.clipAction(clip('walk'));
  if (idle) idle.play();
  if (walk) { walk.play(); walk.setEffectiveWeight(0); }
  return { root, meshes, mixer, idle, walk, walkWeight: 0 };
}

/**
 * Advance an instance by `dt` world seconds while its body moves over the ground at `mps` metres a second: the walk
 * fades in when it moves and out when it stands, at the rate its stride matches. Allocates nothing.
 */
export function stepHubNpc(inst, dt, mps) {
  const moving = mps > WALK_FROM_MPS;
  const target = moving ? 1 : 0;
  const k = Math.min(1, dt * BLEND_RATE);
  inst.walkWeight += (target - inst.walkWeight) * k;
  if (Math.abs(inst.walkWeight - target) < 1e-3) inst.walkWeight = target;
  if (inst.walk) {
    inst.walk.setEffectiveWeight(inst.walkWeight);
    inst.walk.setEffectiveTimeScale(moving ? Math.min(2.5, Math.max(0.3, mps / WALK_MPS)) : 1);
  }
  if (inst.idle) inst.idle.setEffectiveWeight(1 - inst.walkWeight);
  inst.mixer.update(dt);
}
