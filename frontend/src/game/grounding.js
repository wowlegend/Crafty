// grounding.js — whether the player stands on ground (Components.jsx's isGrounded, which arms the jump, the coyote time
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

/** The steepest face the player walks up (the controller's setMaxSlopeClimbAngle): a face steeper than this is a wall. */
export const MAX_SLOPE_CLIMB_RAD = Math.PI / 4;
/** The steepest bank a swimmer hauls out on. Two shores in three are steeper than a walk (measured round the default
 *  seed's coast: median 47 degrees, one in a hundred over 60), and the sea held whoever fell in. */
export const HAUL_OUT_RAD = (62 / 180) * Math.PI;
/** How long wet feet keep that grip after the water, or after the last step on such a bank, seconds. */
export const HAUL_OUT_S = 0.6;
const UPRIGHT = Object.freeze({ x: 0, y: 0, z: 0, w: 1 });
const DOWN = Object.freeze({ x: 0, y: -1, z: 0 });
const _collision = {}; // computedCollision's out: Rapier's binding sets its fields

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
export function supportedGround(kcc, world, body, collider, filter = undefined, flags = undefined, steepest = MAX_SLOPE_CLIMB_RAD) {
  // oxlint-disable-next-line crafty/never -- the one place that reads it
  if (!kcc.computedGrounded()) return false;
  const walkableY = Math.cos(steepest);
  for (let i = 0; i < kcc.numComputedCollisions(); i++) {
    const c = kcc.computedCollision(i, _collision);
    if (c && c.normal1.y >= walkableY) return true;
  }
  const hit = world.castShape(body.nextTranslation(), UPRIGHT, DOWN, collider.shape, 0, 2 * kcc.offset(), false, flags, undefined, undefined, body, filter);
  return !!hit && hit.normal1.y >= walkableY;
}
