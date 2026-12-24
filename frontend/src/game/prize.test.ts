import { describe, expect, it } from 'vitest';
import { prizeOf, worthPaying } from './prize.ts';

const who = (level: number, equipment: object, blocks: object = {}) => ({ level, equipment, inventory: { blocks, tools: {}, magic: {} } }) as never;

describe('a thing just won', () => {
  it('says what it changes against what is worn, the good first and the loss with it', () => {
    const p = prizeOf('Iron Helmet', { head: 'Golden Crown' })!;
    expect(p.gains).toEqual([{ key: 'strength', diff: 2 }, { key: 'armor', diff: 1 }, { key: 'intellect', diff: -10 }]);
    expect(p.shouts, 'worse than the crown').toBe(false);
  });
  it('shouts for a better one, for a relic and for a thing of legend, and never for a block', () => {
    expect(prizeOf('Iron Sword', { weapon: 'Stone Sword' })).toMatchObject({ shouts: true, gains: [{ key: 'blow', diff: 14 }, { key: 'strength', diff: 4 }, { key: 'agility', diff: 2 }] });
    expect(prizeOf('Glass Fang', {})).toMatchObject({ shouts: true, slot: 'relic', gains: [] });
    expect(prizeOf('Crown of the Dragon King', { head: 'Diamond Helmet' })?.shouts).toBe(true);
    expect(prizeOf('stone', {})).toBe(null);
  });
});

describe('what a quest pays', () => {
  const helmet = { item: 'Iron Helmet', count: 1 } as const;
  it('is what it promises to one who can use it', () => {
    expect(worthPaying(helmet, who(3, { head: 'Leather Helmet' }))).toEqual(helmet);
    expect(worthPaying({ item: 'Health Potion', count: 2 }, who(3, {}))).toEqual({ item: 'Health Potion', count: 2 });
  });
  it('is never worse than what is worn or lies in the bag: the next one up, or stuff for the forge', () => {
    expect(worthPaying(helmet, who(8, { head: 'Iron Helmet' }))).toEqual({ item: 'Diamond Helmet', count: 1 });
    expect(worthPaying(helmet, who(8, {}, { 'Iron Helmet': 1 }))).toEqual({ item: 'Diamond Helmet', count: 1 });
    expect(worthPaying(helmet, who(3, { head: 'Iron Helmet' }))).toEqual({ item: 'Star Fragment', count: 1 });
    expect(worthPaying(helmet, who(12, { head: 'Crown of the Dragon King' }))).toEqual({ item: 'Star Fragment', count: 3 });
  });
});
