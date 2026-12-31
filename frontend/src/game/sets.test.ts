// The suits off the lords of the dark: every lord gives a piece of one, in an order that ends, each piece is worn where it says, and its powers wake by what is on.
import { describe, expect, it } from 'vitest';
import { BODIES } from '../night/lords/rules.ts';
import { getItemSlot } from './equipment.ts';
import { isItemName } from '../data/items.ts';
import { awakeIn, liveTrophies, nightPace, SETS, SET_IDS, SET_OF_BODY, setOf, trophyOf, type Trophy } from './sets.ts';

const wearing = (...items: Trophy[]) => Object.fromEntries(items.map((i) => [getItemSlot(i), i]));

describe('what a lord leaves', () => {
  it('is known for every body a lord has, and every suit is off some lord', () => {
    expect(Object.keys(SET_OF_BODY).sort()).toEqual(Object.keys(BODIES).sort());
    expect(new Set(Object.values(SET_OF_BODY))).toEqual(new Set(SET_IDS));
  });
  it('is the next piece of its own suit, then of the one nearest whole, until all twelve are won', () => {
    const got = new Set<Trophy>(), next = (body: string) => { const t = trophyOf(body, (i) => got.has(i)); if (t) got.add(t); return t; };
    expect([1, 2, 3, 4].map(() => next('spider'))).toEqual(SETS.dusk);
    expect(setOf(next('skeleton'))).toBe('pale');
    expect(setOf(next('spider'))).toBe('pale'); // its own is whole: one that is begun, before one that is not
    for (let i = 0; i < 6; i++) expect(next('calderox')).not.toBeNull();
    expect(got.size).toBe(12);
    expect(next('calderox')).toBeNull();
  });
});

it('each piece is a thing of the bag, and the four of a suit go on four places', () => {
  for (const id of SET_IDS) {
    for (const i of SETS[id]) expect(isItemName(i), i).toBe(true);
    expect(new Set(SETS[id].map((i) => getItemSlot(i)))).toEqual(new Set(['offhand', 'boots', 'head', 'chest']));
  }
});

it('two pieces wake one power, four both, and pieces of two suits do not add up', () => {
  const [a, b, c, d] = SETS.cinder;
  expect([wearing(a), wearing(a, b), wearing(a, b, c), wearing(a, b, c, d)].map((e) => awakeIn(e, 'cinder'))).toEqual([0, 1, 1, 2]);
  expect(awakeIn(wearing(a, SETS.pale[1]), 'cinder')).toBe(0);
});

it('the pack runs faster by night alone', () => {
  const equipment = wearing(SETS.dusk[0], SETS.dusk[1]);
  expect(nightPace({ equipment, isDay: true })).toBe(1);
  expect(nightPace({ equipment, isDay: false })).toBeGreaterThan(1.1);
  expect(nightPace({ equipment: {}, isDay: false })).toBe(1);
});

it('a save tells whose each was, and nothing else gets in', () => {
  const [a, b] = SETS.pale;
  expect(liveTrophies({ [a]: [3, 4, 7], [b]: [1, 2], sword: [1, 2, 3] })).toEqual({ [a]: [3, 4, 7] });
  for (const bad of [null, undefined, 7, 'x', []]) expect(liveTrophies(bad)).toEqual({});
});
