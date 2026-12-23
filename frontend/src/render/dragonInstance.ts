// The Shadow Dragon's loaded model as a drawable instance (render/DragonBody.jsx): its loops (idle, walk, glide, flap, hover),
// and its held clips (a tell, a strike, the flinch, the stagger, the death) laid over them at the fight's own time.
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { makeLayers, stepLayers, type Layers } from './clipLayers.ts';
import type { DragonPose } from './dragonPose.ts';

export const DRAGON_LOOPS = ['idle', 'walk', 'glide', 'flap', 'hover'] as const;
export type DragonLoop = typeof DRAGON_LOOPS[number];
export const DRAGON_HELD = ['windup_bite', 'bite', 'windup_breath', 'breath', 'roar', 'hit', 'stagger', 'death'] as const;
export type DragonHeld = typeof DRAGON_HELD[number];
const RATES = { fade: 3, take: 16, give: 7 };

export const makeDragonInstance = (gltf: GLTF) => makeLayers(gltf, DRAGON_LOOPS, DRAGON_HELD);

/** Advance an instance by `dt` world seconds to `pose` (render/dragonPose.js). A step of no time takes its pose at once. */
export const stepDragonBody = (inst: Layers, dt: number, pose: DragonPose) => stepLayers(inst, dt, pose, RATES);
