// retireMob.ts: takes a mob out of the world with no kill: it dissolves and pays nobody. One a friend's browser runs is retired there (net/mobSync.ts).
import type { Mob } from '../ecs/entity.ts';
import { DEATH_DISSOLVE_MS } from './deathFx.js';
import { net } from '../net/role.js';

export function retireMob(e: Mob, now = performance.now()) {
  if (e.remote) { net.retire?.(e); return; }
  e.health = 0;
  e.dyingUntil = now + DEATH_DISSOLVE_MS;
}
