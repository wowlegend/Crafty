// grounding.ts — whether the player stands on ground (player/footing.ts's isGrounded, which arms the jump, the coyote time
// and the glue; the chaos harness's Player frame reads it too).
//
// THE CONTROLLER'S GROUNDED FLAG COUNTS A WALL. rapier3d-compat 0.19.2's character controller reads grounded from any
// contact whose normal points up by more than 1e-3, a hair short of horizontal, and a capsule within its offset of a
// trimesh wall gets such contacts on some frames. Each one re-armed the jump, so a held Space climbed a sheer face and a
// one-column shaft, and set the fall to the glue's speed, so a fall down a shaft or along a wall slowed to a slide
// (tests/gates/player-wall-ground-gates.test.jsx). So the flag stands only when something walkable bears the capsule:
//  - a contact of the last sweep on a face within the climb angle of up (the collision's normal1 is the hit face's
//    world normal: a floor reads +1), which is how nearly every grounded frame is borne;
//  - or, on a grounded frame whose sweep met no such face, a cast of the capsule straight down from where the sweep left
//    it that meets one within twice the controller's offset. The controller's snap to ground moves the body with no
//    contact: on flat ground 4 of 240 grounded frames at 60 Hz and 13 of 480 at 120 Hz had none (measured 2026-10-31).
// The cast's hit reads its normal the same way up (measured against rapier3d-compat 0.19.2: a floor under the capsule
// gives normal1.y = +1). A frame the controller calls airborne stays airborne: this removes grounds, never adds one.
//
// Cost: on a grounded frame the scan reads the sweep's collisions until one is a floor, nearly always the first.
// rapier3d-compat 0.19.2's computedCollision builds six vectors for each collision it hands back (and a CharacterCollision
// unless given one: the scan hands it the one below); the cast runs only on a grounded frame whose sweep met no floor,
// and its hit object is allocated then.

import type { CharacterCollision, Collider, KinematicCharacterController, QueryFilterFlags, RigidBody, World } from '@dimforge/rapier3d-compat';

/** The steepest face the player walks up (the controller's setMaxSlopeClimbAngle): a face steeper than this is a wall. */
export const MAX_SLOPE_CLIMB_RAD = Math.PI / 4;
/** The steepest bank a swimmer hauls out on. One shore in eight is steeper than a walk (measured round the default seed's
 *  coast and rivers), and would hold whoever fell in there. */
export const HAUL_OUT_RAD = (62 / 180) * Math.PI;
/** How long wet feet keep that grip after the water, or after the last step on such a bank, seconds. */
export const HAUL_OUT_S = 0.6;
const UPRIGHT = { x: 0, y: 0, z: 0, w: 1 } as const;
const DOWN = { x: 0, y: -1, z: 0 } as const;
const _collision = {} as CharacterCollision; // computedCollision's out: Rapier's binding sets its fields

/**
 * Whether the body stands on walkable ground after the controller's last sweep.
 *   kcc       the KinematicCharacterController, after computeColliderMovement
 *   world     the Rapier world
 *   body      the player's kinematic body; nextTranslation() is where the sweep left it
 *   collider  the collider the controller sweeps
 *   filter    the sweep's filterPredicate (the player's own body excluded)
 *   flags     the sweep's filterFlags (Rapier QueryFilterFlags): the debris the sweep passes through is no ground either
 *   steepest  the steepest face that counts, radians
 */
export const supportedGround = (kcc: KinematicCharacterController, world: World, body: RigidBody, collider: Collider, filter?: (c: Collider) => boolean, flags?: QueryFilterFlags, steepest = MAX_SLOPE_CLIMB_RAD): boolean =>
  groundUnder(kcc, world, body, collider, filter, flags, steepest) !== null;

/** The same, answering the collider that bears the body, or null for none (undefined for one removed since the sweep). */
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
  /** Held is to be this many seconds within so many metres. */
  constructor(after = WEDGED_S, within = WEDGED_M) { this.after = after; this.within = within; }
  /** `loose`: nothing bears it this frame and it should be falling. Says whether it is held. */
  held(p: { x: number; y: number; z: number }, dt: number, loose: boolean) {
    const { at } = this;
    if (!loose || Math.hypot(p.x - at.x, p.y - at.y, p.z - at.z) > this.within) { at.x = p.x; at.y = p.y; at.z = p.z; this.for = 0; return false; }
    this.for += dt;
    return this.for >= this.after;
  }
}
