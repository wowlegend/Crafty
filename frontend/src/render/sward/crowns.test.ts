import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { crowns, thickOn } from './crowns.ts';
import { levelShares } from '../trees/forest.ts';
import { TREES, TREE_WORDS, TWIGS } from './leafShaders.ts';
import { TWIG_WORDS } from './twigs.ts';
import { growTree } from '../trees/growTree.ts';

const whole = new Uint32Array(crowns.data.buffer), EYE = { x: 0, y: 0, z: 0 };
const tree = (x: number) => ({ shape: 'oak-0', data: [x, 0, 0, 1, 1, 0, 0, 0, 0, 1, 0.5, 1] });
const frame = (trees: ReturnType<typeof tree>[]) => { crowns.begin(EYE); const all = trees.map((t) => crowns.add(t, 1)); crowns.end(); return all; };
/** Which places this frame's trees are remembered by. */
const places = () => Array.from({ length: crowns.count }, (_, i) => whole[i * TREE_WORDS + 14]);

beforeEach(() => { frame([]); crowns.shape('oak-0', new Uint32Array(TWIGS * 3 * TWIG_WORDS)); });

test('a tree keeps its places while it is near, and nobody else has them', () => {
  const a = tree(3), b = tree(6);
  frame([a, b]);
  const before = places();
  expect(new Set(before).size).toBe(before.length);
  frame([b, a]);
  expect(new Set(places())).toEqual(new Set(before));
});

test('places come back from trees that have gone, however many come and go', () => {
  for (let i = 0; i < TREES * 2; i++) expect(frame([tree(3 + (i % 5)), tree(9)])).toEqual([true, true]);
});

test('a tree on its way from one shape to the next wears all its leaves once, wherever on that way it is', () => {
  const a = tree(3), at = [23, 110] as [number, number];
  for (let d = 15; d < 32; d += 0.5) {
    const [, share, next, rest] = levelShares(d, at);
    crowns.begin(EYE);
    crowns.add(a, share);
    const { count } = crowns;
    if (next >= 0) crowns.add(a, rest);
    crowns.end();
    expect(crowns.count).toBe(count);
    expect(crowns.data[11], `${d} m`).toBeCloseTo(1);
  }
});

test('far off fewer twigs stand for the whole crown', () => {
  const twigs = () => { let n = 0; for (let i = 0; i < crowns.count; i++) n += whole[i * TREE_WORDS + 13]; return n; };
  frame([tree(3)]);
  const near = twigs();
  frame([tree(90)]);
  expect(twigs()).toBeLessThan(near / 2);
});

test('with no room left a tree is told so', () => {
  const room = Math.floor(TREES / 3);
  expect(frame(Array.from({ length: room + 1 }, () => tree(3))).lastIndexOf(true)).toBe(room - 1);
});

afterEach(() => { vi.unstubAllGlobals(); });
test('every tier but the lowest wears blades and leaves, until the address asks for more or for none', () => {
  expect((['low', 'med', 'high'] as const).map(thickOn)).toEqual([false, true, true]);
  vi.stubGlobal('location', { search: '?grass=thick' });
  expect(thickOn('low')).toBe(true);
  vi.stubGlobal('location', { search: '?grass=plain' });
  expect(thickOn('high')).toBe(false);
});

test('a new list on the card is filled again, though nobody came or went', () => {
  frame([tree(3)]);
  expect(crowns.fresh()).toBeGreaterThan(0);
  expect(crowns.fresh()).toBe(0);
  crowns.forget();
  expect(crowns.fresh()).toBeGreaterThan(0);
});

test('the first few twigs of a fir stand all the way up it: afar they are all that is drawn', () => {
  const { twigs, height } = growTree('pine', 0, 0, true), n = twigs!.length / TWIG_WORDS, y = new Float32Array(twigs!.buffer);
  const tall = (from: number, to: number) => { let top = 0; for (let i = from; i < to; i++) top = Math.max(top, y[i * TWIG_WORDS + 1]!); return top; };
  expect(tall(0, Math.ceil(n * 0.16))).toBeGreaterThan(height * 0.8);
});
