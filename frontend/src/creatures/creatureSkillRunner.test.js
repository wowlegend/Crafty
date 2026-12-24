import { describe, it, expect, vi, afterEach } from 'vitest';
import { ecs, alliesQuery, mobsQuery } from '../ecs/world';
import { GameMethods } from '../GameMethods';
import { registerCreatureTypes } from '../game/creatures.js';
import { makeCreatureSkillRunner } from './creatureSkillRunner.js';
import { tickWorldClock, worldNow } from '../game/worldClock.js';

// The skill runner over the real ECS queries: what game/creatureSkills.js decides lands on the foe it names, through
// damageMob as the squad, with the hold it carries. The choice of targets is creatureSkills.test.js's; this is the doing.
registerCreatureTypes();

const store = (extra = {}) => {
  const state = { playerPosition: { x: 0, y: 10, z: 0 }, isAlive: true, playerHealth: 100, maxHealth: 100, triggerGPUSparks: vi.fn(), healPlayer: vi.fn(), ...extra };
  return { getState: () => state };
};
const foe = (id, x, z) => ecs.add({ isMob: true, id, type: 'zombie', position: { x, y: 10, z }, health: 40, maxHealth: 40, passive: false });
const ally = (type, x, z, extra = {}) => ecs.add({ isAlly: true, id: `ally_${type}`, type, baseType: type, position: { x, y: 10, z }, health: 50, maxHealth: 50, ...extra });

afterEach(() => {
  for (const e of [...alliesQuery.entities, ...mobsQuery.entities]) ecs.remove(e);
  delete GameMethods.damageMob;
});

describe('the squad creatures\' skills in play', () => {
  it('lands a strike on the foe as the squad, with its hold, and waits out its cooldown', () => {
    GameMethods.damageMob = vi.fn(() => true);
    const m = foe('m1', 3, 0);
    const a = ally('stormbell', 0, 0);
    const step = makeCreatureSkillRunner(store());
    step();
    expect(GameMethods.damageMob.mock.calls, 'the strike did not land as the squad').toEqual([['m1', 10, 'lightning', 'ally']]);
    expect(m.staggerUntil, 'the stun did not hold the foe').toBeGreaterThan(0);
    expect(m.isAggro).toBe(true);
    expect(a.skillReadyAt, 'the creature was given no cooldown').toBeGreaterThan(0);
    step();
    expect(GameMethods.damageMob, 'the skill fired again inside its cooldown').toHaveBeenCalledTimes(1);
  });

  it('slows a foe with a frost burst, and leaves a stronger slow already on it as it is', () => {
    GameMethods.damageMob = vi.fn(() => true);
    const free = foe('free', 1, 0);
    const held = foe('held', 0, 1);
    const until = worldNow() + 60_000;
    Object.assign(held, { spellSlowMult: 0.3, spellSlowUntil: until });
    ally('rimelet', 0, 0);
    makeCreatureSkillRunner(store())();
    expect(free.spellSlowMult, 'the burst did not slow the foe').toBe(0.6);
    expect(free.spellSlowUntil).toBeGreaterThan(worldNow());
    expect([held.spellSlowMult, held.spellSlowUntil], 'a weaker slow touched a stronger one').toEqual([0.3, until]);
  });

  it('sets a foe alight, and each second of the burn seeps in: it is no blow', () => {
    GameMethods.damageMob = vi.fn(() => true);
    foe('m1', 1.5, 0);
    ally('scorchnewt', 0, 0);
    const step = makeCreatureSkillRunner(store()), from = performance.now();
    for (let ms = 0; ms <= 2400; ms += 200) { tickWorldClock(from + ms); step(); }
    const [blow, ...ticks] = GameMethods.damageMob.mock.calls;
    expect(blow[4]).toBeFalsy();
    expect(ticks.map((t) => t.slice(3))).toEqual([['ally', true], ['ally', true]]);
  });

  it('heals the player and the squad when someone is hurt', () => {
    const s = store({ playerHealth: 40 });
    const hurt = ally('frostkit', 2, 0, { health: 20 });
    ally('coalkid', 0, 0);
    makeCreatureSkillRunner(s)();
    expect(s.getState().healPlayer, 'the player was not healed').toHaveBeenCalledWith(5);
    expect(hurt.health, 'the hurt squad member was not healed').toBe(25);
  });
});
