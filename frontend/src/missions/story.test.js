import { describe, expect, it } from 'vitest';
import { STORY, dueIn } from './story.js';
import { MISSIONS } from './list.js';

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
