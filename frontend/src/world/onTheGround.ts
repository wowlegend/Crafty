// onTheGround.ts: whom something that lies or stands on the ground gets to: a spell's fire or ice (powers/spells.ts), a pillar and a whirlwind
// (powers/fields.ts), and what a comet's dash leaves alight (ElementZoneSystem.tsx). A wall stops it by the one rule for every blow
// (combat/blowPath.ts), and so does the stone of a tower or an arch, which is not ground.
import { blowLands, feetOf, lineOpen } from '../combat/blowPath.ts';
import type { Mob } from '../ecs/entity.ts';
import type { BossCombat } from '../game/bossCombat.ts';
import { GameMethods } from '../GameMethods.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import type { Point } from '../types/place.ts';

/** A flame thrown at a wall lies on its very face, which is the wall's own column: the way to a body begins this much nearer to it, metres. */
const OFF_FACE_M = 0.3;
/** How high over the ground the fire is taken to stand, and over its feet a body to be met. */
const FLAME_M = 0.9;

/** Whether nothing stands between what lies at `at`, on the ground there, and a body near it. */
export function spreadsTo(at: Point, e: Mob | BossCombat): boolean {
  const { getMobFloor } = useGameStore.getState();
  const toward = (p: Point) => {
    const dx = p.x - at.x, dz = p.z - at.z, k = Math.min(1, OFF_FACE_M / (Math.hypot(dx, dz) || 1));
    return { x: at.x + dx * k, y: at.y + FLAME_M, z: at.z + dz * k };
  };
  const noStone = (from: Point, to: Point) => (GameMethods.wallBetween?.(from, to) ?? null) === null;
  // Its position is no guide to where the dragon's feet are: head, chest or hips in the open will do, as for a blow (arms/armsWorld.ts).
  if ('hitPoints' in e) return e.hitPoints.some((p) => { const from = toward(p); return lineOpen(getMobFloor, from.x, from.y, from.z, p.x, p.y, p.z) && noStone(from, p); });
  const from = toward(e.position);
  return blowLands(getMobFloor, from, at.y, e.position, feetOf(e)) && noStone(from, { x: e.position.x, y: feetOf(e) + FLAME_M, z: e.position.z });
}
