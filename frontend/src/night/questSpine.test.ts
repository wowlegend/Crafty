import { describe, expect, it } from 'vitest';
import { currentBeat, onward, sanitizeSpine } from './questSpine.ts';

describe('how the story begins', () => {
  it('is Old Pike, Mara, the first night, and then the missions have it', () => {
    let at = sanitizeSpine(null);
    const seen = [];
    while (currentBeat(at)) { seen.push(currentBeat(at)); at = onward(at); }
    expect(seen).toEqual(['pike', 'shield', 'night']);
    expect(onward(at)).toBe(at);
  });
  it('a save keeps its place; one from when there were six beats stands past the night if it had got that far; junk starts over', () => {
    expect([0, 1, 2, 3, 4, 5, 6].map((index) => sanitizeSpine({ index, accepted: true, done: false }).index)).toEqual([0, 1, 2, 3, 3, 3, 3]);
    for (const junk of [undefined, 7.5, { index: -1 }, { index: '2' }, [], 'x']) expect(sanitizeSpine(junk)).toEqual({ index: 0 });
    expect(sanitizeSpine(null, ['first_blood'])).toEqual({ index: 1 });
  });
});
