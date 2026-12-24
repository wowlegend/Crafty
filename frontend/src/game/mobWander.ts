import type { EntityId } from '../ecs/entity.ts';
import { makeSeededRandom } from './seededRandom.js';

// mobWander.ts: where an idle mob strolls to next.

interface Stroller {
  id: EntityId;
  x: number;
  z: number;
  /** How many times it has re-rolled; it goes to the worker and comes back. */
  wanderRoll?: number;
  /** The run's seed (game/simRandom.js); without one it draws from `rng`. */
  wanderSeed?: string | number | null;
  rng?: () => number;
}

export function rollWander({ id, x, z, wanderRoll = 0, wanderSeed = null, rng = Math.random }: Stroller) {
  const roll = wanderRoll + 1;
  // Its own stream by its id, whatever order the mobs come in, and a new one each roll: with the id alone every roll was the same, and it walked one way
  // for good.
  const rnd = wanderSeed == null ? rng : makeSeededRandom(`${wanderSeed}:mob:${id}:${roll}`);
  const moveTimer = 2 + rnd() * 4;
  const isMoving = rnd() > 0.3;
  let targetX = x;
  let targetZ = z;
  if (isMoving) {
    const angle = rnd() * Math.PI * 2;
    const distance = 3 + rnd() * 5;
    targetX = x + Math.cos(angle) * distance;
    targetZ = z + Math.sin(angle) * distance;
  }
  return { moveTimer, isMoving, targetX, targetZ, wanderRoll: roll };
}
