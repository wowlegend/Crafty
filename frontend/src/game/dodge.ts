// dodge.ts: the dodge as numbers: which way, how fast, how long nothing can touch the player.

import type { Flat } from '../types/place.ts';

/** The four ways the player may be pressing; and where a stick is held, right and ahead, which says it more finely. */
export interface MoveKeys { moveF?: boolean; moveB?: boolean; moveL?: boolean; moveR?: boolean; stick?: { x: number; y: number } | null }

/** How far ahead and to the right they ask to go. Keys say it in eight ways, a stick in every way and at every pace. */
export function asked({ moveF = false, moveB = false, moveL = false, moveR = false, stick = null }: MoveKeys): { f: number; s: number } {
  return stick ? { f: stick.y, s: stick.x } : { f: (moveF ? 1 : 0) - (moveB ? 1 : 0), s: (moveR ? 1 : 0) - (moveL ? 1 : 0) };
}

// Metres a second, from its start to its end, and the same in every form: a way out must be one that can be counted on.
const DODGE_SPEED_FAST = 28;
const DODGE_SPEED_SLOW = 10;

/** Ahead and to the right on the ground, from where the camera looks; one that looks straight up or down is taken to look along -z. */
export function planarBasis(camDirX: number, camDirZ: number) {
  let fx = camDirX, fz = camDirZ;
  const len2 = fx * fx + fz * fz;
  if (len2 < 0.001) { fx = 0; fz = -1; }
  else { const inv = 1 / Math.sqrt(len2); fx *= inv; fz *= inv; }
  return { fwdX: fx, fwdZ: fz, sideX: -fz, sideZ: fx };
}

/** Which way: as the keys or the stick say, and ahead when they say nothing. */
export function dodgeDirection(camDirX: number, camDirZ: number, keys: MoveKeys = {}): Flat {
  const b = planarBasis(camDirX, camDirZ), { f, s } = asked(keys);
  const x = b.fwdX * f + b.sideX * s;
  const z = b.fwdZ * f + b.sideZ * s;
  const len2 = x * x + z * z;
  if (len2 < 0.001) return { x: b.fwdX, z: b.fwdZ }; // no input -> forward
  const inv = 1 / Math.sqrt(len2);
  return { x: x * inv, z: z * inv };
}

/** By how far on it is, 0 to 1. */
export function dodgeSpeed(progress: number): number {
  const p = progress < 0 ? 0 : progress > 1 ? 1 : progress;
  return DODGE_SPEED_FAST + (DODGE_SPEED_SLOW - DODGE_SPEED_FAST) * p;
}

/** Nothing can touch the player in its first moments. */
export function isDodgeInvincible(isActive: boolean, timeElapsed: number, iframeDuration: number): boolean {
  return isActive && timeElapsed <= iframeDuration;
}
