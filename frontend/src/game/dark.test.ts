import { describe, expect, it } from 'vitest';
import { depthOf, FIRST_DARK, heldNow, heldTo, isDark, leavesAt, liveDark, marksOf, picked, paysAt, prizeOf, RULES, STEPS } from './dark.ts';
import { evened, xpForLevel } from './progression.ts';

describe('how deep the dark goes', () => {
  it('twenty steps, each with a name of its own and something it changes', () => {
    expect(RULES).toHaveLength(STEPS);
    expect(new Set(RULES.map(([id]) => id)).size).toBe(STEPS);
    for (let n = 1; n <= STEPS; n++) expect(depthOf({ step: n }), RULES[n - 1][0]).not.toEqual(depthOf({ step: n - 1 }));
  });

  it('a night held opens the next step, and no other way does', () => {
    let d = FIRST_DARK;
    expect(picked(d, 1)).toBeNull();
    for (let n = 0; n <= STEPS; n++) {
      d = heldNow(d);
      expect(heldTo(d)).toBe(n);
      expect(heldNow(d), 'held again, it opens nothing more').toBe(d);
      expect(picked(d, n + 2)).toBeNull();
      if (n < STEPS) d = picked(d, n + 1)!;
    }
    expect([picked(d, STEPS + 1), picked(d, -1), picked(d, 1.5), picked(d, 'x')]).toEqual([null, null, null, null]);
    expect(picked(d, 0), 'any step held may be gone back to').toMatchObject({ step: 0, open: STEPS });
    expect(marksOf(d)).toBe(4);
    expect(marksOf({ step: 0, open: 5, held: [0, 1, 2, 3, 4] }), 'four held is no mark').toBe(0);
    expect(marksOf({ step: 0, open: 6, held: [5] })).toBe(1);
  });

  it('pays more the deeper it is, and its lords leave better weapons', () => {
    expect([paysAt(0), paysAt(20)]).toEqual([1, 3]);
    expect([1, 4, 5, 6, 10, 11, 15, 20].map(prizeOf)).toEqual(['rare', 'rare', 'legendary', 'legendary', 'mythic', 'legendary', 'mythic', 'mythic']);
    expect([0, 1, 2, 5, 20].map(leavesAt)).toEqual([{ plus: 0 }, { plus: 1 }, { least: 'uncommon', plus: 2 }, { least: 'rare', plus: 5 }, { least: 'rare', plus: 20 }]);
  });

  it('an old save is asked for nothing, may begin as deep as its nights went, and has every prize still to win', () => {
    expect(liveDark(undefined, 0)).toEqual({ step: 0, open: 0, held: [] });
    expect(liveDark(undefined, 1)).toEqual({ step: 0, open: 0, held: [] });
    expect(liveDark(undefined, 13)).toEqual({ step: 0, open: 6, held: [] });
    expect(liveDark(null, 400)).toEqual({ step: 0, open: 10, held: [] });
    expect(heldNow({ step: 6, open: 6, held: [] })).toEqual({ step: 6, open: 7, held: [6] });
    expect(heldNow({ step: 2, open: 7, held: [6] }), 'one it went past is still to be held').toEqual({ step: 2, open: 7, held: [6, 2] });
  });

  it('a night that hardly touched the fire opens three, and none of those passed over is lost', () => {
    const d = heldNow({ step: 4, open: 4, held: [3] }, 0.95);
    expect(d).toEqual({ step: 4, open: 7, held: [3, 4] });
    expect(heldNow({ step: 4, open: 4, held: [3] }, 0.5).open).toBe(5);
    expect(heldNow({ step: 0, open: 0, held: [] }, 1).open, 'the first of all opens the page').toBe(1);
    expect(heldNow({ step: 19, open: 19, held: [] }, 1).open).toBe(STEPS);
    expect(heldNow(picked(d, 6)!).held).toEqual([3, 4, 6]);
  });

  it('a save comes back as it was, and nonsense as what is left of it', () => {
    const d = { step: 7, open: 9, held: [6, 7, 8] };
    expect(liveDark(d, 2)).toEqual(d);
    expect(liveDark({ step: 9, open: 3, held: [3, 'x', 3, 44] }), 'no deeper than it is open').toEqual({ step: 3, open: 3, held: [3] });
    expect(liveDark({ step: 'a', open: 900 })).toEqual({ step: 0, open: STEPS, held: [] });
    expect(isDark(d)).toBe(true);
    for (const bad of [{}, { ...d, step: -100 }, { ...d, step: 1e9 }, { ...d, step: 5.5 }, { ...d, open: null }, { ...d, open: 3 }, { ...d, held: [NaN] }, { ...d, held: 'x' }]) expect(isDark(bad), JSON.stringify(bad)).toBe(false);
  });
});

it('a level costs the same from the tenth on, so a rune is never more than a few nights away', () => {
  expect(xpForLevel(9)).toBeLessThan(xpForLevel(10));
  expect(new Set([10, 12, 20, 60].map(xpForLevel)).size).toBe(1);
  // Whoever was half way through a dear one is half way through a cheap one, and not five levels up.
  expect(evened(8, 700)).toBe(700);
  expect(evened(15, 100 * 1.5 ** 14 / 2)).toBe(Math.floor(xpForLevel(15) / 2));
  expect(evened(20, 1e9)).toBe(xpForLevel(20) - 1);
});
