// pointerLook.ts: the mouse turns the view while the page holds it, whichever element the lock is on, by the same maths as a finger (touchMath.ts).
import type { Camera } from 'three';
import { applyLook } from './touchMath.ts';

/** One move of the mouse, in pixels. */
export function applyMouseLook(camera: Pick<Camera, 'rotation'>, movementX: number, movementY: number, sensitivity = 1) {
  const { yaw, pitch } = applyLook(camera.rotation.y, camera.rotation.x, movementX || 0, movementY || 0, sensitivity);
  camera.rotation.order = 'YXZ';
  camera.rotation.y = yaw;
  camera.rotation.x = pitch;
}

/** Turn `camera` with the mouse for as long as it is held. Returns what ends it. */
export function attachPointerLook({ camera, getSensitivity }: { camera: Pick<Camera, 'rotation'>; getSensitivity: () => number }): () => void {
  const onMove = (e: MouseEvent) => { if (document.pointerLockElement) applyMouseLook(camera, e.movementX, e.movementY, getSensitivity()); };
  document.addEventListener('mousemove', onMove);
  return () => document.removeEventListener('mousemove', onMove);
}
