// lookbookState.ts: what the game reads of the lookbook (lookbookSeam.ts), the door by which our own scripts pose the shipped
// game for a picture. Everything here is null until a script asks, and the seam itself is fetched on a `?lookbook=1` page
// alone: nothing that players load may import it. The game's loops read these every frame, so they are plain variables.
import type { PerspectiveCamera } from 'three';
import type { Triple } from '../types/place.ts';

/** A camera held by a script; an eye pose (`hands`) keeps the hands. */
export interface CameraPose { position: Triple; lookAt: Triple; fov: number; hands: boolean }
/** The hands held at one point of a blow of the light string, of a cast, or of a charge. */
export type HandHold = { kind: 'swing'; step: 1 | 2 | 3; t: number } | { kind: 'cast'; t: number } | { kind: 'charge'; level: number };
/** What a held dragon can show: rest, each attack's tell partway through its windup, and the stagger. */
export const DRAGON_POSES = ['rest', 'bite', 'fireball', 'roar', 'lava', 'summon', 'staggered'] as const;
export type DragonHold = typeof DRAGON_POSES[number];

let _pose: CameraPose | null = null;
let _handPose: HandHold | null = null;
let _dragonHold: DragonHold | null = null;
const _subs = new Set<() => void>();

/** Whether this page's address carries exactly `lookbook=1`. */
export const parseLookbookParam = (search: string) => new URLSearchParams(search).get('lookbook') === '1';

/** The pose the dragon is held in: it takes no step and starts no attack. */
export const lookbookDragonHold = () => _dragonHold;
/** The pose the camera is pinned to. */
export const lookbookPose = () => _pose;
export const lookbookPinned = () => _pose !== null;
/** For useSyncExternalStore: whether the first-person hands hide. */
export const lookbookHidesHands = () => _pose !== null && !_pose.hands;
/** The pose the hands are held in, in place of their own clock. */
export const lookbookHandPose = () => _handPose;
/** For useSyncExternalStore. */
export const lookbookHandPoseKind = () => _handPose?.kind ?? null;

/** Told of every change of the camera's and the hands' pose; answers with the unsubscribe. */
export function subscribeLookbook(cb: () => void) {
  _subs.add(cb);
  return () => { _subs.delete(cb); };
}

/** Pin `camera` to `pose`. */
export function applyLookbookPose(camera: PerspectiveCamera, pose: CameraPose) {
  camera.position.set(...pose.position);
  camera.up.set(0, 1, 0);
  camera.lookAt(...pose.lookAt);
  camera.fov = pose.fov;
  camera.updateProjectionMatrix();
}

// Written by the seam alone; null hands back.
export function setLookbookPose(pose: CameraPose | null) {
  _pose = pose;
  for (const cb of _subs) cb();
}
export function setLookbookHandPose(handPose: HandHold | null) {
  _handPose = handPose;
  for (const cb of _subs) cb();
}
export function setLookbookDragonHold(pose: DragonHold | null) { _dragonHold = pose; }
