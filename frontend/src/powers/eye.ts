// eye.ts: where the player stands and looks this frame, written by PowersRig before anything is cast.
import * as THREE from 'three';
import { EYE_HEIGHT_M } from '../combat/swingOrigin.ts';
import { castPoint, fightLook } from '../fight/fightView.ts';
import { eyeOf } from '../render/playerEye.ts';
import type { Point } from '../types/place.ts';

export const eye = { at: new THREE.Vector3(), dir: new THREE.Vector3(0, 0, -1), hand: new THREE.Vector3() };
const _side = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
/** `body`: the middle of the player's own. */
export function readEye(seen: THREE.Camera, body: Point | null) {
  const camera = eyeOf(seen); // the hero's, wherever the picture is taken from
  camera.getWorldPosition(eye.at);
  camera.getWorldDirection(eye.dir);
  // A beast is always seen from behind, by a camera that is not laid over the eye but is all there is of it: the eye is where its line passes the body.
  if (fightLook.staged && body) eye.at.addScaledVector(eye.dir, Math.max(0, (body.x - eye.at.x) * eye.dir.x + (body.y + EYE_HEIGHT_M - eye.at.y) * eye.dir.y + (body.z - eye.at.z) * eye.dir.z));
  _side.crossVectors(eye.dir, UP).normalize();
  eye.hand.copy(eye.at).addScaledVector(eye.dir, 0.7).addScaledVector(_side, -0.34).addScaledVector(UP, -0.26);
  castPoint('L', eye.hand);
}
