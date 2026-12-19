import { CSMShadowNode } from 'three/addons/csm/CSMShadowNode.js';
import { cascadeData } from './sunCascades.js';

/** The sun's cascades under WebGPU (render/sunCascades.js): three r187's CSMShadowNode over the light, its splits read
 *  through `live`, blended across each split and faded out at the reach. */
export function makeSunCascades(light, live) {
  const node = new CSMShadowNode(light, cascadeData(live));
  node.fade = true;
  return node;
}
