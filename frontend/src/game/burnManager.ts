// burnManager.ts: what burns on, a tick of damage a second. Ticks fall due on a grid of the WORLD's clock, so a pause and a hitstop hold them and a
// late frame moves none of the ones after it. At most one a burn a frame, and none on a frozen frame, even one long due: it waits for the world.
import type { GameMethods } from '../GameMethods.ts';
import type { EntityId } from '../ecs/entity.ts';
import { worldNow, isWorldFrozen } from './worldClock.ts';

const TICK_MS = 1000;

type DamageMob = (typeof GameMethods)['damageMob'];
interface Burn {
  handle: number;
  mobId: EntityId;
  dps: number;
  getDamageMob: () => DamageMob;
  ticksRemaining: number;
  /** When the next tick is due, world ms. */
  next: number;
}

export function makeBurnManager() {
  const active = new Map<number, Burn>();
  let lastHandle = 0;

  /** Lights a burn of `duration` seconds. `getDamageMob` is asked at every tick, since the fight's part of the game may have gone. */
  function start(mobId: EntityId, duration: number, dps: number, getDamageMob: () => DamageMob): number {
    const handle = ++lastHandle;
    active.set(handle, { handle, mobId, dps, getDamageMob, ticksRemaining: Math.floor(duration), next: worldNow() + TICK_MS });
    return handle;
  }

  /** Every frame. */
  function pump(now = worldNow()) {
    if (!active.size || isWorldFrozen()) return;
    for (const b of active.values()) {
      if (now < b.next) continue;
      const damageMob = b.getDamageMob();
      if (b.ticksRemaining <= 0 || !damageMob) { active.delete(b.handle); continue; }
      b.next += TICK_MS;
      // 'player-dot': it pays as the player's, but does not feel like a blow of theirs.
      const mob = damageMob(b.mobId, b.dps, 'fireball', 'player-dot', true);
      if (!mob) { active.delete(b.handle); continue; } // mob already dead/despawned
      b.ticksRemaining--;
      if (b.ticksRemaining <= 0) active.delete(b.handle);
    }
  }

  function stopAll() { active.clear(); }

  return { start, pump, stopAll };
}
