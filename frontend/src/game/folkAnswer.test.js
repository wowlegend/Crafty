import { describe, expect, it } from 'vitest';
import { canPlayerDamage } from '../combat/targeting.ts';
import { answerOf, swingAtFolk } from './folkAnswer.ts';

const folk = (over = {}) => ({ id: 1, type: 'villager', health: 120, position: { x: 0, y: 1, z: -2 }, ...over });
const AT = { x: 0, y: 1.6, z: 0 }, AHEAD = { x: 0, y: 0, z: -1 };
describe('a blow at the people of the land', () => {
  it('hurts nobody, and is answered: three times with a word, then with coins, once', () => {
    const e = folk(), coins = [], s = { addCoins: (n) => coins.push(n) };
    expect(canPlayerDamage(e)).toBe(false);
    const lines = [];
    for (let i = 0; i < 6; i++) { swingAtFolk([e], AT, AHEAD, i * 1000, s, false); lines.push(answerOf(e, i * 1000)); }
    expect(new Set(lines).size).toBe(5);
    expect(lines[3]).toBe('settler.struck.gift');
    expect(coins).toEqual([5]);
    expect(e.health).toBe(120);
    expect(answerOf(e, 60_000)).toBeNull();
  });
  it('is none in a fight, behind the back or out of reach', () => {
    const e = folk();
    swingAtFolk([e], AT, AHEAD, 1000, {}, true);
    swingAtFolk([e], AT, { x: 0, y: 0, z: 1 }, 1000, {}, false);
    swingAtFolk([folk({ position: { x: 0, y: 1, z: -6 } })], AT, AHEAD, 1000, {}, false);
    expect(answerOf(e, 1000)).toBeNull();
  });
});
