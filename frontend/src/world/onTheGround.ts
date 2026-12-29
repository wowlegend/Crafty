// onTheGround.ts: whom something on the ground gets to: a spell's fire or ice (powers/spells.ts), a pillar and a whirlwind (powers/fields.ts), what a
// comet's dash leaves alight (ElementZoneSystem.tsx), and whatever goes off at a place there or runs on over it (powers/runes/kit.ts wave,
// arms/cataclysm.ts, powers/titan.ts). A wall stops it by the one rule for every blow (combat/blowPath.ts), and so does the stone of a tower or an
// arch, which is not ground.
import { blowLands, feetOf, lineOpen } from '../combat/blowPath.ts';
import type { Mob } from '../ecs/entity.ts';
import type { BossCombat } from '../game/bossCombat.ts';
import { GameMethods } from '../GameMethods.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import type { Flat, Point } from '../types/place.ts';

/** A flame thrown at a wall lies on its very face, which is the wall's own column: the way to a body begins this much nearer to it, metres. */
const OFF_FACE_M = 0.3;
/** How high over the ground the fire is taken to stand, and over its feet a body to be met. */
const FLAME_M = 0.9;

const noStone = (from: Point, to: Point) => (GameMethods.wallBetween?.(from, to) ?? null) === null;

/** Whether nothing stands between what lies at `at`, on the ground there, and a body near it. */
export function spreadsTo(at: Point, e: Mob | BossCombat): boolean {
  const { getMobFloor } = useGameStore.getState();
  // Its position is no guide to where the dragon's feet are: head, chest or hips in the open will do, as for a blow (arms/armsWorld.ts).
  if ('hitPoints' in e) return e.hitPoints.some((p) => { const from = offFace(at, p, FLAME_M); return lineOpen(getMobFloor, from.x, from.y, from.z, p.x, p.y, p.z) && noStone(from, p); });
  return runsTo(at, { x: e.position.x, y: feetOf(e), z: e.position.z });
}
/** `up` metres over a place, and off the face of a wall it may lie on, towards `to`. */
export function offFace(at: Point, to: Flat, up: number): Point {
  const dx = to.x - at.x, dz = to.z - at.z, k = Math.min(1, OFF_FACE_M / (Math.hypot(dx, dz) || 1));
  return { x: at.x + dx * k, y: at.y + up, z: at.z + dz * k };
}
/** Whether it gets from one place on the ground to another. */
export function runsTo(at: Point, to: Point): boolean {
  // On the very spot: a body that was thrown against a house stands in the column of its wall, where no line begins.
  if (Math.hypot(to.x - at.x, to.z - at.z) < OFF_FACE_M && Math.abs(to.y - at.y) < 2) return true;
  const from = offFace(at, to, FLAME_M);
  return blowLands(useGameStore.getState().getMobFloor, from, at.y, to, to.y) && noStone(from, { x: to.x, y: to.y + FLAME_M, z: to.z });
}
