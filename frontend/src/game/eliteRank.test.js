import { describe, it, expect, afterEach } from 'vitest';
import { ecs, mobsQuery } from '../ecs/world';
import { ELITE_RANKS } from './eliteRank.js';
import { canBind, convertMobToAlly } from './allegiance.js';
import { killXP } from './killReward.js';
import { nametagFor } from './nametagData.js';
import { MOB_TYPES } from './mobTypes.js';

// AN ELITE IS NOT A RECRUIT (W3-A N6b): an ember elite or a siege captain fights to the end. It cannot be bound, the
// snare does not pick it (Components.jsx reads canBind), its nametag never shows the jade "bindable" tell, and its kill
// pays its rank's XP.
const made = [];
afterEach(() => { for (const e of made.splice(0)) if (ecs.has?.(e) ?? true) ecs.remove(e); });
const addMob = (extra = {}) => {
  const e = ecs.add({ isMob: true, id: 900 + made.length, type: 'zombie', health: 5, maxHealth: 100, passive: false,
    position: { x: 0, y: 0, z: 0 }, ...extra });
  made.push(e);
  return e;
};

describe('elites (W3-A N6b)', () => {
  it('cannot be bound: the converter refuses one and leaves it a mob', () => {
    for (const rank of ['ember', 'captain']) {
      const e = addMob({ elite: rank });
      expect(canBind(e), rank).toBe(false);
      expect(convertMobToAlly(ecs, e), rank).toBe(null);
      expect(mobsQuery.entities).toContain(e);
    }
    const plain = addMob();
    expect(canBind(plain)).toBe(true);
    expect(canBind(addMob({ type: 'villager' }))).toBe(false);
    expect(canBind(null)).toBe(false);
  });

  it('never wear the jade bindable tell, however weak', () => {
    expect(nametagFor(addMob(), 5).color).toBe('#3DFFB0');
    expect(nametagFor(addMob({ elite: 'ember' }), 5).color).not.toBe('#3DFFB0');
    expect(nametagFor(addMob({ elite: 'captain' }), 5).color).not.toBe('#3DFFB0');
    expect(nametagFor(addMob({ mission: 'bell' }), 5).color, "a mission's own, which the snare refuses").not.toBe('#3DFFB0');
  });

  it('pay their rank\'s XP, and a plain kill its type\'s', () => {
    expect(killXP('zombie')).toBe(MOB_TYPES.zombie.xp);
    expect(killXP('zombie', 'ember')).toBe(MOB_TYPES.zombie.xp * ELITE_RANKS.ember.xp);
    expect(killXP('emberhusk', 'captain')).toBe(MOB_TYPES.emberhusk.xp * ELITE_RANKS.captain.xp);
    expect(killXP('villager', 'ember')).toBe(0);
  });
});
