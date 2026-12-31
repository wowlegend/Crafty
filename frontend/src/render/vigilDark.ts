// vigilDark.ts: the dark round a fire that is held (game/vigil.ts): whatever stands past the reach of its light is black, near or far, but for the few metres
// about whoever has gone in. It is part of the scene's air (heightFogNode.ts) in such a world alone: in any other no material has a line of it.
import { float, length, max, mix, smoothstep, uniform, vec2, vec3 } from 'three/tsl';
import type { Float, Vec3 } from '../types/nodes.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { HEARTH_BRAZIER } from '../world/homeAnchor.ts';

/** How far from the fire the light reaches as it is drawn, metres (vigil/scene.tsx eases it), and whether this player has a star by them. */
export const dark = { r: 46, star: false };
/** What is left to see out there. */
export const PITCH = [0.0045, 0.004, 0.0085] as const;
/** The light ends over so many metres. */
const EDGE_M = 9;

const reach = uniform(46).onRenderUpdate(() => dark.r) as unknown as Float, own = uniform(1).onRenderUpdate(() => (dark.star ? 2.6 : 1)) as unknown as Float;
export const isDarkWorld = () => useGameStore.getState().vigil !== null;

/** `rgb` at `point` as the eye at `eye` has it. */
export function intoDark(rgb: Vec3, point: Vec3, eye: Vec3): Vec3 {
  const fire = vec2(HEARTH_BRAZIER.x, HEARTH_BRAZIER.z), out = length(point.xz.sub(fire)), eyeOut = smoothstep(reach.sub(4), reach.add(6), length(eye.xz.sub(fire)));
  const past = smoothstep(reach, reach.add(EDGE_M), out), away = length(point.sub(eye));
  // Who stands in it sees what is right before them.
  const near = smoothstep(float(3).mul(own), float(12).mul(own), away);
  return mix(rgb, vec3(...PITCH), past.mul(mix(float(1), max(near, 0.35), eyeOut)).mul(0.985)) as unknown as Vec3;
}
/** The mountains that stand past all land: out of the dark's own colour. */
export const farInDark = (rgb: Vec3): Vec3 => mix(rgb, vec3(...PITCH).mul(2.5), smoothstep(5000, 900, reach).mul(0.96)) as unknown as Vec3;
