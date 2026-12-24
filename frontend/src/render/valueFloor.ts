import {
  type Node, type NodeBuilder, type NodeMaterial, MeshToonNodeMaterial, MeshStandardNodeMaterial, MeshPhysicalNodeMaterial, MeshLambertNodeMaterial, MeshPhongNodeMaterial,
} from 'three/webgpu';
import type { Material } from 'three';
import { MobRealNodeMaterial } from './mobNodeMaterials.ts';
import { materialReference, vec4, max, diffuseColor } from 'three/tsl';

/**
 * THE VALUE FLOOR: a lit surface never falls below this share of its own albedo, so the gauntlets read at midnight. Lit
 * light above the floor is untouched, so the day's shading is the world's, and so is the shade by day: the sky puts about
 * 0.3 of an albedo there, a moonless hall a tenth.
 */
export const HAND_VALUE_FLOOR = 0.13;

type NodeClass = new (...args: any[]) => NodeMaterial;
const NODE_CLASS: Readonly<Partial<Record<string, NodeClass>>> = {
  MeshToonMaterial: MeshToonNodeMaterial,
  MeshStandardMaterial: MeshStandardNodeMaterial,
  MeshPhysicalMaterial: MeshPhysicalNodeMaterial,
  MeshLambertMaterial: MeshLambertNodeMaterial,
  MeshPhongMaterial: MeshPhongNodeMaterial,
};

const floored = new Map<NodeClass, NodeClass>();
/**
 * The node class `Base` with the floor on its output: `max(light, albedo * floor)`, then fog. One subclass per base.
 * three shares one program among materials whose cache keys match, and a node made in setupOutput is not in that key:
 * the floor is read through a material reference, which three points at the drawn material before each draw, and the
 * key carries the floor, so no plain material of the base draws with this program, nor a floored one with a plain one's.
 */
function flooredClass(Base: NodeClass): NodeClass {
  let made = floored.get(Base);
  if (!made) {
    floored.set(Base, made = class extends Base {
      override customProgramCacheKey() {
        return `${super.customProgramCacheKey()}|valueFloor`;
      }

      override setupOutput(builder: NodeBuilder, outputNode: Node) {
        const out = outputNode as Node<'vec4'>, floor = materialReference('userData.valueFloor.value', 'float') as unknown as Node<'float'>;
        const light = max(out.rgb, diffuseColor.rgb.mul(floor));
        return super.setupOutput(builder, vec4(light, out.a));
      }
    });
  }
  return made;
}

/**
 * A node material made from the plain lit `material` (toon, standard, physical, lambert or phong), as three's own
 * conversion makes it (NodeLibrary.fromMaterial: every enumerable property copied), with the value floor on its light.
 * Use the one it returns. Its floor is `userData.valueFloor.value`, live.
 */
export function installValueFloor<M extends Material>(material: M, floor = HAND_VALUE_FLOOR): M {
  // A material with the edge light and flash (characterStyle.ts withRim) keeps them: they are that class's own nodes.
  const Base = material.userData.rim ? MobRealNodeMaterial : NODE_CLASS[material.type];
  if (!Base) throw new Error(`installValueFloor: no light to floor on ${material.type}`);
  const node = new (flooredClass(Base))();
  const from = material as unknown as Record<string, unknown>, to = node as unknown as Record<string, unknown>;
  for (const key in from) {
    if (key === 'type' || key === 'uuid' || key === 'onBeforeCompile' || key === 'customProgramCacheKey') continue;
    to[key] = from[key];
  }
  node.userData = { ...material.userData, valueFloor: { value: floor } };
  return node as unknown as M; // it carries every field of the one it was made from
}
