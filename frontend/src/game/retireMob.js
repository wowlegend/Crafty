// retireMob.js — take a mob out of the world with no kill: it dissolves and pays nobody (the horn's clearance, a shrine's
// hold that ends, a mob bound into a squad). One a friend's browser runs is retired there (net/mobSync.js).
import { DEATH_DISSOLVE_MS } from './deathFx.js';
import { net } from '../net/role.js';

export function retireMob(e, now = performance.now()) {
  if (e.remote) { net.retire?.(e); return; }
  e.health = 0;
  e.dyingUntil = now + DEATH_DISSOLVE_MS;
}
