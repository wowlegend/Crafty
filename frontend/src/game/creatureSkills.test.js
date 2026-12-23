import { describe, it, expect } from 'vitest';
import { CREATURE_SKILLS, stepCreatureSkills, engagedFoes } from './creatureSkills.js';
import { CREATURE_TYPES } from './creatureIds.js';
import { BOSS_TARGET_ID } from './bossCombat.js';
import { ENGAGE_RADIUS } from './squadAI.js';

const at = (x, z) => ({ x, y: 10, z });
const ally = (type, x = 0, z = 0, extra = {}) => ({ id: `ally_${type}`, type, position: at(x, z), health: 50, maxHealth: 50, ...extra });
const foe = (id, x, z, extra = {}) => ({ id, position: at(x, z), health: 40, maxHealth: 40, passive: false, ...extra });
const PLAYER = at(0, 0);
const step = (allies, foes, opts = {}) => stepCreatureSkills(allies, foes, { now: 10_000, playerPos: PLAYER, ...opts });

describe('creature squad skills', () => {
  it('gives every creature of the roster a skill, and no other mob one', () => {
    expect(Object.keys(CREATURE_SKILLS).sort()).toEqual([...CREATURE_TYPES].sort());
    for (const s of Object.values(CREATURE_SKILLS)) {
      expect(['strike', 'multi', 'chain', 'burst', 'line', 'heal', 'fetch']).toContain(s.kind);
      expect(s.every).toBeGreaterThan(0);
    }
    expect(step([ally('zombie')], [foe('m1', 1, 0)])).toEqual([]);
  });

  it('reaches only fighting foes near the player: never a calm creature, a dead one or one past the engage radius', () => {
    const live = foe('live', 3, 0);
    const foes = [live, foe('calm', 2, 0, { passive: true }), foe('dead', 2, 0, { health: 0 }), foe('far', ENGAGE_RADIUS + 1, 0)];
    expect(engagedFoes(foes, PLAYER)).toEqual([live]);
  });

  it('reaches down a bank, and not through the floor of a cave', () => {
    for (const type of ['dynamollusk', 'thunderstilt', 'tempestine']) {
      const under = (dy) => { const f = foe('m1', 3, 0); f.position.y -= dy; return step([ally(type, 0, 0)], [f]).length; };
      expect([type, under(3), under(9)]).toEqual([type, 1, 0]);
    }
  });

  it('fires once its cooldown is up, and sets the next ready time a cooldown on', () => {
    const a = ally('scorchnewt', 1, 0);
    const casts = step([a], [foe('m1', 2.5, 0)]);
    expect(casts).toHaveLength(1);
    expect(casts[0].effects).toEqual([{ type: 'hit', id: 'm1', damage: 8, burn: [3, 3], slow: null, stun: 0 }]);
    expect(casts[0].readyAt).toBe(10_000 + 4000);
    expect(step([{ ...a, skillReadyAt: 10_001 }], [foe('m1', 2.5, 0)])).toEqual([]);
  });

  it('holds a skill with nothing in reach, so it is ready the moment a foe comes', () => {
    expect(step([ally('braziram', 0, 0)], [foe('m1', 8, 0)])).toEqual([]);
  });

  it('a strike takes the nearest foe; the hunter takes the weakest under half health, and freezes it', () => {
    const near = foe('near', 2, 0), weak = foe('weak', 9, 0, { health: 10 });
    expect(step([ally('stormbell')], [weak, near])[0].effects[0]).toMatchObject({ id: 'near', damage: 10, stun: 1000 });
    const [cast] = step([ally('rimelynx')], [near, weak]);
    expect(cast.effects[0]).toMatchObject({ id: 'weak', damage: 14, slow: [0, 2] });
    expect(step([ally('rimelynx')], [near])).toEqual([]);
  });

  it('a chain hops to the nearest foe not yet struck, weaker each hop, and stops where none is in reach', () => {
    const foes = [foe('a', 2, 0), foe('b', 5, 0), foe('c', 8, 0), foe('d', 30, 0)];
    const hits = step([ally('spindyn')], foes)[0].effects;
    expect(hits.map((h) => [h.id, h.damage])).toEqual([['a', 14], ['b', 11], ['c', 9]]);
  });

  it('a burst reaches every foe round its centre: the creature, or the player for a legendary', () => {
    const foes = [foe('a', 9, 0), foe('b', 10, 0), foe('c', 2, 0)];
    expect(step([ally('glacimane', 10, 0)], foes)[0].effects.map((e) => e.id).sort()).toEqual(['a', 'b']);
    const ash = step([ally('ashwhale', 10, 0)], foes)[0].effects.map((e) => e.id);
    expect(ash).toEqual(['c']);
  });

  it('a line spear pierces every foe along it, and none beside or behind it', () => {
    const foes = [foe('aim', 4, 0), foe('past', 10, 0.5), foe('beside', 6, 3), foe('behind', -5, 0)];
    expect(step([ally('thunderstilt')], foes)[0].effects.map((e) => e.id)).toEqual(['aim', 'past']);
  });

  it('a blink sets the creature down past the last foe it struck', () => {
    const [cast] = step([ally('runekit', 0, 0)], [foe('m1', 4, 0)]);
    expect(cast.effects[1]).toEqual({ type: 'blink', x: 5.2, z: 0 });
  });

  it('holds the dragon in no slow or stun, though it takes the damage and the burn', () => {
    const dragon = foe(BOSS_TARGET_ID, 2, 0, { health: 900, maxHealth: 900 });
    expect(step([ally('calderox')], [dragon])[0].effects[0]).toEqual({ type: 'hit', id: BOSS_TARGET_ID, damage: 24, burn: [3, 5], slow: null, stun: 0 });
  });

  it('heals only when someone is hurt', () => {
    expect(step([ally('coalkid')], [])).toEqual([]);
    expect(step([ally('coalkid')], [], { hurt: true })[0].effects).toEqual([{ type: 'heal', heal: 5, allyHeal: 0.1 }]);
    expect(step([ally('coalkid'), ally('frostkit', 0, 0, { health: 20 })], [])[0].effects[0].type).toBe('heal');
  });

  it('fetches the nearest loot drop out of the player\'s own reach and sets it down beside them', () => {
    const drops = [{ id: 'near', position: at(3, 0) }, { id: 'far', position: at(15, 0) }, { id: 'gone', position: at(40, 0) }];
    const [cast] = step([ally('coffret', 10, 0)], [], { drops });
    expect(cast.effects).toEqual([{ type: 'fetch', drop: drops[1], x: 1.5, z: 0 }]);
  });

  it('does nothing while the player is dead', () => {
    expect(step([ally('scorchnewt', 1, 0)], [foe('m1', 2, 0)], { playerAlive: false })).toEqual([]);
  });
});
