// dancesAlong.ts: a creature near somebody who dances dances too: up on every beat, a lean to one side and the other, and once in eight beats all the way round.
import type { Object3D } from 'three';
import { beatMs, dancerBy, hops } from '../game/dances.ts';

const NEAR_M = 9;
export interface Along { up: number; lean: number; turn: number; /** How far it is in it, 0 to 1. */ w: number }

/** After `body` was put where it stands this frame, `delta` seconds of the page's clock on. */
export function dancesAlong(body: Object3D, a: Along, at: { x: number; z: number }, delta: number) {
  const now = performance.now(), by = dancerBy(at.x, at.z, NEAR_M, now);
  a.w = Math.max(0, Math.min(1, a.w + (by ? delta : -delta) * 4));
  if (a.w <= 0) return;
  if (by) hops(by.ms, beatMs(by.id), a); else a.turn = 0;
  body.position.y += a.up * a.w * 0.22;
  body.rotateY(a.turn);
  body.rotateZ(a.lean * a.w * 0.2);
}
