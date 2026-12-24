import { describe, expect, it } from 'vitest';
import { STORY, dragonFell, dueIn, treasureTaken } from './story.ts';
import { MISSIONS } from '../missions/list.ts';

describe('the order the missions are told in', () => {
  it('each waits for the one before it, and the first for none', () => {
    expect(dueIn('bell', undefined)).toBe(true);
    expect(dueIn('mirror', { bell: { power: true } })).toBe(false);
    expect(dueIn('mirror', { bell: { done: true } })).toBe(true);
  });
  it('one still being made holds nobody up', () => {
    expect(dueIn('maps', { bell: { done: true }, mirror: { done: true } }, ['bell', 'mirror', 'maps'])).toBe(true);
    expect(dueIn('maps', { bell: { done: true } }, ['bell', 'mirror', 'maps'])).toBe(false);
  });
  it('every mission has its place in the story, once', () => {
    // The Ember Rift is no part of the story: it is open from the start.
    expect(MISSIONS.map((m) => m.id).filter((id) => id !== 'rift')).toEqual(STORY.filter((id) => MISSIONS.some((m) => m.id === id)));
  });
  it('the giant waits for the missions and for the dragon, whichever falls first', () => {
    const built = ['bell', 'maps', 'dragon', 'giant'], done = { done: true };
    expect(dueIn('giant', { bell: done, maps: done }, built)).toBe(false);
    expect(dueIn('giant', { bell: done, dragon: done }, built)).toBe(false);
    expect(dueIn('giant', { bell: done, maps: done, dragon: done }, built)).toBe(true);
  });
  it('a dragon slain in any older save still counts', () => {
    expect([{}, { bossTier: 0 }].some(dragonFell)).toBe(false);
    expect([{ bossTier: 1 }, { bossDefeated: true }, { gameWon: true }].every(dragonFell)).toBe(true);
  });
});

describe('what ends the story', () => {
  it('a treasure taken is a world won, whatever its flag says', () => {
    expect(treasureTaken({ giant: { done: true } })).toBe(true);
    expect(treasureTaken({ giant: { done: 'yes' }, bell: { done: true } })).toBe(false);
    expect(treasureTaken(undefined)).toBe(false);
  });
});
