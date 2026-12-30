// stanceState.ts: the live stance and its reset, apart from game/combatStance.ts, which imports the world clock and so the store: the store
// itself needs these two, and would close a ring.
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
  /** Where the last frame saw the body, and that frame's step. */
  bodyX: number;
  bodyY: number;
  bodyZ: number;
  bodyStepS: number;
  bodySeen: boolean;
  /** The fight's own clock (ms), and what the world's read when it was last moved. */
  clockMs: number;
  worldSeenMs: number | null;
}
/** The live stance: read it in a frame, never subscribe. */
export const stance: Stance = {
  w: 0, engaged: false, threatId: null, awayX: 0, awayZ: 0, gap: 0, lastEngagedAt: -Infinity,
  threatX: 0, threatZ: 0,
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

/** A save load puts the body somewhere else; the fight it was in stays behind. */
export function teleportPlayer(rb: Pick<RapierRigidBody, 'setTranslation'>, pos: Point) {
  rb.setTranslation(pos, true);
  resetStance();
}
