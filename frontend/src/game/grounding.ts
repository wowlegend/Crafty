// grounding.ts: whether the player stands on ground, which is what lets them jump. Rapier's own flag also counts a wall the body only touches, and a held
// jump climbed any cliff by it. So it stands only when something walkable bears the body: a face of the last sweep no steeper than the player
// climbs, or, since the snap to the ground moves the body with no contact, one just below it. A body the controller calls airborne stays so.

import type { CharacterCollision, Collider, KinematicCharacterController, QueryFilterFlags, RigidBody, World } from '@dimforge/rapier3d-compat';

/** The steepest face the player walks up: a steeper one is a wall. */
export const MAX_SLOPE_CLIMB_RAD = Math.PI / 4;
/** The steepest bank a swimmer hauls out on: one shore in eight is steeper than a walk, and would hold whoever fell in there. */
export const HAUL_OUT_RAD = (62 / 180) * Math.PI;
/** How long wet feet keep that grip after the water, or after the last step on such a bank, seconds. */
export const HAUL_OUT_S = 0.6;
const UPRIGHT = { x: 0, y: 0, z: 0, w: 1 } as const;
const DOWN = { x: 0, y: -1, z: 0 } as const;
const _collision = {} as CharacterCollision; // computedCollision's out: Rapier's binding sets its fields

/** What bears the body after the controller's last sweep of `collider`: null for nothing, undefined for something removed since. `filter` and
 *  `flags` are the sweep's own; `steepest` is in radians. */

export function groundUnder(kcc: KinematicCharacterController, world: World, body: RigidBody, collider: Collider, filter?: (c: Collider) => boolean, flags?: QueryFilterFlags, steepest = MAX_SLOPE_CLIMB_RAD): Collider | null | undefined {
  // oxlint-disable-next-line crafty/never -- the one place that reads it
  if (!kcc.computedGrounded()) return null;
  const walkableY = Math.cos(steepest);
  for (let i = 0; i < kcc.numComputedCollisions(); i++) {
    const c = kcc.computedCollision(i, _collision);
    if (c && c.normal1.y >= walkableY) return c.collider ?? undefined;
  }
  const hit = world.castShape(body.nextTranslation(), UPRIGHT, DOWN, collider.shape, 0, 2 * kcc.offset(), false, flags, undefined, undefined, body, filter);
  return hit && hit.normal1.y >= walkableY ? hit.collider : null;
}

const WEDGED_S = 0.25, WEDGED_M = 0.02;
/** A body held up by no floor and falling nowhere: jammed between two walls closer together than it is wide, such as a barrel and
 *  a house. Nothing bears it, so it would never walk or jump again; to be held is to stand. */
export class Wedge {
  private at = { x: 0, y: 0, z: 0 };
  private for = 0;
  private readonly after: number;
  private readonly within: number;
  /** Held is this many seconds within so many metres. */
  constructor(after = WEDGED_S, within = WEDGED_M) { this.after = after; this.within = within; }
  /** `loose`: nothing bears it this frame and it should be falling. Says whether it is held. */
  held(p: { x: number; y: number; z: number }, dt: number, loose: boolean) {
    const { at } = this;
    if (!loose || Math.hypot(p.x - at.x, p.y - at.y, p.z - at.z) > this.within) { at.x = p.x; at.y = p.y; at.z = p.z; this.for = 0; return false; }
    this.for += dt;
    return this.for >= this.after;
  }
}
