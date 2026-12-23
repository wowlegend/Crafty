import { CSMShadowNode } from 'three/addons/csm/CSMShadowNode.js';
import { CASCADE_FOV_DEG, cascadeData, type LiveSplits, type ShadowStand } from './sunCascades.ts';
import type { DirectionalLight, Light, Object3D, PerspectiveCamera } from 'three';
import { fitShadowBias, softenSunShadow } from './sunShadowFilter.ts';

/** three sizes the cascades to the camera's view only when it is told to: these also follow the window's shape. Each
 *  cascade's step off the surface is cut to its own texel whenever they are fitted. */
class SunCascades extends CSMShadowNode {
  aspect = 0;

  get view() { return this.camera as PerspectiveCamera; }

  override _updateShadowBounds() {
    super._updateShadowBounds();
    for (const { shadow } of this.lights) if (shadow) fitShadowBias(shadow);
  }

  override updateFrustums() {
    const camera = this.view;
    if (!camera) return;
    const { fov } = camera;
    camera.fov = CASCADE_FOV_DEG;
    super.updateFrustums(); // reads the projection it makes from the camera
    camera.fov = fov;
    camera.updateProjectionMatrix();
    this.aspect = camera.aspect;
  }

  override updateBefore(frame: Parameters<CSMShadowNode['updateBefore']>[0]) {
    if (this.view.aspect !== this.aspect) {
      this.updateFrustums();
      for (const l of this.lights) if (l.shadow) l.shadow.needsUpdate = true;
    }
    return super.updateBefore(frame);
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
