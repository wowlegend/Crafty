// playerEye.ts: the hero's own eye, which is where the player aims, digs and is found, wherever the picture is taken from. Seen from behind
// (fight/fightView.ts) the camera stands three metres back while a frame is drawn; what means the player and not the picture asks here.
import { PerspectiveCamera } from 'three';

const eye = new PerspectiveCamera(75, 1, 0.05, 1000);
eye.rotation.order = 'YXZ';
let away = false;

/** The camera, or the hero's eye while the camera stands off it. */
export const eyeOf = <C extends object>(camera: C): C => (away ? eye as unknown as C : camera);

/** The Player's loop says where the eye is, before the view steps back. */
export function eyeIs(camera: PerspectiveCamera) {
  eye.position.copy(camera.position);
  eye.quaternion.copy(camera.quaternion);
  eye.fov = camera.fov; eye.aspect = camera.aspect;
  eye.updateMatrixWorld();
}
/** The view steps back from the eye, or is in it again. */
export function standsOff(on: boolean) { away = on; }
