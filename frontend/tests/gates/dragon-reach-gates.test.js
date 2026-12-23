import { describe, it, expect, vi } from 'vitest';
import { applySlam, SLAM_RADIUS, HURL_DAMAGE, SLAM_DAMAGE_MULT, HURL_KNOCK } from '../../src/game/hurl.js';
import { createBossCombat, BOSS_TARGET_ID, BOSS_BODY_RADIUS, spellOnDragon, SPELL_DRAGON_REACH } from '../../src/game/bossCombat.js';
import { tickZoneEffects, BURN_TICK } from '../../src/game/elementZones.js';
import { squadOrders, ATTACK_RANGE } from '../../src/game/squadAI.ts';
import { creatureSkillCasts, CREATURE_SKILLS } from '../../src/game/creatureSkills.ts';
import { SPELL_TYPES } from '../../src/game/spells';

/**
 * THE SLAM, THE ZONES AND THE SQUAD REACH THE DRAGON (REVIEW:w3b:row25-callers-unit-blind). HurlSystem's slam step is
 * game/hurl.js applySlam: every mob in reach and the dragon while it fights take the slam's damage, and only a mob entity
 * is knocked back. A slam that read the mobs alone left the whole unit suite green, since nothing reached the slam.
 *
 * The element zones' tick is game/elementZones.js tickZoneEffects: a zone paints the ground, so it burns the dragon only
 * while the dragon is down on it. The squad's orders are game/squadAI.js squadOrders: allies fight on foot, so likewise,
 * and so are the creatures' skills (game/creatureSkills.js creatureSkillCasts). A spell bolt that reaches the flying
 * dragon is game/bossCombat.js spellOnDragon: it deals the spell's damage and a fire spell sets the dragon burning.
 *
 * Mutation-Proof: see the commit trailers (SL1: the slam reads `mobs`, not bossTargets; SL2: the damage multiplier
 * dropped; SL3: the dragon's record knocked back as if it were an entity; ZN1: the zones read `mobs` alone; ZN2: the
 * zones drop groundOnly and burn the dragon in the air; SQ1: the squad reads `mobs` alone; SQ2: the squad drops
 * groundOnly; CS1: the skills read `mobs` alone; CS2: the skills drop groundOnly; BU1: the bolt's burn dropped; BU2:
 * the bolt's reach read as a cube's corner, not a sphere).
 * BLIND SPOT: the frames that run these steps (world/HurlSystem.jsx, ElementZoneSystem.jsx, SquadAISystem.jsx,
 * EnhancedMagicSystem.jsx, creatures/creatureSkillRunner.js) are
 * R3F's, not here; the dragon is a record, not the lazy BossEntity that writes it in play.
 */
const dragonAt = (x, y, z, patch = {}) => {
  const rec = createBossCombat();
  Object.assign(rec, { active: true, health: 300, ...patch });
  Object.assign(rec.position, { x, y, z });
  return rec;
};
const zombie = (id, x, y, z) => ({ id, position: { x, y, z } });
const SLAM_HIT = Math.round(HURL_DAMAGE * SLAM_DAMAGE_MULT);

describe('a slam beside the dragon', () => {
  it('hits the fighting dragon and the mob beside it, and knocks back only the mob', () => {
    const rec = dragonAt(2, 0, 0);
    const z = zombie(7, -1, 0, 0);
    const damageMob = vi.fn();
    applySlam({ center: { x: 0, y: 0, z: 0 } }, [z], { radius: SLAM_RADIUS, element: 'fire', damageMob, rec });
    expect(damageMob.mock.calls).toEqual([[7, SLAM_HIT, 'fire'], [BOSS_TARGET_ID, SLAM_HIT, 'fire']]);
    expect(z.knockback).toEqual([-HURL_KNOCK, 2, 0]);
    expect(rec.knockback, 'the dragon record was knocked back like a mob').toBeUndefined();
  });

  it('reaches the dragon by its body, not its centre, and misses it a hand past that', () => {
    const hits = (x) => applySlam({ center: { x: 0, y: 0, z: 0 } }, [], { radius: SLAM_RADIUS, damageMob: vi.fn(), rec: dragonAt(x, 0, 0) }).map((e) => e.id);
    expect(hits(SLAM_RADIUS + BOSS_BODY_RADIUS - 0.1)).toEqual([BOSS_TARGET_ID]);
    expect(hits(SLAM_RADIUS + BOSS_BODY_RADIUS + 0.1)).toEqual([]);
  });

  it('a dragon not fighting, or slain, is not hit', () => {
    const slam = (patch) => applySlam({ center: { x: 0, y: 0, z: 0 } }, [], { radius: SLAM_RADIUS, damageMob: vi.fn(), rec: dragonAt(1, 0, 0, patch) });
    expect(slam({ active: false })).toEqual([]);
    expect(slam({ health: 0 })).toEqual([]);
  });
});

describe('a zone under the dragon', () => {
  const burning = [{ kind: 'burning', pos: { x: 0, y: 0, z: 0 }, radius: 2 }];
  const burns = (patch) => {
    const damage = vi.fn();
    tickZoneEffects(burning, [zombie(7, 1, 0, 0)], damage, dragonAt(1, 0, 0, patch));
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
      if (skill.pick === 'weakest') continue; // the record does not say how much health the dragon had
      const rec = dragonAt(ATTACK_RANGE + BOSS_BODY_RADIUS, 0, 0);
      const casts = creatureSkillCasts([{ ...newt, type }], [], { now: 10, playerPos: { x: 1, y: 0, z: 0 } }, rec);
      expect(casts.flatMap((c) => c.effects.map((e) => e.id)), type).toContain(BOSS_TARGET_ID);
    }
  });

  it('does not land on it in the air, or on one not fighting', () => {
    expect(hits({ airborne: true })).toEqual([]);
    expect(hits({ active: false })).toEqual([]);
  });
});

describe('a spell bolt at the flying dragon', () => {
  const cast = (at, type, damageBoss = vi.fn()) => {
    const burn = vi.fn();
    const hit = spellOnDragon(at, [0, 20, 0], 30, SPELL_TYPES[type]?.secondary, { damageBoss, burn });
    return { hit, dealt: damageBoss.mock?.calls ?? [], burns: burn.mock.calls };
  };

  it('a fireball in reach deals its damage and sets the dragon burning', () => {
    const sec = SPELL_TYPES.fireball.secondary;
    expect(sec.type, 'SETUP: the fireball burns').toBe('burn');
    expect(cast({ x: 0, y: 20 + SPELL_DRAGON_REACH - 0.1, z: 0 }, 'fireball'))
      .toEqual({ hit: true, dealt: [[30]], burns: [[BOSS_TARGET_ID, sec.duration, sec.damagePerSecond]] });
  });

  it('a bolt that does not burn deals its damage alone', () => {
    expect(cast({ x: 1, y: 21, z: 1 }, 'iceball')).toEqual({ hit: true, dealt: [[30]], burns: [] });
  });

  it('misses past its reach, even inside the cube around it, and with no dragon up', () => {
    const r = SPELL_DRAGON_REACH * 0.75; // 1.06 reaches out along the diagonal
    expect(cast({ x: r, y: 20 + r, z: 0 }, 'fireball')).toEqual({ hit: false, dealt: [], burns: [] });
    expect(spellOnDragon({ x: 0, y: 0, z: 0 }, null, 30, null, { damageBoss: vi.fn(), burn: vi.fn() })).toBe(false);
  });
});
