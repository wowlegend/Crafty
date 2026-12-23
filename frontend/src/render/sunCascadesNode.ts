import { CSMShadowNode } from 'three/addons/csm/CSMShadowNode.js';
import { cascadeData, type LiveSplits, type ShadowStand } from './sunCascades.ts';
import type { DirectionalLight, Light, Object3D } from 'three';
import { fitShadowBias, softenSunShadow } from './sunShadowFilter.ts';

/** CSMShadowNode, with each cascade's step off the surface cut to its own texel whenever the cascades are fitted. */
class SunCascades extends CSMShadowNode {
  override _updateShadowBounds() {
    super._updateShadowBounds();
    for (const { shadow } of this.lights) if (shadow) fitShadowBias(shadow);
  }
}

/** The sun's cascades under WebGPU (render/sunCascades.js): three r187's CSMShadowNode over the light, its splits read
 *  through `live`, blended across each split and faded out at the reach. The node takes the light's shadow and then reads
 *  the light for its place alone, so it is given `stand`, which holds still between the shadow's turns (shadowAim.js). */
export function makeSunCascades(light: DirectionalLight, live: LiveSplits, stand: ShadowStand) {
  const node = new SunCascades(light, cascadeData(live));
  if (light.shadow) softenSunShadow(light.shadow);
  node.light = stand as Object3D as Light;
  node.fade = true;
  return node;
}
