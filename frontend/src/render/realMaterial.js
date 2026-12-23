// A realistic surface as a plain three material, for what mounts its own: the hands and what they hold.
import { MeshStandardMaterial } from 'three';
import { installRim, REAL_RIM } from './characterStyle.js';
import { skyLight } from './skyLight.js';

/** The same surface as a plain material, for what mounts its own (render/handModel.jsx): the maps `like` has, or a bare
 *  `color`; with the edge light, so render/valueFloorNode.js can make its node twin. */
export function realMaterial(like, props = {}) {
  const m = new MeshStandardMaterial({ roughness: 1, metalness: like ? 1 : 0, envMap: skyLight(), ...props });
  if (like) {
    for (const k of ['map', 'normalMap', 'aoMap', 'roughnessMap', 'metalnessMap']) m[k] = like[k];
    m.normalScale.copy(like.normalScale);
  }
  installRim(m, REAL_RIM);
  m.customProgramCacheKey = () => 'mobRealRim';
  return m;
}
