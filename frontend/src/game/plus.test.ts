import { describe, expect, it } from 'vitest';
import { FIRST_DARK, type Dark } from './dark.ts';
import { getWeaponBaseDamage } from './equipment.ts';
import { forgeCopies, spares } from './crates.ts';
import { buy, forgeOffers, reforged, type Buyer } from './forge.ts';
import { liveTempers, madeAtLeast, maraGoesTo, nextPlus, plusOf } from './plus.ts';
import { TEMPER_MAX } from './weapons.ts';
import type { GameState } from '../store/gameState.ts';

const deep: Dark = { step: 9, open: 12, held: [1, 9] };

describe('a weapon made stronger', () => {
  it('hits harder for every one, whatever weapon it is', () => {
    for (const name of ['sword', 'Iron Sword', 'Twin Knives', 'Giant Everfrost']) {
      const at = (n: number) => getWeaponBaseDamage(name, { [name]: n });
      expect(at(1), name).toBeGreaterThan(at(0));
      expect(at(TEMPER_MAX)).toBe(at(0) * 3);
      expect(at(TEMPER_MAX + 5)).toBe(at(TEMPER_MAX));
    }
    expect(getWeaponBaseDamage('Iron Sword', { 'Twin Knives': 9 })).toBe(getWeaponBaseDamage('Iron Sword'));
  });

  it('Mara goes to five for anybody, and as deep as they have held', () => {
    expect([maraGoesTo(FIRST_DARK), maraGoesTo(deep)]).toEqual([5, 9]);
    expect(nextPlus({ 'Iron Sword': 5 }, FIRST_DARK, 'Iron Sword')).toBe(null);
    expect(nextPlus({ 'Iron Sword': 5 }, deep, 'Iron Sword')).toMatchObject({ to: 6 });
    expect(nextPlus({}, deep, 'Wooden Shield')).toBe(null);
    expect(maraGoesTo(FIRST_DARK, { Reaver: 12 }), 'the strongest they own says how deep that was').toBe(12);
    expect([maraGoesTo(deep, {}, true), maraGoesTo(deep, { Reaver: 7 }, true)], 'a friend\'s dark is not theirs').toEqual([5, 7]);
    const asks = (n: number) => nextPlus({ 'Giant Everfrost': n }, deep, 'Giant Everfrost')!.price;
    expect(asks(1)).toBe(asks(0) * 2);
    expect(asks(0)).toBeGreaterThan(nextPlus({}, deep, 'Iron Sword')!.price);
  });

  it('never makes one weaker, and nothing is made anew for nothing', () => {
    const t = { Reaver: 4 };
    expect(madeAtLeast(t, 'Reaver', 3)).toBe(t);
    expect(plusOf(madeAtLeast(t, 'Reaver', 7), 'Reaver')).toBe(7);
  });

  it('Mara\'s new blade is as strong as the one it was, and Bram asks before he buys one that was made stronger', () => {
    const weaponTemper = { 'Iron Sword': 7 };
    expect(reforged(weaponTemper, { give: 'Diamond Sword', price: { blocks: {}, coins: 0, blade: 'Iron Sword' } })['Diamond Sword']).toBe(7);
    const bag = { inventory: { blocks: { Reaver: 1, Emberbrand: 1 }, tools: {}, magic: {} }, equipment: { weapon: null } as GameState['equipment'], weaponTemper: { Reaver: 2 } } as Parameters<typeof spares>[0];
    expect(Object.fromEntries(spares(bag).map((r) => [r.name, r.prized]))).toEqual({ Reaver: true, Emberbrand: false });
  });

  it('two of a weapon make a giant as strong as they were, and a strong spare lifts one', () => {
    const bag = (blocks: Record<string, number>, weaponTemper: Record<string, number>) => ({ inventory: { blocks, tools: {}, magic: {} }, equipment: { weapon: null } as GameState['equipment'], weaponTemper });
    expect(forgeCopies(bag({ Reaver: 2 }, { Reaver: 6 }), 'Reaver')!.weaponTemper['Giant Reaver']).toBe(6);
    expect(forgeCopies(bag({ Reaver: 2 }, { Reaver: 6 }), 'Reaver')!.weaponTemper.Reaver, 'the next one is new').toBeUndefined();
    expect(forgeCopies(bag({ Reaver: 3 }, { Reaver: 6 }), 'Reaver')!.weaponTemper.Reaver).toBe(6);
    expect(forgeCopies(bag({ Reaver: 1, 'Giant Reaver': 1 }, { Reaver: 9, 'Giant Reaver': 2 }), 'Reaver')!.weaponTemper['Giant Reaver']).toBe(9);
    expect(forgeCopies(bag({ Reaver: 1, 'Giant Reaver': 1 }, { 'Giant Reaver': 2 }), 'Reaver')!.weaponTemper['Giant Reaver']).toBe(3);
  });

  it('the blade Mara makes of another is as strong as it was', () => {
    const s: Buyer = { coins: 9999, inventory: { blocks: { stone: 99, iron: 99, diamond: 99, wood: 99, coal: 99, gold: 99, Leather: 99, String: 99, 'Iron Nugget': 99, Emerald: 99 } }, equipment: { weapon: 'Iron Sword' }, weaponTemper: { 'Iron Sword': 4 } };
    const sold = buy(s, forgeOffers(s).find((o) => o.give === 'Diamond Sword')!);
    expect(sold.ok).toBe(true);
    expect([sold.state.equipment!.weapon, plusOf(sold.state.weaponTemper, 'Diamond Sword')]).toEqual(['Diamond Sword', 4]);
  });

  it('a save says only what there is', () => {
    expect(liveTempers({ 'Giant Reaver': 3, 'Iron Sword': 99, Nonsense: 4, 'Wooden Shield': 2, Reaver: -1, Emberbrand: 2.7 })).toEqual({ 'Giant Reaver': 3, 'Iron Sword': TEMPER_MAX, Emberbrand: 2 });
    expect(liveTempers(null)).toEqual({});
  });
});
