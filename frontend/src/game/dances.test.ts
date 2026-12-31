// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { beatMs, dance, dancerBy, dances, dancesKnown, hops, learnDances, ownDance, setRound } from './dances.ts';

const at = (x: number) => ({ x, y: 0, z: 0 }), night = (n: number) => ({ nightCount: n, isDay: true }) as Parameters<typeof learnDances>[0];
beforeEach(() => localStorage.clear());
afterEach(() => { dance(null); dancerBy(0, 0, 1e9, 1e12); });

describe('dances', () => {
  it('gives three to anybody and one for each of the first nights held, which another world does not take away', () => {
    expect(dancesKnown().map((d) => d.id)).toEqual(['jig', 'twist', 'hen']);
    expect(learnDances(night(0))).toEqual([]);
    const first = learnDances(night(9));
    expect(first.length).toBeGreaterThan(3);
    expect(learnDances(night(9))).toEqual([]);
    expect(learnDances(night(0))).toEqual([]);
    expect(dancesKnown().length).toBe(3 + first.length);
  });
  it('keeps everybody who does one dance in step, and starts it anew once nobody does', () => {
    expect(dances('own', 'jig', at(0), 1000)).toBe(0);
    dances('own', 'jig', at(0), 1300);
    expect(dances('friend', 'jig', at(3), 1400)).toBe(400);
    expect(dances('other', 'hen', at(5), 1400)).toBe(0);
    expect(dancerBy(3.4, 0, 10, 1400)).toMatchObject({ id: 'jig', ms: 400 });
    expect(dancerBy(3.4, 0, 10, 9000)).toBeNull();
    expect(dances('friend', 'jig', at(3), 9000)).toBe(0);
  });
  it('is over for all as its dancer stops', () => {
    dance('twist'); dances('own', 'twist', at(0), 50);
    dance(null);
    expect(ownDance()).toBeNull();
    expect(dancerBy(0, 0, 10, 60)).toBeNull();
  });
  it('has a creature down on every beat, and facing as it did before after eight', () => {
    setRound('jig', 2000);
    const each = beatMs('jig'), o = { up: 0, lean: 0, turn: 0 };
    expect(each).toBe(500);
    for (let b = 0; b <= 8; b++) expect(hops(b * each, each, o).up).toBeCloseTo(0, 5);
    expect(hops(0.5 * each, each, o).up).toBeCloseTo(1, 5);
    expect(hops(5 * each, each, o).turn).toBe(0);
    expect(hops(7.999 * each, each, o).turn).toBeCloseTo(Math.PI * 2, 2);
  });
});
