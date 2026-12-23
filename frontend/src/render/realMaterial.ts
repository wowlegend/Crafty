// A realistic surface as a plain three material, for what mounts its own: the hands and what they hold.
import { MeshStandardMaterial, type MeshStandardMaterialParameters } from 'three';
import { installRim, REAL_RIM } from './characterStyle.ts';

/** The same surface as a plain material, for what mounts its own (render/handModel.jsx): the maps `like` has, or a bare
 *  `color`; the scene's own sky on it, with the edge light, so render/valueFloorNode.js can make its node twin. */
export function realMaterial(like: MeshStandardMaterial | null, props: MeshStandardMaterialParameters = {}) {
  const m = new MeshStandardMaterial({ roughness: 1, metalness: like ? 1 : 0, ...props });
  if (like) {
    for (const k of ['map', 'normalMap', 'aoMap', 'roughnessMap', 'metalnessMap'] as const) m[k] = like[k];
    m.normalScale.copy(like.normalScale);
  }
  const rimmed = installRim(m, REAL_RIM);
  m.customProgramCacheKey = () => 'mobRealRim';
  return rimmed;
}
