// The blade's own slant (src/fight/contact.ts slantOf), over every weapon's moves as they ship.
import { expect, it } from 'vitest';
import { slantOf } from '../../src/fight/contact.ts';
import type { Move } from '../../src/fight/types.ts';
import { KITS, STYLES } from './kits.ts';

const cut = (from: number[], to: number[]): Move => ({ id: 'x', clip: 'light1', live: [[100, 200]], next: 1, out: 1, end: 300, step: [], turn: 0, edge: [0, 1], path: [[0, 0, 1, 0, from[0], from[1], from[2]], [100, 0, 1, 0, from[0], from[1], from[2]], [200, 0, 1, 0, to[0], to[1], to[2]]], blow: { damage: 1, force: 2, poise: 1, kind: 'edge' } } as unknown as Move);

it('a cut leans as its bearer sees it, whichever way along it the blade goes', () => {
  // Body space: x is the bearer's own left.
  expect(slantOf(cut([1, 0, 0.2], [-1, 0, 0.2])), 'level, left to right').toBeCloseTo(0);
  expect(slantOf(cut([1, -1, 0], [-1, 1, 0])), 'up to the right').toBeCloseTo(Math.PI / 4);
  expect(slantOf(cut([-1, 1, 0], [1, -1, 0])), 'down from the right').toBeCloseTo(Math.PI / 4);
  expect(slantOf(cut([1, 1, 0], [-1, -1, 0])), 'down from the left').toBeCloseTo(-Math.PI / 4);
  expect(slantOf(cut([0, 0, 0.5], [0, 0, 1])), 'a thrust').toBe(0);
});

it('the cuts of a string do not all lean the same way', () => {
  for (const s of STYLES) {
    const leans = Object.entries(KITS[s]).filter(([k]) => /^light\d/.test(k)).map(([, m]) => slantOf(m));
    if (s !== 'spear') expect(Math.max(...leans) - Math.min(...leans), s).toBeGreaterThan(0.5);
  }
});
