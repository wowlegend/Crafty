import { expect, it } from 'vitest';
import { EARSHOT_M, nothingTold, readingTime, stands } from './words.ts';

const run = (told: ReturnType<typeof nothingTold>, kind: 'says' | 'card', seconds: number, fight: boolean, here = { x: 0, z: 0 }) => {
  let is: ReturnType<typeof stands> = null;
  for (let t = 0; t < seconds; t += 0.25) { is = stands(kind, told, 8, fight, here, 0.25); if (!is) return null; }
  return is;
};

it('a longer text stands longer, and Chinese by its characters', () => {
  expect(readingTime('The vein is yours')).toBe(4.5);
  expect(readingTime('a'.repeat(100))).toBeGreaterThan(9);
  expect(readingTime('\u706b'.repeat(40))).toBeGreaterThan(9);
  expect(readingTime('a'.repeat(900))).toBe(13);
});

it('what somebody says goes when it has been read, or when the player walks off', () => {
  const t = nothingTold({ x: 0, z: 0 });
  expect(run(t, 'says', 7, false)).toBe('whole');
  expect(run(t, 'says', 2, false)).toBeNull();
  const u = nothingTold({ x: 0, z: 0 });
  expect(run(u, 'says', 1, false, { x: EARSHOT_M - 1, z: 0 })).toBe('whole');
  expect(run(u, 'says', 1, false, { x: EARSHOT_M + 1, z: 0 })).toBeNull();
});

it('a fight takes a speech away at once and a card down to a line, and an unread one comes back after it', () => {
  const says = nothingTold({ x: 0, z: 0 });
  run(says, 'says', 1, false);
  expect(run(says, 'says', 5, true)).toBe('waits');
  expect(run(says, 'says', 1, false)).toBe('whole');
  const card = nothingTold(null);
  run(card, 'card', 1, false);
  expect(run(card, 'card', 1, true)).toBe('line');
  expect(run(card, 'card', 8, true)).toBe('waits');
  expect(run(card, 'card', 1, false)).toBe('whole');
});

it('what was read half through, or has waited a minute, does not come back', () => {
  const read = nothingTold(null);
  run(read, 'card', 5, false);
  expect(run(read, 'card', 0.25, true)).toBeNull();
  expect(run(nothingTold(null), 'card', 70, true)).toBeNull();
});
