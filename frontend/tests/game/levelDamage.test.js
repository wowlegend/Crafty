import { it, expect, vi } from 'vitest';
import { solveMeleeDamage } from '../../src/combat/damage.js';
import { getWeaponBaseDamage } from '../../src/game/equipment.js';
import { MOB_TYPES } from '../../src/game/mobTypes.js';
import { useGameStore } from '../../src/store/useGameStore.jsx';

vi.mock('../../src/game/simRandom.js', () => ({ simStream: () => () => 0.999, simSeed: () => 0, pinSimRolls: () => {} })); // no lucky hits

const LEVELS = [1, 5, 10, 20];
function blow(level, weapon) {
  useGameStore.setState({ level, equipment: { head: null, chest: null, boots: null, weapon, offhand: null, relic: null } });
  return solveMeleeDamage(useGameStore.getState().getEffectiveAttributes(), getWeaponBaseDamage(weapon)).damage;
}

it('a level is always worth something: every one hits harder, bare-handed or with a sword, and a Husk never falls to one blow of a beginner', () => {
  for (const weapon of [null, 'Stone Sword']) {
    const curve = LEVELS.map((level) => blow(level, weapon));
    expect(curve).toEqual([...new Set(curve)].sort((a, b) => a - b));
    expect(curve.at(-1) / curve[0], 'twenty levels').toBeGreaterThan(2);
    expect(MOB_TYPES.zombie.health / curve[0]).toBeGreaterThan(1);
  }
});
