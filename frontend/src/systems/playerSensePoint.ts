// Where the mobs measure the player from: the body's steady eye, as the player's loop last sampled it for the stance, so that both read
// one body. Not the rigid body itself: rapier builds an object at every read. Before the first sample the camera stands in.
import type { Point } from '../types/place.ts';
import { stance } from '../game/stanceState.js';
import { mobSensePoint } from '../game/mobSenses.ts';

const _body = { x: 0, y: 0, z: 0 };

/** The point, written into `out` ({x, y, z}), which is returned. */
export function playerSensePoint<P extends Point>(camera: { position: Point }, out: P): P {
  if (stance.bodySeen) {
    _body.x = stance.bodyX;
    _body.y = stance.bodyY;
    _body.z = stance.bodyZ;
    return mobSensePoint(_body, out);
  }
  out.x = camera.position.x;
  out.y = camera.position.y;
  out.z = camera.position.z;
  return out;
}
