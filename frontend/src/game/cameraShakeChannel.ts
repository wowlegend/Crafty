import { addTrauma, traumaFromWeight, decayTrauma } from './trauma.ts';

// cameraShakeChannel.ts: how hard the camera shakes now. It changes every frame, so it is not in the store: `triggerCameraShake` there adds to it
// and the player's view reads it.

let _trauma = 0;
let _dirX = 0;
let _dirZ = 0;

/** `weight` is how hard the hit was, 0.4 for a spell that missed to 1.8 for the dragon's roar. Without a direction the last one stands. */
export function addShake(weight = 1.0, dirX?: number, dirZ = 0) {
  _trauma = addTrauma(_trauma, traumaFromWeight(weight));
  if (dirX !== undefined) {
    _dirX = dirX;
    _dirZ = dirZ;
  }
}

/** One frame on. */
export function decayShake(dt: number) {
  _trauma = decayTrauma(_trauma, dt);
}

/** 0 to 1. */
export function shakeTrauma(): number {
  return _trauma;
}

/** Which way it throws the view, x and z. */
export function shakeDir(): [x: number, z: number] {
  return [_dirX, _dirZ];
}

/** For the tests: still again. */
export function _resetShake() {
  _trauma = 0;
  _dirX = 0;
  _dirZ = 0;
}
