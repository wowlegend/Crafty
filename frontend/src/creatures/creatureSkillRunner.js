// creatureSkillRunner.js — the squad creatures' skills in play: game/creatureSkills.js decides, this does it, on the
// squad's own tick (world/SquadAISystem.jsx calls the store's creatureSkillStep, which the creature chunk sets). Every
// hit goes through damageMob as the squad's ('ally'), so an evolution counts it and the player's hit feel does not fire.
import { mobsQuery, alliesQuery } from '../ecs/world';
import { GameMethods } from '../GameMethods';
import { lootDropsQuery } from '../systems/_npcShared';
import { bossTargets } from '../game/bossCombat.js';
import { worldNow } from '../game/worldClock.js';
import { groundForMover } from '../game/mobFloor.js';
import { CREATURES } from '../game/creatures.js';
import { stepCreatureSkills } from '../game/creatureSkills.js';
import { ELEMENT_SPARK } from '../world/creatureEvolution.js';

// The damage type a creature's element deals (game/mobHitFx.js sparkFor colours its sparks by it).
const HIT_TYPE = Object.freeze({ fire: 'fireball', ice: 'iceball', lightning: 'lightning', arcane: 'arcane' });
// The squad fights on foot, so the dragon is in reach only while it is down (world/SquadAISystem.jsx).
const ON_THE_GROUND = Object.freeze({ groundOnly: true });
const BURN_TICK_MS = 1000;

/**
 * The runner for one session: its burns (the squad's own, so their ticks are the squad's) live in it. `store` is the
 * game store. Returns the step to call on each squad tick.
 */
export function makeCreatureSkillRunner(store) {
  const burns = new Map(); // foe id -> { dps, left, next }

  const tickBurns = (now) => {
    for (const [id, b] of burns) {
      if (now < b.next) continue;
      b.next += BURN_TICK_MS;
      b.left -= 1;
      const hit = GameMethods.damageMob?.(id, b.dps, 'fireball', 'ally');
      if (!hit || b.left <= 0) burns.delete(id);
    }
  };

  const hitFoe = (e, element, now) => {
    const foe = mobsQuery.entities.find((m) => m.id === e.id);
    if (e.damage > 0) GameMethods.damageMob?.(e.id, e.damage, HIT_TYPE[element], 'ally');
    if (e.burn) burns.set(e.id, { dps: e.burn[1], left: e.burn[0], next: now + BURN_TICK_MS });
    if (!foe) return;
    foe.isAggro = true;
    // A stronger slow already holding the foe (a spell's, or another creature's) is left as it is.
    if (e.slow && !(foe.spellSlowUntil > performance.now() && (foe.spellSlowMult ?? 1) < e.slow[0])) {
      foe.spellSlowMult = e.slow[0];
      foe.spellSlowUntil = performance.now() + e.slow[1] * 1000;
    }
    if (e.stun) {
      foe.staggerUntil = Math.max(foe.staggerUntil || 0, now + e.stun);
      foe.windupUntil = 0;
    }
  };

  const heal = (e, s) => {
    if (e.heal > 0 && s.playerHealth < s.maxHealth) s.healPlayer?.(e.heal);
    if (e.allyHeal > 0) {
      for (const a of alliesQuery.entities) {
        if (a.health > 0 && a.maxHealth > 0) a.health = Math.min(a.maxHealth, a.health + Math.round(a.maxHealth * e.allyHeal));
      }
    }
  };

  const setDown = (s, x, z, fromY) => {
    const gy = groundForMover(s.getMobFloor, s.getMobGroundLevel, x, z, fromY, true);
    return gy !== null && Number.isFinite(gy) ? gy : null;
  };

  return function step() {
    const s = store.getState();
    const now = worldNow();
    tickBurns(now);
    const p = s.playerPosition;
    if (!p || !alliesQuery.entities.length) return;
    const casts = stepCreatureSkills(alliesQuery.entities, bossTargets(mobsQuery.entities, undefined, ON_THE_GROUND), {
      now, playerPos: p, playerAlive: s.isAlive !== false, hurt: s.playerHealth < s.maxHealth, drops: lootDropsQuery.entities,
    });
    for (const { ally, type, effects, readyAt } of casts) {
      ally.skillReadyAt = readyAt;
      const element = CREATURES[type]?.element;
      for (const e of effects) {
        if (e.type === 'hit') hitFoe(e, element, now);
        else if (e.type === 'heal') heal(e, s);
        else if (e.type === 'blink') {
          s.triggerGPUSparks?.({ x: ally.position.x, y: ally.position.y + 0.6, z: ally.position.z }, ELEMENT_SPARK[element], 18, element);
          const gy = setDown(s, e.x, e.z, ally.position.y - 0.5);
          ally.position.x = e.x;
          ally.position.z = e.z;
          if (gy !== null) ally.position.y = gy + 0.5;
        } else if (e.type === 'fetch') {
          const gy = setDown(s, e.x, e.z, p.y - 1);
          e.drop.position.x = e.x;
          e.drop.position.z = e.z;
          e.drop.position.y = (gy ?? p.y - 1.5) + 0.6;
          e.drop.velocity?.set?.(0, 0, 0);
          s.triggerGPUSparks?.({ x: e.x, y: e.drop.position.y, z: e.z }, ELEMENT_SPARK[element], 12, element);
        }
      }
    }
  };
}
