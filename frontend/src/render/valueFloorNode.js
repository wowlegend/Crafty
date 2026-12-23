import {
  MeshToonNodeMaterial, MeshStandardNodeMaterial, MeshPhysicalNodeMaterial, MeshLambertNodeMaterial, MeshPhongNodeMaterial,
} from 'three/webgpu';
import { MobRealNodeMaterial } from './mobToonNodeMaterial.js';
import { materialReference, vec4, max, diffuseColor } from 'three/tsl';

// The hands' value floor for three's WebGPURenderer (`?renderer=webgpu`; docs/superpowers/plans/
// 2026-12-01-webgpu-renderer-plan.md, step 2). That renderer does not run onBeforeCompile, so valueFloor.js's GLSL line
// is written here again as a node, on the light before fog, where the GLSL put it before opaque_fragment. Only the
// WebGPU path imports this module (render/webgpuRenderer.js), so three's node build stays out of the boot bundle.

const NODE_CLASS = {
  MeshToonMaterial: MeshToonNodeMaterial,
  MeshStandardMaterial: MeshStandardNodeMaterial,
  MeshPhysicalMaterial: MeshPhysicalNodeMaterial,
  MeshLambertMaterial: MeshLambertNodeMaterial,
  MeshPhongMaterial: MeshPhongNodeMaterial,
};

const floored = new Map();
/**
 * The node class `Base` with the floor on its output: `max(light, albedo * floor)`, then fog. One subclass per base.
 * three shares one program among materials whose cache keys match, and a node made in setupOutput is not in that key:
 * the floor is read through a material reference, which three points at the drawn material before each draw, and the
 * key carries the floor, so no plain material of the base draws with this program, nor a floored one with a plain one's.
 */
function flooredClass(Base) {
  if (!floored.has(Base)) {
    floored.set(Base, class extends Base {
      customProgramCacheKey() {
        return `${super.customProgramCacheKey()}|valueFloor`;
      }

      setupOutput(builder, outputNode) {
        const light = max(outputNode.rgb, diffuseColor.rgb.mul(materialReference('userData.valueFloor.value', 'float')));
        return super.setupOutput(builder, vec4(light, outputNode.a));
      }
    });
  }
  return floored.get(Base);
}

/**
 * A node material made from the classic lit `material` (toon, standard, physical, lambert or phong), as three's own
 * conversion makes it (NodeLibrary.fromMaterial: every enumerable property copied), with the value floor on its light.
 * Its floor is `userData.valueFloor.value`, live, as the classic one's.
 */
export function installValueFloorNode(material, floor) {
  // A material with the edge light and flash (characterStyle.js installRim) keeps them: they are its twin's own nodes.
  const Base = material.userData.rim ? MobRealNodeMaterial : NODE_CLASS[material.type];
  if (!Base) throw new Error(`installValueFloorNode: no node twin for ${material.type}`);
  const node = new (flooredClass(Base))();
  for (const key in material) {
    if (key === 'type' || key === 'uuid' || key === 'onBeforeCompile' || key === 'customProgramCacheKey') continue;
    node[key] = material[key];
  }
  node.userData = { ...material.userData, valueFloor: { value: floor } };
  return node;
}
