// placeMaterial.ts: the material the built places wear (the landmarks, the Hearth). Under WebGPU it is
// render/placeNodeMaterial.js, installed by render/webgpuRenderer.js before the scene mounts; under WebGL the painted
// colours alone, on a plain lit material.
import * as THREE from 'three';
import { classicColours } from './placeModels.ts';

let node = null;
export function setPlaceMaterialFactory(make) { node = make; }

/** The place material for `variant` ({ lamps, loose }; `loose` for a thing of the village that stands elsewhere, with no lamplight baked on it): { material, prepare(geometry) }. */
export function makePlaceMaterial(variant = {}) {
  if (node) return { material: node(variant), prepare: (g) => g };
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: variant.side ?? THREE.FrontSide });
  // What gives light (fx.y: lanterns, crystals, marks) is seen in the dark there too.
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 fx; varying float vGlow;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = fx.y;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGlow;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vGlow * 1.6;');
  };
  return { material, prepare: classicColours };
}

let fire = null;
/** render/hearthFireNode.js, under WebGPU: { flame(), embers(), smoke() }, each a node material. */
export function setHearthFireFactory(f) { fire = f; }
/** The fire's own materials, or null under WebGL, which draws a plain flame and no smoke. */
export const hearthFireMaterials = () => fire;
