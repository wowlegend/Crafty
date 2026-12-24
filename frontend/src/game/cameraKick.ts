// cameraKick.ts: the view thrown by what the hero does and by what is done to them: a push that runs down in about a fifth of a second.
import type { Point, Triple } from '../types/place.ts';

const KICK_DECAY = 14;

/** Right, up and ahead, in metres: a blow recoils, a cast leans in, a landing dips. Being hit is the greatest: it is done to the player. */
export const KICK_PROFILES: Readonly<Record<'melee' | 'cast' | 'land' | 'hurt', Triple>> = {
  melee: [0, -0.07, -0.09],
  cast: [0, 0.03, 0.10],
  land: [0, -0.12, 0],
  hurt: [0, -0.10, -0.14],
};

/** The kick of a hit that came from `angle` on the screen (game/damageDirection.ts): away from the blow, or straight back when nobody knows. */
export function hurtKick(angle: number | null | undefined): Triple {
  const [, down, back] = KICK_PROFILES.hurt;
  if (typeof angle !== 'number') return KICK_PROFILES.hurt;
  return [Math.sin(angle) * back, down, Math.cos(angle) * back];
}

/** A kick as the camera sees it, turned into the world by the camera's flat heading; one that looks straight down keeps only its height. */
export function localToWorldKick(fwdX: number, fwdZ: number, [lx, ly, lz]: Triple): Triple {
  const len = Math.hypot(fwdX, fwdZ);
  if (len < 1e-6) return [0, ly, 0];
  const fx = fwdX / len, fz = fwdZ / len;
  const rx = -fz, rz = fx; // right = flatForward x worldUp = (-fz, 0, fx)
  return [rx * lx + fx * lz, ly, rz * lx + fz * lz];
}

export function makeKick(): Point { return { x: 0, y: 0, z: 0 }; }

/** Adds to whatever is still running down. */
export function addKick(k: Point, [dx, dy, dz]: Triple) { k.x += dx; k.y += dy; k.z += dz; }

/** One frame on: what is left of it, and where the view is. */
export function stepKick(k: Point, delta: number): Point {
  const f = Math.exp(-KICK_DECAY * delta);
  k.x *= f; k.y *= f; k.z *= f;
  if (Math.abs(k.x) < 1e-4) k.x = 0;
  if (Math.abs(k.y) < 1e-4) k.y = 0;
  if (Math.abs(k.z) < 1e-4) k.z = 0;
  return { x: k.x, y: k.y, z: k.z };
}
