import { describe, expect, it } from 'vitest';
import { PIECES, STORY, dragonFell, dueIn, treasureTaken } from './story.ts';
import { MISSIONS } from '../missions/list.ts';

const done = { done: true };

describe('the order the missions are told in', () => {
  it('each waits for the one before it, and the first for none', () => {
    expect(dueIn('bell', {})).toBe(true);
    expect(dueIn('mirror', { missions: { bell: { power: true } } })).toBe(false);
    expect(dueIn('mirror', { missions: { bell: done } })).toBe(true);
  });
  it('one still being made holds nobody up', () => {
    const built = (id: string) => ['bell', 'mirror', 'maps'].includes(id);
    expect(dueIn('maps', { missions: { bell: done, mirror: done } }, built)).toBe(true);
    expect(dueIn('maps', { missions: { bell: done } }, built)).toBe(false);
  });
  it('every mission has its place in the story, once', () => {
    // The Ember Rift and the Lantern Road are no part of the story: they are open beside it.
    expect(MISSIONS.map((m) => m.id).filter((id) => id !== 'rift' && id !== 'lanterns')).toEqual(STORY.filter((id) => MISSIONS.some((m) => m.id === id)));
  });
  it('the giant waits for the missions and for the dragon, whichever falls first', () => {
    const five = Object.fromEntries(PIECES.slice(0, 5).map((id) => [id, done]));
    expect(dueIn('giant', { missions: five })).toBe(false);
    expect(dueIn('giant', { missions: { ...five, maps: {} }, bossTier: 1 })).toBe(false);
    expect(dueIn('giant', { missions: five, bossTier: 1 })).toBe(true);
  });
  it('a dragon counts as slain by its falls, and not by the world being won: its treasure could once be taken first', () => {
    expect([{}, { bossTier: 0 }, { gameWon: true, missions: { giant: done } }].some(dragonFell)).toBe(false);
    expect([{ bossTier: 1 }, { bossDefeated: true }].every(dragonFell)).toBe(true);
  });
});

describe('what ends the story', () => {
  it('a treasure taken is a world won, whatever its flag says', () => {
    expect(treasureTaken({ giant: { done: true } })).toBe(true);
    expect(treasureTaken({ giant: { done: 'yes' }, bell: { done: true } })).toBe(false);
    expect(treasureTaken(undefined)).toBe(false);
  });
});
