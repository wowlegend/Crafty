import { describe, it, expect, vi } from 'vitest';
import { applySlam, SLAM_RADIUS, HURL_DAMAGE, SLAM_DAMAGE_MULT, HURL_KNOCK } from '../../src/game/hurl.js';
import { createBossCombat, BOSS_TARGET_ID, BOSS_BODY_RADIUS } from '../../src/game/bossCombat.js';
import { tickZoneEffects, BURN_TICK } from '../../src/game/elementZones.js';
import { squadOrders } from '../../src/game/squadAI.js';

/**
 * THE SLAM, THE ZONES AND THE SQUAD REACH THE DRAGON (REVIEW:w3b:row25-callers-unit-blind). HurlSystem's slam step is
 * game/hurl.js applySlam: every mob in reach and the dragon while it fights take the slam's damage, and only a mob entity
 * is knocked back. A slam that read the mobs alone left the whole unit suite green, since nothing reached the slam.
 *
 * The element zones' tick is game/elementZones.js tickZoneEffects: a zone paints the ground, so it burns the dragon only
 * while the dragon is down on it. The squad's orders are game/squadAI.js squadOrders: allies fight on foot, so likewise.
 *
 * Mutation-Proof: see the commit trailers (SL1: the slam reads `mobs`, not bossTargets; SL2: the damage multiplier
 * dropped; SL3: the dragon's record knocked back as if it were an entity; ZN1: the zones read `mobs` alone; ZN2: the
 * zones drop groundOnly and burn the dragon in the air; SQ1: the squad reads `mobs` alone; SQ2: the squad drops
 * groundOnly).
 * BLIND SPOT: the frames that run these steps (world/HurlSystem.jsx, ElementZoneSystem.jsx, SquadAISystem.jsx) are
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
