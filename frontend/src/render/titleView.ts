// titleView.js: the title's camera. Until a game has begun the world is filmed from a slow arc over the player's own spot
// (a new world's Hearth, or where they left off) toward the nearest standing shrine; pressing Play brings the camera down
// to the player's eyes.
//
// It never touches the player's camera, it borrows it: `titleViewBegin` gives the player loop its own camera back before
// it runs and `titleViewEnd` puts the title's over it for the draw, so everything the loop keeps in the camera (where it
// looks, its speed's field of view) is as if the title were not there. Module state, read each frame (Game-Loop
// Isolation); Components.jsx calls both.
import * as THREE from 'three';
import type { Flat, Point } from '../types/place.ts';
import { getInput } from '../input/inputState.ts';
import { useGameStore } from '../store/useGameStore';
import { isCaptureMode } from '../devtest/captureMode.ts';
import { lookbookPose } from './lookbookState.js';
import { registerTestHook } from '../devtest/testBridge.js';
import { applyLook } from '../input/touchMath.js';
import { surfaceBlockAt } from '../world/climate.js';
import { nearestLandmark } from '../world/shrines.js';

/** The arc: how far back and up from the player, how far to each side it sways (radians) and how long a sway takes. */
export const ARC = { back: 16, up: 7.4, sway: 0.22, seconds: 70, fov: 46, clear: 3.4 } as const;
/** Seconds the camera takes to come down to the player's eyes. */
export const DESCENT_S = 1.7;
/** A machine whose frames take longer than this cannot show the way down: it cuts to the player's eyes. */
const TOO_SLOW_S = 0.4;

const own = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), fov: 75 };
const shot = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), fov: ARC.fov };
const aim = new THREE.Vector3();
const eye = new THREE.PerspectiveCamera();
const drawn = new THREE.Euler(), turned = new THREE.Euler(), look = new THREE.Euler();
let borrowed = false;
let weight = 0;
let clock = 0;
let place: (Flat & { bearing: number }) | null = null;

/** PURE. Whether the title films this frame: the player is at it (MenuSystem), no one is playing, no harness holds the camera. */
export const titleFilms = ({ atTitle, active, capture, posed }: { atTitle: boolean; active: boolean; capture: boolean; posed: boolean }) => !!atTitle && !active && !capture && !posed;

/** PURE. 0 to 1 with a soft start and a softer landing. */
export const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);

/** PURE. The arc's camera at `t` seconds over `at` ({x, y, z}: the player's eye), facing `bearing` (radians, atan2(dx, dz)
 *  of what it looks toward). `ground(x, z)` is the land's height; `aspect` moves the player's spot off the title's list:
 *  right of the middle on a wide screen, in the middle on a tall one. */
export function arcPose(t: number, at: Point, bearing: number, ground: (x: number, z: number) => number, aspect: number, out = { position: new THREE.Vector3(), target: new THREE.Vector3() }) {
  const a = bearing + Math.sin((t / ARC.seconds) * Math.PI * 2) * ARC.sway;
  const x = at.x - Math.sin(a) * ARC.back, z = at.z - Math.cos(a) * ARC.back;
  out.position.set(x, Math.max(at.y + ARC.up - 1.6, ground(x, z) + ARC.clear), z);
  const side = aspect > 1 ? 4.2 * Math.min(1, aspect - 1) : 0;
  // Left of the player as the camera sees them, so they stand right of the middle.
  out.target.set(at.x + Math.cos(a) * side + Math.sin(a) * 6, at.y + (aspect > 1 ? 0.7 : 1.6), at.z - Math.sin(a) * side + Math.cos(a) * 6);
  return out;
}

const arc = { position: new THREE.Vector3(), target: aim };
const ground = (x: number, z: number) => surfaceBlockAt(Math.round(x), Math.round(z)).surfaceY + 1;

/** Before the player loop: hand it back the camera it left, turned by what the mouse or thumb has turned since. They turn
 *  the camera they find, which between frames is the title's: on the way down their look was thrown away. */
export function titleViewBegin(of: THREE.Camera) {
  if (!borrowed) return;
  borrowed = false;
  const camera = of as THREE.PerspectiveCamera; // the game has no other
  turned.setFromQuaternion(camera.quaternion, 'YXZ');
  const yaw = turned.y - drawn.y, pitch = turned.x - drawn.x;
  if (yaw || pitch) {
    look.setFromQuaternion(own.quaternion, 'YXZ');
    const to = applyLook(look.y + yaw, look.x + pitch, 0, 0);
    own.quaternion.setFromEuler(look.set(to.pitch, to.yaw, look.z, 'YXZ'));
  }
  camera.position.copy(own.position);
  camera.quaternion.copy(own.quaternion);
  if (camera.fov !== own.fov) { camera.fov = own.fov; camera.updateProjectionMatrix(); }
}

/** After it: film the title, or the way down from it. `body` is the player's translation. */
export function titleViewEnd(of: THREE.Camera, body: Point | null | undefined, delta: number) {
  const camera = of as THREE.PerspectiveCamera;
  const s = useGameStore.getState();
  const calm = s.reducedMotion; // the player's switch, or their system's (App.jsx)
  const films = titleFilms({ atTitle: s.atTitle, active: getInput().active, capture: isCaptureMode(), posed: !!lookbookPose() });
  if (films) weight = 1;
  else if (weight > 0) {
    // Only a game that began comes down; a harness that opens the gate itself gets the player's camera at once.
    weight = s.gameStarted && delta < TOO_SLOW_S && !calm && !isCaptureMode() && !lookbookPose() ? Math.max(0, weight - Math.min(delta, 0.1) / DESCENT_S) : 0;
  }
  if (weight === 0) { place = null; return; }
  if (!body || !(body.y > -50)) return;
  if (!calm) clock += Math.min(delta, 0.1); // asked for less motion, the shot stands where it is
  if (!place || Math.hypot(place.x - body.x, place.z - body.z) > 3) {
    const mark = nearestLandmark(body.x, body.z);
    place = { x: body.x, z: body.z, bearing: mark ? Math.atan2(mark.worldX - body.x, mark.worldZ - body.z) : 0 };
  }
  // The land's own height, not the body's: until its ground is built the body hangs in the sky.
  const y = Math.min(body.y, Math.max(ground(body.x, body.z), 0) + 6);
  arcPose(clock, { x: body.x, y, z: body.z }, place.bearing, ground, camera.aspect, arc);
  eye.position.copy(arc.position);
  eye.lookAt(aim);
  own.position.copy(camera.position); own.quaternion.copy(camera.quaternion); own.fov = camera.fov;
  borrowed = true;
  const k = ease(weight);
  shot.position.lerpVectors(own.position, eye.position, k);
  shot.quaternion.slerpQuaternions(own.quaternion, eye.quaternion, k);
  camera.position.copy(shot.position);
  camera.quaternion.copy(shot.quaternion);
  drawn.setFromQuaternion(camera.quaternion, 'YXZ');
  camera.fov = own.fov + (ARC.fov * (camera.aspect < 1 ? 1.35 : 1) - own.fov) * k;
  camera.updateProjectionMatrix();
}

/** Whether the title's camera, or its way down, is over the player's: the hands stay out of it, and a click has no aim. */
export const titleViewOn = () => weight > 0.02;
// A spec that reads or turns the view waits for the way down to end.
if (import.meta.env.DEV) registerTestHook('titleViewOn', titleViewOn);
