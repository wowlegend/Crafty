// The hands' value floor (render/viewmodel.js), apart from the viewmodel so render/webgpuRenderer.js can install its
// node twin without pulling the viewmodel's passes into its chunk.
import type { Material } from 'three';

/**
 * THE VALUE FLOOR: a lit surface never falls below this share of its own albedo, so the gauntlets read at midnight. Lit
 * light above the floor is untouched, so the day's shading is the world's, and so is the shade by day: the sky puts about
 * 0.3 of an albedo there, a moonless hall a tenth.
 */
export const HAND_VALUE_FLOOR = 0.13;
const VALUE_FLOOR_GLSL = 'outgoingLight = max( outgoingLight, diffuseColor.rgb * uValueFloor );';

/** Patch `material` (a three lit material whose fragment declares `outgoingLight` before `opaque_fragment`, as toon,
 *  lambert, phong and standard do) with the floor. Keeps any earlier onBeforeCompile and keys its program apart. */
function installValueFloorGlsl(material: Material, floor: number): Material {
  material.userData.valueFloor = { value: floor };
  const prev = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    prev.call(material, shader, renderer);
    shader.uniforms.uValueFloor = material.userData.valueFloor;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uValueFloor;')
      .replace('#include <opaque_fragment>', `${VALUE_FLOOR_GLSL}\n#include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => `valueFloor|${prevKey}`;
  return material;
}

// WebGPURenderer does not run onBeforeCompile: render/webgpuRenderer.js installs the node twin
// (render/valueFloorNode.js), which returns a node material in the classic one's place.
let install = installValueFloorGlsl;
export function setValueFloorInstaller(fn: typeof install) { install = fn; }
/** @internal No game code calls it; only its tests do, to see what render/webgpuRenderer.js installed. */
export const valueFloorInstaller = () => install;

/** `material` with the value floor, from whichever installer is set. Use the material it returns: under the WebGPU
 *  renderer that is a node material made from this one. Its floor is `userData.valueFloor.value`, live. */
export function installValueFloor<M extends Material>(material: M, floor = HAND_VALUE_FLOOR): M {
  return install(material, floor) as M; // the node twin carries every field of the one it was made from
}
