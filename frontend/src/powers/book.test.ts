import { describe, expect, it } from 'vitest';
import { atLevel, choicesNow, choose, fromOld, gain, heartsOf, liveBook, newBook, offered, wearHeart, wearRune, type Book } from './book.ts';
import { FAMILIES, PLACES, TIERS, runeOf, type Rune } from './runes.ts';

const seeded = (n = 7) => () => { n = (n * 16807) % 2147483647; return n / 2147483647; };

describe('what a level gives', () => {
  it('every place and element by level eight, a choice for each place, then a choice a level', () => {
    const b = atLevel(newBook(), 1, 8);
    expect(b.open).toEqual(['fire', 'frost', 'storm', 'void']);
    expect([...b.owed].sort()).toEqual([...PLACES].sort());
    expect(atLevel(b, 8, 11).owed.slice(7)).toEqual(['any', 'any', 'any']);
  });
  it('a new place offers three different families, and what is taken is worn at once', () => {
    let b = offered(atLevel(newBook(), 1, 2), 2, seeded());
    expect(b.offer).toHaveLength(3);
    expect(new Set(b.offer!.map((r) => r.split('-')[0])).size).toBe(3);
    const pick = b.offer![1];
    b = choose(b, pick, 2);
    expect(b.worn.spell).toBe(pick);
    expect(b.owed).toEqual([]);
    expect(choose(b, 'steel-kill', 2)).toBe(b); // nothing is on offer
  });
  it('what is taken for a place that is full goes in too, and what was there is kept', () => {
    const b = choose({ ...gain(newBook(), 'steel-blow', 9), owed: ['any'], offer: ['wild-blow', 'many-kill', 'pull-guard'] }, 'wild-blow', 9);
    expect([b.worn.blow, b.owned['steel-blow']]).toEqual(['wild-blow', 1]);
    expect(gain(b, 'pull-blow', 9).worn.blow).toBe('wild-blow'); // one that is only found waits
  });
  it('a rune taken before its place is open goes in as the place opens, and none does that was taken out by hand', () => {
    let b = choose({ ...newBook(), owed: ['spell'], offer: ['weave-spell', 'pull-spell', 'wild-spell'] }, 'pull-spell', 1);
    expect(b.worn).toEqual({});
    b = atLevel(b, 1, 3);
    expect(b.worn).toEqual({ spell: 'pull-spell' });
    expect(atLevel(wearRune(b, 'spell', null), 3, 5).worn).toEqual({});
  });
  it('the same three stay on offer until one is taken', () => {
    const b = offered(atLevel(newBook(), 1, 2), 2, seeded());
    expect(offered(b, 2, seeded(99)).offer).toEqual(b.offer);
  });
  it('a player who has everything as great as it gets is offered nothing, and owes nothing', () => {
    const owned = Object.fromEntries(PLACES.flatMap((p) => FAMILIES.map((f) => [runeOf(f, p), TIERS])));
    const b = offered({ ...newBook(), owned, owed: ['any', 'kill'] }, 20);
    expect(b.offer).toBeNull();
    expect(b.owed).toEqual([]);
  });
  it('fifty choices never offer one rune twice at once, nor one that is full', () => {
    const r = seeded(3);
    let b = { ...atLevel(newBook(), 1, 60) };
    for (let i = 0; i < 50; i++) {
      b = offered(b, 60, r);
      if (!b.offer) break;
      expect(new Set(b.offer).size).toBe(b.offer.length);
      for (const o of b.offer) expect((b.owned as Record<string, number>)[o] ?? 0).toBeLessThan(TIERS);
      b = choose(b, b.offer[i % b.offer.length], 60);
    }
  });
});

describe('the Heart', () => {
  it('three of a family wake its Heart, and it goes back to the beast when they are taken out', () => {
    let b = newBook();
    for (const p of ['blow', 'heavy', 'spell'] as const) b = gain(b, runeOf('steel', p), 9);
    expect(heartsOf(b)).toContain('blade');
    expect(b.heart).toBe('blade');
    b = wearRune(b, 'heavy', null);
    expect(b.heart).toBe('beast');
  });
  it('one won from a boss stays on as three runes wake another, and one whose runes are out gives way to one that is still awake', () => {
    let b: Book = { ...newBook(), won: ['dragon'], heart: 'dragon' };
    for (const p of ['blow', 'heavy', 'spell'] as const) b = gain(b, runeOf('steel', p), 9);
    expect([b.heart, heartsOf(b).includes('blade')]).toEqual(['dragon', true]);
    expect(wearRune(b, 'heavy', null).heart).toBe('dragon');
    b = wearHeart(b, 'blade');
    for (const p of ['great', 'dodge', 'guard'] as const) b = gain(b, runeOf('pull', p), 9);
    expect(b.heart).toBe('void');
    expect(wearRune(b, 'guard', null).heart).toBe('blade');
  });
  it('a second copy makes a rune greater, three times at most', () => {
    let b = newBook();
    for (let i = 0; i < 5; i++) b = gain(b, 'wild-kill', 9);
    expect(b.owned['wild-kill']).toBe(TIERS);
  });
});

describe('an old save', () => {
  it('keeps every element, and every talent rank comes back as a choice', () => {
    const b = fromOld(12, { wildheart_roar: 1, wildheart_endurance: 3, voidhand_grasp: 1, voidhand_reach: 2, elemancer_imbue: 1, elemancer_chain: 2, soulbind_snare: 1, soulbind_wide: 1 }, 3);
    expect(b.open).toHaveLength(4);
    expect(b.owed).toHaveLength(15);
    expect(b.was).toMatchObject({ points: 3 });
  });
  it('of level 1 keeps the choice it is owed until the first place is open to put it in', () => {
    let b = offered(fromOld(1, { wildheart_roar: 1 }, 0), 1);
    expect([b.owed, b.offer, choicesNow(b, 1)]).toEqual([['any'], null, 0]);
    b = atLevel(b, 1, 2);
    expect(choicesNow(b, 2)).toBe(2);
    for (let i = 0; i < 2; i++) { b = offered(b, 2); b = choose(b, b.offer![0], 2); }
    expect(Object.values(b.owned).reduce((n, k) => n + k!, 0)).toBe(2);
  });
  it('a level gives at least what a new player of that level has', () => {
    expect(fromOld(9, {}, 0).owed).toEqual(atLevel(newBook(), 1, 9).owed);
    expect(fromOld(NaN, null, NaN).owed).toEqual([]);
  });
});

describe('a saved book', () => {
  it('comes back as it was', () => {
    let b = offered(atLevel(newBook(), 1, 9), 9, seeded());
    b = offered(choose(b, b.offer![0], 9), 9, seeded(5));
    expect(liveBook(JSON.parse(JSON.stringify(b)))).toEqual(b);
  });
  it('anything it cannot hold is left out', () => {
    expect(liveBook(undefined)).toBeNull();
    expect(liveBook([])).toBeNull();
    const b = liveBook({ open: ['frost', 'nonsense'], owned: { 'steel-blow': 9, constructor: 2, 'steel-nose': 1 }, worn: { blow: 'steel-blow', heavy: 'steel-heavy', kill: 'steel-blow' }, heart: 'giant', owed: ['any', 'x', 'kill'], offer: ['a-b'] })!;
    expect(b).toEqual({ open: ['fire', 'frost'], owned: { 'steel-blow': TIERS }, worn: { blow: 'steel-blow' }, heart: 'beast', won: [], owed: ['any', 'kill'], offer: null });
    expect(b.owned as Record<Rune, number>).not.toHaveProperty('constructor');
  });
});
