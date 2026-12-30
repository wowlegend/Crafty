// underfoot.ts: how far the hero has gone over what they stand on. A ship's deck and a giant's shell take them along, and that is no step of
// theirs: measured in the world, one who stands still on a ship in full sail would sprint on the spot.
import type { RigidBody } from '@dimforge/rapier3d-compat';
import { Quaternion, Vector3, type Vector3Like } from 'three';
import { GameMethods } from '../GameMethods.ts';

const _q = new Quaternion(), _i = new Quaternion(), _o = new Vector3(), _p = new Vector3();

export class Underfoot {
  /** The last step, metres along the world's axes, and how far what carries them turned meanwhile, radians. */
  x = 0;
  z = 0;
  turned = 0;
  /** Something carries them; and where their own steps alone would have brought them since it began to. */
  carried = false;
  readonly walked = new Vector3();
  private on: object | null = null;
  private yaw = 0;
  private readonly local = new Vector3();

  /** `p`: where they stand now; `shell`: the body that carries them, where that is no ship. False on the frame they step on or off: that is no step.
   *  Who says so is the player's own frame, which a load and a rise hold for as long as the land takes to come: the giant may be gone meanwhile. */
  step(p: Vector3Like, shell: RigidBody | null): boolean {
    if (shell && !shell.isValid()) shell = null;
    const ship = GameMethods.ship?.aboard() ? GameMethods.ship : null, on = ship ?? shell, same = on === this.on;
    _q.identity(); _o.set(0, 0, 0);
    if (ship) { _q.copy(ship.turn); _o.copy(ship.hull()); } else if (shell) { _q.copy(shell.rotation()); _o.copy(shell.translation()); }
    _p.copy(p).sub(_o).applyQuaternion(_i.copy(_q).invert());
    const yaw = Math.atan2(2 * (_q.x * _q.z + _q.w * _q.y), 1 - 2 * (_q.x * _q.x + _q.y * _q.y)), turned = yaw - this.yaw;
    _o.copy(_p).sub(this.local).applyQuaternion(_q);
    this.x = same ? _o.x : 0; this.z = same ? _o.z : 0;
    this.turned = same ? Math.atan2(Math.sin(turned), Math.cos(turned)) : 0;
    if (on && same) { this.walked.x += _o.x; this.walked.z += _o.z; } else this.walked.copy(p);
    this.carried = !!on; this.on = on; this.yaw = yaw; this.local.copy(_p);
    return same;
  }
}
