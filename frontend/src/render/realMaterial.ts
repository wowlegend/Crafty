// A realistic surface as a plain three material, for what mounts its own: the hands and what they hold.
import { MeshStandardMaterial, type MeshStandardMaterialParameters } from 'three';
import { REAL_RIM, rimUniforms, type Rimmed } from './characterStyle.ts';

/** The same surface as a plain material, for what mounts its own (render/handModel.tsx): the maps `like` has, or a bare `color`, and the edge
 *  light's numbers, which render/valueFloor.ts makes a body's own material of. */
export function realMaterial(like: MeshStandardMaterial | null, props: MeshStandardMaterialParameters = {}) {
  const m = new MeshStandardMaterial({ roughness: 1, metalness: like ? 1 : 0, ...props });
  if (like) {
    for (const k of ['map', 'normalMap', 'aoMap', 'roughnessMap', 'metalnessMap'] as const) m[k] = like[k];
    m.normalScale.copy(like.normalScale);
  }
  Object.assign(m.userData, { rim: rimUniforms(REAL_RIM), told: [REAL_RIM.strength, REAL_RIM.told] });
  return m as Rimmed<typeof m>;
}
