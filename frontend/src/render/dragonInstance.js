// The Shadow Dragon's loaded model as a drawable instance (render/DragonBody.jsx): its loops (idle, walk, glide, flap, hover),
// and its held clips (a tell, a strike, the flinch, the stagger, the death) laid over them at the fight's own time.
import { makeLayers, stepLayers } from './clipLayers.ts';

export const DRAGON_LOOPS = Object.freeze(['idle', 'walk', 'glide', 'flap', 'hover']);
export const DRAGON_HELD = Object.freeze(['windup_bite', 'bite', 'windup_breath', 'breath', 'roar', 'hit', 'stagger', 'death']);
const RATES = { fade: 3, take: 16, give: 7 };

export const makeDragonInstance = (gltf) => makeLayers(gltf, DRAGON_LOOPS, DRAGON_HELD);

/** Advance an instance by `dt` world seconds to `pose` (render/dragonPose.js). A step of no time takes its pose at once. */
export const stepDragonBody = (inst, dt, pose) => stepLayers(inst, dt, pose, RATES);
