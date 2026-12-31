// pillar.ts: a tall soft column of gold light, seen from far over whatever stands before it: the light that walks on the Lantern Road, and the way home from the Rift.
import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { abs, dot, normalize, normalView, positionLocal, positionView, positionViewDirection, pow, sin, smoothstep, time, uniform, vec3 } from 'three/tsl';

/** Its shape: one metre round its middle and one high, open at both ends. */
export const column = () => new THREE.CylinderGeometry(1, 1, 1, 40, 1, true).translate(0, 0.5, 0);
/** The light itself, on a `column` scaled to its place: brightest where it stands, thinner the higher, soft at its sides, with slow threads in it that rise. */
export function pillar() {
  const strong = uniform(0), up = positionLocal.y, m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false, toneMapped: false });
  const side = pow(abs(dot(normalize(normalView), positionViewDirection)), 2), turn = positionLocal.x.mul(9).add(positionLocal.z.mul(6)), threads = sin(turn.add(up.mul(5)).sub(time.mul(0.9))).mul(sin(turn.mul(1.7).sub(up.mul(9)).add(time.mul(0.6)))).mul(0.22).add(0.78);
  m.colorNode = vec3(1, 0.6, 0.18).mul(side).mul(threads).mul(pow(up.oneMinus(), 1.6)).mul(smoothstep(0.6, 4, positionView.z.negate())).mul(strong);
  return Object.assign(m, { strong });
}
