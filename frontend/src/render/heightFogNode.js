import { clamp, mix, fog, reference, renderGroup, positionWorld, positionView } from 'three/tsl';
import { FOG_SEA_LEVEL, FOG_HEIGHT_FALLOFF, FOG_RESIDUAL } from './heightFog.js';

/** The height term: 1 at and below FOG_SEA_LEVEL, easing to FOG_RESIDUAL by FOG_SEA_LEVEL + FOG_HEIGHT_FALLOFF. */
export function heightFogMulNode(worldY) {
  return mix(1, FOG_RESIDUAL, clamp(worldY.sub(FOG_SEA_LEVEL).div(FOG_HEIGHT_FALLOFF), 0, 1));
}

/** FogExp2's factor at view depth `depth`, times the height term at `worldY`: the patched GLSL fog_fragment's sum. */
export function heightFogFactorNode(density, depth, worldY) {
  return density.mul(density, depth, depth).negate().exp().oneMinus().mul(heightFogMulNode(worldY));
}

/**
 * The scene fog node for a THREE.FogExp2. three's WebGPU renderer would build `sceneFog` as plain distance fog
 * (NodeManager.updateFog, three r187), which fogs every height as hard as the valley floor and washes far ranges out to
 * the fog colour. Colour and density are read from `sceneFog` once per render, as three's own fog node reads them, so the mood
 * that writes them each frame drives this one too.
 */
export function createHeightFogNode(sceneFog) {
  const color = reference('color', 'color', sceneFog).setGroup(renderGroup);
  const density = reference('density', 'float', sceneFog).setGroup(renderGroup);
  return fog(color, heightFogFactorNode(density, positionView.z.negate(), positionWorld.y));
}
