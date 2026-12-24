import { describe, it, expect } from 'vitest';
import { MOB_TYPES } from '../../src/game/mobTypes.js';
import { bankForKill } from '../../src/game/mobBank.js';
import { emberForKill } from '../../src/game/ember.js';

const types = Object.keys(MOB_TYPES), hostile = types.filter((t) => !MOB_TYPES[t].passive), passive = types.filter((t) => MOB_TYPES[t].passive);

describe('what a kill banks into the ember bar', () => {
  it('any monster more than any livestock, livestock something, and a Settler nothing', () => {
    expect(bankForKill('villager')).toBe(0);
    for (const t of passive) if (t !== 'villager') expect(bankForKill(t), t).toBeGreaterThan(0);
    for (const t of hostile) expect(bankForKill(t), t).toBeGreaterThan(Math.max(...passive.map(bankForKill)));
  });

  it('all of it by day, half by night', () => {
    for (const t of types) expect([emberForKill(t, true), emberForKill(t, false)], t).toEqual([bankForKill(t), Math.ceil(bankForKill(t) / 2)]);
  });

  it('a dragon, which is no type of mob, more than any of them', () => {
    for (const name of ['boss', 'shadow_dragon', 'Dragon']) expect(bankForKill(name), name).toBeGreaterThan(Math.max(...hostile.map(bankForKill)));
  });
});
