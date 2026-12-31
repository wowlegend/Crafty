// crowd.ts: a long weapon where there is no room for it, through the player's own eyes: under a cottage's eaves, against a wall, at a trunk. Its point
// would be in the wood. So the hand comes back to this side of what is there, and the blade is turned along it, as far as it takes and no further.
import { Quaternion, Vector3, Vector4 } from 'three';
import type { Point } from '../types/place.ts';
import type { Feel } from './scrape.ts';

/** How far off what is there the hand and the point stay, metres; and the most that a wrist gives, radians. */
const HAND_M = 0.14, POINT_M = 0.05, MOST = 1.5;
const _to = new Vector3(), _hand = new Vector3(), _way = new Vector3(), _out = new Vector3(), _side = new Vector3(), _back = new Vector3(), _met = new Vector4(), _was = new Vector4();
const _turn = new Quaternion(), NONE = new Quaternion(), _line = [0, 0, 0, 0, 0, 0];

export class Crowd {
  /** What the hand is moved by and turned by now, in the world. */
  readonly back = new Vector3();
  readonly turn = new Quaternion();
  /** Which way along a corner it has gone. */
  private side = 0;
  /** Whether either is anything to speak of. */
  get gives() { return this.turn.w < 0.99999 || this.back.lengthSq() > 1e-7; }

  /** One frame. `eye`, `hand` and `way` (of length 1, along the blade) as they would be with room enough; `long`: the blade beyond the hand. `free`: a
   *  blow is on its way, and goes on through whatever it meets, or nothing is held. */
  step(feel: Feel | null, eye: Point, hand: Point, way: Point, long: number, free: boolean, dt: number) {
    _back.set(0, 0, 0); _turn.identity();
    if (feel && !free) {
      _hand.copy(hand); _way.copy(way);
      const near = this.meets(feel, eye, _to.subVectors(_hand, eye as Vector3).setLength(_hand.distanceTo(eye as Vector3) + HAND_M * 2).add(eye as Vector3));
      if (near) { _out.copy(near.out as Vector3); _back.copy(_out).multiplyScalar(Math.max(0, HAND_M - _to.copy(_hand).sub(near.at as Vector3).dot(_out))); _hand.add(_back); }
      const first = this.lies(feel, long, null), second = first && this.lies(feel, long, _was.copy(first));
      // Out of the one and into the other, as under the eaves of a wall: along the corner where they meet, the way it leaned already.
      if (first && second) {
        const c = _was.w, g = second.x * _was.x + second.y * _was.y + second.z * _was.z, whole = 1 - g * g;
        _side.set(_was.y * second.z - _was.z * second.y, _was.z * second.x - _was.x * second.z, _was.x * second.y - _was.y * second.x);
        if (whole > 0.02) {
          const lean = _side.normalize().dot(way as Vector3);
          if (Math.abs(lean) > 0.1 || !this.side) this.side = lean < 0 ? -1 : 1;
          const p = (c - g * second.w) / whole, q = (second.w - g * c) / whole;
          _way.set(_was.x * p + second.x * q, _was.y * p + second.y * q, _was.z * p + second.z * q);
          _way.addScaledVector(_side, this.side * Math.sqrt(Math.max(0, 1 - _way.lengthSq()))).normalize();
        }
      } else if (!first) this.side = 0;
      _turn.setFromUnitVectors(_to.copy(way as Vector3), _way);
      const far = 2 * Math.acos(Math.min(1, Math.abs(_turn.w)));
      if (far > MOST) _turn.slerp(NONE, 1 - MOST / far);
    }
    const k = 1 - Math.exp(-dt * (free ? 34 : 16));
    this.back.lerp(_back, k); this.turn.slerp(_turn, k);
  }

  /** Turns `_way` along what the blade meets from `_hand`, by the shortest way round; answers which way is out of it, and how steeply `_way` may go against
   *  that. `but`: what it was turned along already. */
  private lies(feel: Feel, long: number, but: Vector4 | null): Vector4 | null {
    const met = this.meets(feel, _hand, _to.copy(_hand).addScaledVector(_way, long));
    if (!met || (but && met.out.x * but.x + met.out.y * but.y + met.out.z * but.z > 0.99)) return null;
    _out.copy(met.out as Vector3);
    const room = _to.copy(_hand).sub(met.at as Vector3).dot(_out), may = Math.max(-0.98, Math.min(0.98, (POINT_M - room) / long)), now = _way.dot(_out);
    if (may > now && _side.crossVectors(_way, _out).lengthSq() > 1e-6) _way.applyAxisAngle(_side.normalize(), Math.asin(may) - Math.asin(Math.max(-1, now)));
    return _met.set(_out.x, _out.y, _out.z, may);
  }

  private meets(feel: Feel, a: Point, b: Point) {
    _line[0] = a.x; _line[1] = a.y; _line[2] = a.z; _line[3] = b.x; _line[4] = b.y; _line[5] = b.z;
    return feel(_line);
  }
}
