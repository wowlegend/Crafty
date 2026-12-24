import { describe, expect, it } from 'vitest';
import type { GameState } from '../store/gameState.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { STARTING_BLADE } from '../game/startingBag.ts';
import { mightOf, strangersMight } from './might.ts';

const at = (patch: Partial<GameState>) => ({ ...useGameStore.getState(), ...patch }) as GameState;
const alone = [{ self: true }];

describe('how strong whoever is here is', () => {
  it('a first day is one, and a better blade more', () => {
    const { equipment } = useGameStore.getState();
    const first = mightOf(at({ equipment: { ...equipment, weapon: STARTING_BLADE } }), alone);
    expect(first.hit).toBeCloseTo(1, 1);
    expect(mightOf(at({ equipment: { ...equipment, weapon: 'Diamond Sword' } }), alone).hit).toBeGreaterThan(first.hit * 1.5);
  });

  it('a friend on their first day is not struck as their host would be', () => {
    const host = at({ maxHealth: 450 });
    expect(mightOf(host, alone).hold).toBeGreaterThan(2);
    expect(mightOf(host, [{ self: true }, { self: false, level: 1, weapon: null }]).hold).toBe(1);
    expect(mightOf(host, [{ self: true }, { self: false, level: 12, weapon: 'Diamond Sword' }]).hold).toBeGreaterThan(2);
  });
});

describe('how strong strangers are', () => {
  const at0 = { x: 0, z: 0 }, one = (level: number, x = 0, weapon: string | null = STARTING_BLADE) => ({ level, weapon, x, z: 0 });
  it('is what the middle one of them at the Hearth is, whatever one page says of itself', () => {
    const honest = strangersMight([one(2), one(2), one(3), one(2), one(1)], at0), withLiar = strangersMight([one(2), one(2), one(3), one(2), one(1), one(999, 0, 'Everfrost')], at0);
    expect(withLiar.hit / honest.hit).toBeLessThan(1.15);
    expect(strangersMight([one(1), one(20, 500)], at0)).toEqual(strangersMight([one(1)], at0));
    expect(strangersMight([one(999)], at0)).toEqual(strangersMight([one(30)], at0));
  });
});
