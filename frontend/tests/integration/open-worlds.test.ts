import { describe, expect, it } from 'vitest';
import { A_DAY, AGENTS_A_WORLD, ALONE_MS, aloneSpent, AWAKE_MS, count, FILLED, MOST_AGENTS, MOST_WORLDS, pick, PRICE, spent, takesAgent, type Known } from '../../cloud/budget.ts';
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

describe('where an agent goes', () => {
  const with_ = (...of: [people: number, agents: number][]) => new Map<string, Known>(of.map(([people, agents], i) => [`open-${i + 1}`, { people, agents, at: T }]));
  it('is to people who have a place for one more, and else to a world of its own while agents have a share of the day', () => {
    const w = with_([9, AGENTS_A_WORLD], [3, 1], [2, 2]);
    expect([pick(w, T, { mayWake: true }), pick(with_([2, 2]), T, { mayWake: false }), pick(with_([2, 2], [0, 0]), T, { mayWake: true })]).toEqual(['open-2', null, 'open-1']);
  });
  it('is nowhere when there are sixty', () => {
    const w = with_(...Array.from({ length: MOST_AGENTS / AGENTS_A_WORLD }, (): [number, number] => [7, AGENTS_A_WORLD]), [1, 0]);
    expect([pick(w, T, { mayWake: true }), pick(w, T), takesAgent(w, 'open-11', T, true)]).toEqual([null, 'open-1', false]);
  });
  it('is back where it was, but wakes no world when agents had their share', () => {
    const w = with_([0, 0], [2, 1], [1, 1]);
    expect(['open-1', 'open-2', 'open-3'].map((n) => takesAgent(w, n, T, false))).toEqual([false, true, false]);
    const used = count(undefined, { ms: ALONE_MS, words: 0, rows: 0 }, T, true);
    expect([aloneSpent(used, T), spent(used, T), aloneSpent(used, T + 86_400_000)]).toEqual([true, false, false]);
  });
});

describe('what a day may cost', () => {
  const none = { ms: 0, words: 0, rows: 0 };
  it('ends at whichever limit comes first, and begins again the next day', () => {
    for (const k of ['ms', 'words', 'rows'] as const) {
      const near = count(undefined, { ...none, [k]: A_DAY[k] - 1 }, T), over = count(near, { ...none, [k]: 1 }, T);
      expect([spent(near, T), spent(over, T), spent(over, T + 86_400_000)], k).toEqual([false, true, false]);
    }
  });
  it('is at most eight dollars, were all three used up', () => {
    expect(A_DAY.ms * PRICE.ms + A_DAY.words * PRICE.words + A_DAY.rows * PRICE.rows).toBeLessThan(8);
  });
});

describe('what strangers may do to a world', () => {
  const at = (x: number, z = 100) => `${x}_40_${z}`;
  const rules = makeRules([[at(100), 3, 'ann']], [[at(100), 'ann']]);
  it('leaves what another built alone, and the ground next to it', () => {
    expect([rules.mayDig('bob', at(100), 0, 3), rules.mayDig('bob', at(103), 3, 0), rules.mayDig('bob', at(104), 3, 0), rules.mayDig('ann', at(100), 0, 3)]).toEqual([false, false, true, true]);
  });
  it('lets a hand change so many cells at once and no more, and gives them back with time', () => {
    let now = 0;
    const r = makeRules([], [], () => now), dig = (n: number) => Array.from({ length: n }, (_, i) => r.mayDig('eve', at(200 + i), 3, 0)).filter(Boolean).length;
    expect(dig(1000)).toBe(600);
    now = 10_000;
    expect(dig(1000)).toBe(50);
  });
  it('gives a chest to whoever put it there, twenty a player, and the cell to the next', () => {
    const r = makeRules([], []);
    for (let i = 0; i < 30; i++) r.dug('ann', [[at(300 + i), 3]]);
    expect([r.mayOpen('ann', at(299)), Array.from({ length: 30 }, (_, i) => r.mayOpen('ann', at(300 + i))).filter(Boolean).length]).toEqual([false, 20]);
    r.dug('ann', [[at(300), 0]]);
    r.dug('bob', [[at(300), 3]]);
    expect([r.mayOpen('ann', at(300)), r.mayOpen('bob', at(300))]).toEqual([false, true]);
  });
  it('lets nobody build in the village, or open another\'s chest', () => {
    expect([rules.mayDig('bob', at(10, 10), 3, 0), rules.mayOpen('bob', at(100)), rules.mayOpen('ann', at(100))]).toEqual([false, false, true]);
  });
});
