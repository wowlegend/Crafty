// creatureSkillRunner.ts — the squad creatures' skills in play: game/creatureSkills.js decides, this does it, on the
// squad's own tick (world/SquadAISystem.jsx calls the store's creatureSkillStep, which the creature chunk sets). Every
// hit goes through damageMob as the squad's ('ally'), so an evolution counts it and the player's hit feel does not fire.
import type { StoreApi } from 'zustand';
import type { EntityId } from '../ecs/entity.ts';
import type { Element, GameState } from '../store/gameState.ts';
import { mobsQuery, alliesQuery, lootDropsQuery } from '../ecs/world.ts';
import { GameMethods } from '../GameMethods.ts';
import { worldNow } from '../game/worldClock.ts';
import { groundForMover } from '../game/mobFloor.ts';
import { CREATURES } from '../game/creatures.ts';
import { creatureSkillCasts, type Effect } from '../game/creatureSkills.ts';
import { leftAlone } from '../world/leftAlone.ts';
import { ELEMENT_SPARK, HIT_TYPE } from '../world/creatureEvolution.ts';

type Of<Kind extends Effect['type']> = Extract<Effect, { type: Kind }>;
const BURN_TICK_MS = 1000;
/** The highest and the deepest place a skill's leap ends at, metres from where it began. */
const LEAPS_M = 4;

/**
 * The runner for one session: its burns (the squad's own, so their ticks are the squad's) live in it. `store` is the
 * game store. Returns the step to call on each squad tick.
 */
export function makeCreatureSkillRunner(store: Pick<StoreApi<GameState>, 'getState'>) {
  /** By foe: what a tick takes, how many are left, and when the next falls due, world. */
  const burns = new Map<EntityId, { dps: number; left: number; next: number }>();

  const tickBurns = (now: number) => {
    for (const [id, b] of burns) {
      if (now < b.next) continue;
      b.next += BURN_TICK_MS;
      b.left -= 1;
      const hit = GameMethods.damageMob?.(id, b.dps, 'fireball', 'ally', true);
      if (!hit || b.left <= 0) burns.delete(id);
    }
  };

  const hitFoe = (e: Of<'hit'>, element: Element, now: number) => {
    const foe = mobsQuery.entities.find((m) => m.id === e.id);
    if (e.damage > 0) GameMethods.damageMob?.(e.id, e.damage, HIT_TYPE[element], 'ally');
    if (e.burn) burns.set(e.id, { dps: e.burn[1], left: e.burn[0], next: now + BURN_TICK_MS });
    if (!foe) return;
    foe.isAggro = true;
    // A stronger slow already holding the foe (a spell's, or another creature's) is left as it is.
    if (e.slow && !((foe.spellSlowUntil ?? 0) > now && (foe.spellSlowMult ?? 1) < e.slow[0])) {
      foe.spellSlowMult = e.slow[0];
      foe.spellSlowUntil = now + e.slow[1] * 1000;
    }
    if (e.stun) {
      foe.staggerUntil = Math.max(foe.staggerUntil || 0, now + e.stun);
      foe.windupUntil = 0;
    }
  };

  const heal = (e: Of<'heal'>, s: GameState) => {
    if (e.heal > 0 && s.playerHealth < s.maxHealth) s.healPlayer?.(e.heal);
    if (e.allyHeal > 0) {
      for (const a of alliesQuery.entities) {
        if (a.health > 0 && a.maxHealth > 0) a.health = Math.min(a.maxHealth, a.health + Math.round(a.maxHealth * e.allyHeal));
      }
    }
  };

  const setDown = (s: GameState, x: number, z: number, fromY: number) => {
    const gy = groundForMover(s.getMobFloor, s.getMobGroundLevel, x, z, fromY, true);
    return gy !== null && Number.isFinite(gy) ? gy : null;
  };

  return function step() {
    const s = store.getState();
    const now = worldNow();
    tickBurns(now);
    const p = s.playerPosition;
    if (!p || !alliesQuery.entities.length) return;
    const casts = creatureSkillCasts(alliesQuery.entities.filter((a) => !a.played || a.wantsSkill), mobsQuery.entities, {
      now, playerPos: p, playerAlive: s.isAlive !== false, hurt: s.playerHealth < s.maxHealth, drops: lootDropsQuery.entities, spares: leftAlone,
    });
    for (const a of alliesQuery.entities) a.wantsSkill = false;
    for (const { ally, type, effects, readyAt } of casts) {
      ally.skillReadyAt = readyAt;
      const { element } = CREATURES[type];
      for (const e of effects) {
        if (e.type === 'hit') hitFoe(e, element, now);
        else if (e.type === 'heal') heal(e, s);
        else if (e.type === 'blink') {
          s.triggerGPUSparks?.({ x: ally.position.x, y: ally.position.y + 0.6, z: ally.position.z }, ELEMENT_SPARK[element], 18, HIT_TYPE[element]);
          const gy = setDown(s, e.x, e.z, ally.position.y - 0.5);
          if (gy === null || Math.abs(gy + 0.5 - ally.position.y) > LEAPS_M) continue; // not into a wall, onto a roof or over an edge: it strikes from where it is
          ally.position.x = e.x;
          ally.position.z = e.z;
          ally.position.y = gy + 0.5;
        } else if (e.type === 'fetch') {
          const gy = setDown(s, e.x, e.z, p.y - 1);
          e.drop.position.x = e.x;
          e.drop.position.z = e.z;
          e.drop.position.y = (gy ?? p.y - 1.5) + 0.6;
          e.drop.velocity.set(0, 0, 0);
          s.triggerGPUSparks?.({ x: e.x, y: e.drop.position.y, z: e.z }, ELEMENT_SPARK[element], 12, HIT_TYPE[element]);
        }
      }
    }
  };
}
