import { describe, it, expect, vi } from 'vitest';
import { createBossCombat, BOSS_TARGET_ID, BOSS_BODY_RADIUS } from '../../src/game/bossCombat.js';
import { tickZoneEffects, BURN_TICK } from '../../src/game/elementZones.js';
import { squadOrders, ATTACK_RANGE } from '../../src/game/squadAI.ts';
import { creatureSkillCasts, CREATURE_SKILLS } from '../../src/game/creatureSkills.js';

/**
 * THE ZONES AND THE SQUAD REACH THE DRAGON (REVIEW:w3b:row25-callers-unit-blind).
 *
 * The element zones' tick is game/elementZones.js tickZoneEffects: a zone paints the ground, so it burns the dragon only
 * while the dragon is down on it. The squad's orders are game/squadAI.js squadOrders: allies fight on foot, so likewise,
 * and so are the creatures' skills (game/creatureSkills.js creatureSkillCasts).
 *
 * Mutation-Proof: see the commit trailers (ZN1: the zones read `mobs` alone; ZN2: the
 * zones drop groundOnly and burn the dragon in the air; SQ1: the squad reads `mobs` alone; SQ2: the squad drops
 * groundOnly; CS1: the skills read `mobs` alone; CS2: the skills drop groundOnly).
 * BLIND SPOT: the frames that run these steps (world/ElementZoneSystem.jsx, SquadAISystem.jsx,
 * creatures/creatureSkillRunner.js) are
 * R3F's, not here; the dragon is a record, not the lazy BossEntity that writes it in play.
 */
const dragonAt = (x, y, z, patch = {}) => {
  const rec = createBossCombat();
  Object.assign(rec, { active: true, health: 300, ...patch });
  Object.assign(rec.position, { x, y, z });
  return rec;
};
const zombie = (id, x, y, z) => ({ id, position: { x, y, z } });

describe('a zone under the dragon', () => {
  const burning = [{ pos: { x: 0, y: 0, z: 0 }, radius: 2 }];
  const burns = (patch) => {
    const damage = vi.fn();
    tickZoneEffects(burning, [zombie(7, 1, 0, 0)], damage, () => true, dragonAt(1, 0, 0, patch));
    return damage.mock.calls.map(([id, amount]) => [id, amount]);
  };

  it('burns the dragon on the ground beside the mob in it', () => {
    expect(burns({})).toEqual([[7, BURN_TICK], [BOSS_TARGET_ID, BURN_TICK]]);
  });

  it('does not reach the dragon in the air, or one not fighting', () => {
    expect(burns({ airborne: true })).toEqual([[7, BURN_TICK]]);
    expect(burns({ active: false })).toEqual([[7, BURN_TICK]]);
  });
});

describe('an ally beside the dragon', () => {
  const ally = { id: 'a1', position: { x: 0, y: 0, z: 0 } };
  const orders = (patch) => squadOrders([ally], [], { x: 0, y: 0, z: 0 }, 10, true, dragonAt(2, 0, 0, patch)).attacks;

  it('strikes the dragon on the ground', () => {
    expect(orders({})).toEqual([{ id: 'a1', targetId: BOSS_TARGET_ID }]);
  });

  it('does not strike it in the air, or one not fighting', () => {
    expect(orders({ airborne: true })).toEqual([]);
    expect(orders({ active: false })).toEqual([]);
  });
});

describe("a creature's skill beside the dragon", () => {
  const newt = { id: 'n1', type: 'scorchnewt', health: 20, position: { x: 0, y: 0, z: 0 } };
  const hits = (patch) => creatureSkillCasts([newt], [], { now: 10, playerPos: { x: 0, y: 0, z: 0 } }, dragonAt(2, 0, 0, patch))
    .flatMap((c) => c.effects.map((e) => [e.id, e.damage, e.burn]));

  it('lands on the dragon on the ground, with its burn', () => {
    const { damage, burn } = CREATURE_SKILLS.scorchnewt;
    expect(hits({})).toEqual([[BOSS_TARGET_ID, damage, burn]]);
  });

  it('reaches it from where the squad stands to strike it, whatever the skill', () => {
    for (const [type, skill] of Object.entries(CREATURE_SKILLS)) {
      if (!skill.damage && !skill.burn) continue;
      const rec = dragonAt(ATTACK_RANGE + BOSS_BODY_RADIUS, 0, 0, { health: 200, maxHealth: 1000 }); // one waits for a foe worn down
      const casts = creatureSkillCasts([{ ...newt, type }], [], { now: 10, playerPos: { x: 1, y: 0, z: 0 } }, rec);
      expect(casts.flatMap((c) => c.effects.map((e) => e.id)), type).toContain(BOSS_TARGET_ID);
    }
  });

  it('does not land on it in the air, or on one not fighting', () => {
    expect(hits({ airborne: true })).toEqual([]);
    expect(hits({ active: false })).toEqual([]);
  });
});
