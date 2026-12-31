// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { dance, dancerBy, dancesKnown, nextDance, rests, SINGER } from './dances.ts';
import { settlerOf } from '../utils/settlerOf.ts';
import { meets, SONG } from './settlers.ts';

const hero = (more = {}) => {
  const s = { isDay: true, isAlive: true, playerHealth: 40, maxHealth: 100, coins: 0, healPlayer: (n: number) => { s.playerHealth = Math.min(s.maxHealth, s.playerHealth + n); }, addCoins: (n: number) => { s.coins += n; }, ...more };
  return s;
};
const one = (id: number) => ({ id, position: { x: 0, y: 0, z: 0 } }) as never as Parameters<typeof meets>[0];
afterEach(() => { dance(null); rests(`${SINGER}7`); localStorage.clear(); });

describe('who walks the roads', () => {
  it('is one of four for life', () => {
    expect([0, 1, 2, 3, 4, 7, -6].map(settlerOf)).toEqual([0, 1, 2, 3, 0, 3, 2]);
    expect(meets(one(4), 1, hero() as never, 0, vi.fn())).toBeNull();
  });
  it('the pedlar has a cup for the hurt, one each', () => {
    const e = one(2), s = hero();
    expect(meets(e, 9, s as never, 0, vi.fn())).toBeNull();
    expect(meets(e, 2, s as never, 10, vi.fn())).toBe('settler.tea');
    expect(s.playerHealth).toBe(90);
    s.playerHealth = 10;
    expect(meets(e, 2, s as never, 20, vi.fn())).toBe('settler.tea');
    expect(meets(e, 2, s as never, 9000, vi.fn())).toBeNull();
    expect(s.playerHealth).toBe(10);
    expect(meets(one(6), 2, hero({ playerHealth: 100 }) as never, 0, vi.fn())).toBe('settler.tea.well');
  });
  it('the singer sings by day for who comes near, and teaches who dances with her the next they lack', () => {
    const e = one(7), s = hero(), teaches = vi.fn(), next = nextDance()!;
    expect(meets(e, 30, s as never, 1000, teaches)).toBeNull();
    expect(e.sings).toBeFalsy();
    meets(e, 12, s as never, 2000, teaches);
    expect([e.sings, e.doing]).toEqual([true, 'sing']);
    expect(dancerBy(0, 5, 20, 2000)).toMatchObject({ id: SONG, who: `${SINGER}7` });
    expect(meets(e, 2, s as never, 3000, teaches)).toBe('settler.song');
    dance('hen');
    expect(meets(e, 2, s as never, 4000, teaches)).toBeNull();
    expect(dancesKnown().map((d) => d.id)).not.toContain(next);
    expect(meets(e, 2, s as never, 10_500, teaches)).toBe('settler.song.learnt');
    expect(teaches.mock.calls).toEqual([[next]]);
    expect(dancesKnown().map((d) => d.id)).toContain(next);
    expect(meets(e, 2, s as never, 40_000, teaches), 'one from each').toBeNull();
    expect(teaches).toHaveBeenCalledOnce();
    expect(meets(e, 2, { ...s, isDay: false } as never, 41_000, teaches)).toBeNull();
    expect(e.sings).toBe(false);
  });
  it('and pays who has them all', () => {
    localStorage.setItem('crafty.dances', 'shuffle,roof,fox,golem,floor,top');
    const e = one(7), s = hero();
    dance('jig');
    meets(e, 2, s as never, 1000, vi.fn());
    expect(meets(e, 2, s as never, 8000, vi.fn())).toBe('settler.song.all');
    expect(s.coins).toBe(5);
  });
});
