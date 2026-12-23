// eye.ts: where the player stands and looks this frame, written by PowersRig before anything is cast.
import * as THREE from 'three';

export const eye = { at: new THREE.Vector3(), dir: new THREE.Vector3(0, 0, -1), hand: new THREE.Vector3() };
const _side = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
export function readEye(camera: THREE.Camera) {
  camera.getWorldPosition(eye.at);
  camera.getWorldDirection(eye.dir);
  _side.crossVectors(eye.dir, UP).normalize();
  eye.hand.copy(eye.at).addScaledVector(eye.dir, 0.7).addScaledVector(_side, -0.34).addScaledVector(UP, -0.26);
}
