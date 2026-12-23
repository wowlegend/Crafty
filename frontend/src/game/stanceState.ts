// stanceState.ts — the live combat stance and its stall clocks, without the caps (game/combatStance.js).
//
// The store teleports the body on a save load and must leave the fight behind with it, but it must not load
// combatStance.js: that module imports worldClock.js, which imports the store, so the two would form an import cycle,
// in which a top-level read of the other's exports meets a binding not yet initialised. So the state and the two calls
// the store needs live here, with no roster or store import, and combatStance.js steps the same objects.

import type { RapierRigidBody } from '@react-three/rapier';
import type { Point } from '../types/place.ts';

export interface Stance {
  /** How far the caps are blended in, 0 to 1. */
  w: number;
  engaged: boolean;
  threatId: number | null;
  /** The unit vector from the threat to the player, or 0, 0; and how far off it is. */
  awayX: number;
  awayZ: number;
  gap: number;
  lastEngagedAt: number;
  threatX: number;
  threatZ: number;
  playerX: number;
  playerY: number;
  playerZ: number;
  frame: number;
  atS: number;
  stepS: number;
  /** Where stanceFrame last saw the body, and the real seconds of that frame's step: a body further from it than any mover
   *  covers in that step was teleported (combatStance.ts stanceFrame). */
  bodyX: number;
  bodyY: number;
  bodyZ: number;
  bodyStepS: number;
  bodySeen: boolean;
  /** The stance's own clock (ms), which the calm and the stall clocks read: each frame adds the world clock's advance, at
   *  most the frame's step; and the world clock's reading it last saw, null before the first frame. */
  clockMs: number;
  worldSeenMs: number | null;
}
/** The live stance (combatStance.ts stanceStep documents each field). Never subscribed: read transiently. */
export const stance: Stance = {
  w: 0, engaged: false, threatId: null, awayX: 0, awayZ: 0, gap: 0, lastEngagedAt: -Infinity,
  threatX: 0, threatZ: 0, playerX: 0, playerY: 0, playerZ: 0, frame: 0, atS: 0, stepS: 0,
  bodyX: 0, bodyY: 0, bodyZ: 0, bodyStepS: 0, bodySeen: false,
  clockMs: 0, worldSeenMs: null,
};

/** Where a mob last made progress of its own and when, and the frame it was last seen in (combatStance.ts stanceStep). */
export interface StallAnchor { ax: number; az: number; at: number; seen: number }
export const stallAnchors = new Map<number, StallAnchor>();

/** No weight, no engagement, no threat, no calm carried over, and every stall clock dropped. */
export function resetStance() {
  stance.w = 0; stance.engaged = false; stance.threatId = null; stance.awayX = 0; stance.awayZ = 0; stance.gap = 0;
  stance.lastEngagedAt = -Infinity;
  stallAnchors.clear();
}

/**
 * A save load's teleport (useGameStore loadWorldData): the body is moved, stopped when `stop`, and the stance is reset:
 * the fight it was in is somewhere else now. The void guard and the respawn go back to the spawn through
 * game/spawnPlacement.js returnToSpawn, which resets the stance too.
 */
export function teleportPlayer(rb: Pick<RapierRigidBody, 'setTranslation' | 'setLinvel'>, pos: Point, stop = false) {
  rb.setTranslation(pos, true);
  if (stop) rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
  resetStance();
}
