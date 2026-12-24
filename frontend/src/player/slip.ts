// slip.ts: round what is narrow. Whoever runs straight at a trunk, a boulder or the corner of a house is carried past it by the nearer side and runs
// on, as a person would, and never stands there with the key held. A wall they face stays a wall: nothing beside them leads past it.
import type Rapier from '@dimforge/rapier3d-compat';
import type { Flat, Point } from '../types/place.ts';
import type { Self } from './self.ts';

const UPRIGHT = { x: 0, y: 0, z: 0, w: 1 };
/** How far to a side the way past is looked for, metres, the nearest first; and how far on it has to be open there. */
const ASIDE = [0.35, 0.7, 1.05, 1.4, 1.8], PAST_M = 1;
/** Looked at from this far over the ground, which rises: what is lower a step takes (Player.tsx autostep). */
const OVER_M = 0.55;
/** A side once taken is kept while they are still at it, seconds: between two ways as good they would stand and shiver. */
const KEEP_S = 0.5;

const side: { is: number; left: number } = { is: 0, left: 0 };
const _from: Point = { x: 0, y: 0, z: 0 }, _way: Point = { x: 0, y: 0, z: 0 };

/** The way (a unit vector) that leads past what stops a body at `at` that wants to go along (ux, uz), or null. */
export function slipRound({ world, rapier, body, others }: Pick<Self, 'world' | 'rapier' | 'body' | 'others'>, shape: Rapier.Shape, at: Point, ux: number, uz: number, dt: number): Flat | null {
  side.left -= dt;
  if (side.left <= 0) side.is = 0;
  const open = (x: number, z: number, wx: number, wz: number, far: number) => {
    _from.x = x; _from.y = at.y + OVER_M; _from.z = z;
    _way.x = wx; _way.y = 0; _way.z = wz;
    return world.castShape(_from, UPRIGHT, _way, shape, 0, far, true, rapier.QueryFilterFlags.EXCLUDE_DYNAMIC, undefined, undefined, body.current ?? undefined, others) === null;
  };
  for (const off of ASIDE) {
    for (const s of side.is ? [side.is] : [1, -1]) {
      const wx = -uz * s, wz = ux * s;
      if (!open(at.x, at.z, wx, wz, off) || !open(at.x + wx * off, at.z + wz * off, ux, uz, PAST_M)) continue;
      side.is = s; side.left = KEEP_S;
      return { x: wx, z: wz };
    }
  }
  return null;
}
