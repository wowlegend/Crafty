import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { positionGeometry, vec2, vec3 } from 'three/tsl';
import { fbm } from './grain.ts';

// flungStone.ts: what stones a heavy blow throws up are made of. Each has its own colour from whoever throws it; this breaks that up into pale
// fresh faces, earth in the hollows and a grain, so that one turning past the lens is stone and not a dark die.
export function flungStoneLook(): THREE.Material {
  const m = new MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0 });
  const p = positionGeometry, broad = fbm(vec2(p.x.add(p.y.mul(0.7)), p.z.sub(p.y.mul(0.6))).mul(1.3)), fine = fbm(vec2(p.y.add(p.x.mul(0.4)), p.z.add(p.x.mul(0.8))).mul(5));
  m.colorNode = vec3(1.06, 1, 0.93).mul(broad.mul(1.1).add(0.42)).mul(fine.mul(0.9).add(0.55));
  m.name = 'flung stone';
  return m;
}
