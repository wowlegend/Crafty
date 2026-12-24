import { describe, expect, it } from 'vitest';
import { A_DAY, AWAKE_MS, count, FILLED, MOST_WORLDS, pick, spent, type Known, type Used } from '../../cloud/budget.ts';
import { makeRules } from '../../src/open/rules.ts';

const T = Date.UTC(2026, 11, 24, 12);
const worlds = (...people: number[]) => new Map<string, Known>(people.map((n, i) => [`open-${i + 1}`, { people: n, at: T }]));

describe('where a newcomer goes', () => {
  it('is the fullest world with room, then one asleep, then a new one, and nowhere when the house is full', () => {
    expect(pick(worlds(3, 9, FILLED), T)).toBe('open-2');
    expect(pick(worlds(FILLED, 0), T)).toBe('open-2');
    expect(pick(worlds(FILLED), T)).toBe('open-2');
    expect(pick(worlds(...Array.from({ length: MOST_WORLDS }, () => FILLED)), T)).toBeNull();
  });
  it('is not kept from a world that went silent with people in it', () => {
    expect(pick(worlds(FILLED), T + AWAKE_MS * 3)).toBe('open-1');
  });
});

describe('what a day may cost', () => {
  const after = (turns: number, words: number) => { let u: Used | undefined; for (let i = 0; i < turns; i++) u = count(u, words, T); return u; };
  it('ends at the hours or the words, whichever comes first, and begins again the next day', () => {
    const hours = after(A_DAY.hours * 12, 0), words = after(1, A_DAY.words);
    expect([spent(after(A_DAY.hours * 12 - 1, 0), T), spent(hours, T), spent(words, T)]).toEqual([false, true, true]);
    expect(spent(hours, T + 86_400_000)).toBe(false);
  });
  it('is at most four dollars', () => {
    expect(A_DAY.hours * 460.8 * 12.5e-6 + (A_DAY.words / 20) * 0.15e-6).toBeLessThan(4);
  });
});

describe('what strangers may do to a world', () => {
  const at = (x: number, z = 100) => `${x}_40_${z}`;
  const rules = makeRules([[at(100), 3, 'ann']], [[at(100), 'ann']]);
  it('leaves what another built alone, and the ground next to it', () => {
    expect([rules.mayDig('bob', at(100), 0, 3), rules.mayDig('bob', at(103), 3, 0), rules.mayDig('bob', at(104), 3, 0), rules.mayDig('ann', at(100), 0, 3)]).toEqual([false, false, true, true]);
  });
  it('lets nobody build in the village, or open another\'s chest', () => {
    expect([rules.mayDig('bob', at(10, 10), 3, 0), rules.mayOpen('bob', at(100)), rules.mayOpen('ann', at(100))]).toEqual([false, false, true]);
  });
});
