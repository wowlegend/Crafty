// placeMaterial.ts: the material the built places wear (the landmarks, the Hearth). Under WebGPU it is
// render/placeNodeMaterial.ts, installed by render/webgpuRenderer.ts before the scene mounts; under WebGL the painted
// colours alone, on a plain lit material.
import * as THREE from 'three';
import { classicColours } from './placeModels.ts';
import type { createPlaceNodeMaterial } from './placeNodeMaterial.ts';
import { seeThrough } from './seeThrough.ts';
import type { hearthFireNodes } from './hearthFireNode.ts';

/** `loose` for a thing of the village that stands elsewhere, with no lamplight baked on it. */
type Variant = NonNullable<Parameters<typeof createPlaceNodeMaterial>[0]>;

let node: typeof createPlaceNodeMaterial | null = null;
export function setPlaceMaterialFactory(make: typeof createPlaceNodeMaterial) { node = make; }

/** The place material for `variant`, and what a geometry goes through before it wears it. */
export function makePlaceMaterial(variant: Variant = {}): { material: THREE.Material; prepare(g: THREE.BufferGeometry): THREE.BufferGeometry } {
  if (node) return { material: node(variant), prepare: (g) => g };
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: variant.side ?? THREE.FrontSide });
  // What gives light (fx.y: lanterns, crystals, marks) is seen in the dark there too.
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 fx; varying float vGlow;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = fx.y;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGlow;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vGlow * 1.6;');
  };
  return { material: variant.opens ? seeThrough(material, true) : material, prepare: classicColours };
}

let fire: typeof hearthFireNodes | null = null;
/** render/hearthFireNode.ts, under WebGPU: { flame(), embers(), smoke() }, each a node material. */
export function setHearthFireFactory(f: typeof hearthFireNodes) { fire = f; }
/** The fire's own materials, or null under WebGL, which has render/hearthFire.ts, and no smoke. */
export const hearthFireMaterials = () => fire;
