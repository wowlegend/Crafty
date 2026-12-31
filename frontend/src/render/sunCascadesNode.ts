import { CSMShadowNode } from 'three/addons/csm/CSMShadowNode.js';
import { CASCADE_FOV_DEG, cascadeData, type ShadowStand } from './sunCascades.ts';
import type { DirectionalLight, Light, Object3D, PerspectiveCamera } from 'three';
import type { Node, NodeBuilder } from 'three/webgpu';
import { fitShadowBias } from './sunShadowFilter.ts';
import { islebackShadeNode } from './islebackShade.ts';

/** three sizes the cascades to the camera's view only when it is told to: these also follow the window's shape. Each
 *  cascade's step off the surface is cut to its own texel whenever they are fitted. */
class SunCascades extends CSMShadowNode {
  aspect = 0;

  get view() { return this.camera as PerspectiveCamera; }

  /** And what swims far over all the cascades throws its own shadow, near and far. */
  override setup(builder: NodeBuilder) {
    return (super.setup(builder) as unknown as Node<'vec4'>).mul(islebackShadeNode());
  }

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

/** The cascades in force, for what reads their maps besides the surfaces they fall on (airLight.ts). */
export const sunMaps: { node: SunCascades | null } = { node: null };

/** The sun's cascades (render/sunCascades.ts): three r187's CSMShadowNode over the light, its splits read
 *  through `live`, blended across each split and faded out at the reach. The node takes the light's shadow and then reads
 *  the light for its place alone, so it is given `stand`, which holds still between the shadow's turns (shadowAim.ts). */
export function makeSunCascades(light: DirectionalLight, splits: readonly number[], stand: ShadowStand) {
  const node = new SunCascades(light, cascadeData(splits));
  node.light = stand as Object3D as Light;
  node.fade = true;
  sunMaps.node = node;
  return node;
}
