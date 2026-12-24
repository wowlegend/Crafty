import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { levelShares } from '../trees/forest.ts';
import { crowns, thickOn } from './crowns.ts';
import { TREES, TREE_WORDS, TWIGS } from './leafShaders.ts';
import { TWIG_WORDS } from './twigs.ts';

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

test('a tree on its way from one shape to the next is drawn once and keeps all its leaves', () => {
  const a = tree(3);
  let crossing = 0;
  for (let d = 15; d < 35; d += 0.25) {
    const [, one, next, other] = levelShares(d, [23, 110]);
    crowns.begin(EYE);
    crowns.add(a, one);
    const { count } = crowns;
    if (next >= 0) { crowns.add(a, other); crossing++; }
    crowns.end();
    expect(crowns.count).toBe(count);
    expect(crowns.data[11]).toBeCloseTo(1);
  }
  expect(crossing).toBeGreaterThan(5);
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
test('the high tier wears blades and leaves, until the address asks for more or for none', () => {
  expect((['low', 'med', 'high'] as const).map(thickOn)).toEqual([false, false, true]);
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

test('a phone or a tablet keeps the painted grass, however strong its card', async () => {
  vi.resetModules();
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('coarse') }));
  const { thickOn: onTouch } = await import('./crowns.ts');
  expect(onTouch('high')).toBe(false);
});
