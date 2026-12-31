// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { beatMs, dance, dancerBy, dances, dancesKnown, hops, learnDances, ownDance, OWN, rests, setRound } from './dances.ts';

const at = (x: number) => ({ x, z: 0 }), night = (n: number) => ({ nightCount: n, isDay: true }) as Parameters<typeof learnDances>[0];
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
    expect(dances('friend', 'jig', at(3), 1400), 'a hitch of the page begins nothing anew').toBe(400);
    expect(dances('other', 'hen', at(5), 1400)).toBe(0);
    expect(dancerBy(3.4, 0, 10, 1400)).toMatchObject({ id: 'jig', ms: 400 });
    expect(dancerBy(3.4, 0, 10, 9000)).toBeNull();
    expect(dances('friend', 'jig', at(3), 9000)).toBe(0);
  });
  it('lets a guest learn one for a night they were there for, and none for the nights of others', () => {
    expect(learnDances(night(9), false)).toEqual([]);
    expect(learnDances(night(9), true)).toEqual(['shuffle']);
    expect(learnDances(night(10), true)).toEqual(['roof']);
  });
  it('plays one\'s own tune before a nearer one, and goes over to another only when that is clearly nearer', () => {
    dances(OWN, 'jig', at(0), 10); dances('friend', 'hen', at(4), 10);
    expect(dancerBy(4, 0, 30, 20, null, OWN)?.id).toBe('jig');
    dance(null);
    dances('other', 'twist', at(0), 10);
    expect([dancerBy(2.4, 0, 30, 20, 'twist')?.id, dancerBy(4, 0, 30, 20, 'twist')?.id]).toEqual(['twist', 'hen']);
    rests('friend');
    expect(dancerBy(4, 0, 30, 20, 'twist')?.id).toBe('twist');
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
