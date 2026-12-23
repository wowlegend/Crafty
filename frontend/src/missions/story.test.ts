import { describe, expect, it } from 'vitest';
import { STORY, dueIn, giantEnds, treasureTaken, wonWorld } from './story.ts';
import { MISSIONS } from './list.ts';

describe('the order the missions are told in', () => {
  it('each waits for the one before it, and the first for none', () => {
    expect(dueIn('bell', undefined)).toBe(true);
    expect(dueIn('mirror', { bell: { power: true } })).toBe(false);
    expect(dueIn('mirror', { bell: { done: true } })).toBe(true);
  });
  it('one still being made holds nobody up', () => {
    expect(dueIn('maps', { mirror: { done: true } }, ['bell', 'mirror', 'maps'])).toBe(true);
    expect(dueIn('maps', { bell: { done: true } }, ['bell', 'mirror', 'maps'])).toBe(false);
  });
  it('every mission has its place in the story, once', () => {
    expect(MISSIONS.map((m) => m.id)).toEqual(STORY.filter((id) => MISSIONS.some((m) => m.id === id)));
  });
});

describe('what ends the story', () => {
  it('is the giant exactly when the giant is in the game', () => {
    expect(giantEnds(), 'turn story.ts GIANT_IS_LIVE with the giant\'s line in list.ts').toBe(MISSIONS.some((m) => m.id === 'giant'));
  });
  it('a treasure taken is a world won, whatever its flag says', () => {
    expect(treasureTaken({ giant: { done: true } })).toBe(true);
    expect(treasureTaken({ giant: { done: 'yes' }, bell: { done: true } })).toBe(false);
    expect(wonWorld(false, { giant: { done: true } })).toBe(true);
    expect(wonWorld(undefined, undefined)).toBe(false);
  });
});
