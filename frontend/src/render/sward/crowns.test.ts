import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Frustum, Matrix4, PerspectiveCamera, type Plane } from 'three';
import { TWIG_ROOM, crowns, thickOn } from './crowns.ts';
import { leftTier } from '../deviceTier.ts';
import { levelShares, type Draw } from '../trees/forest.ts';
import { growTree } from '../trees/growTree.ts';
import { LEAVES, TREES, TREE_WORDS, TWIGS } from './leafShaders.ts';
import { TWIG_WORDS } from './twigs.ts';

const whole = new Uint32Array(crowns.data.buffer), EYE = { x: 0, y: 0, z: 0 };
const tree = (x: number, z = 0, shape = 'oak-0') => ({ shape, data: [x, 0, z, 1, 1, 0, 0, 0, 0, 1, 0.5, 1] });
type Trees = ReturnType<typeof tree>[];
const drawn = (trees: Trees, shares = trees.map(() => 1), level = 0) => ({ level, shadow: false, trees, shares, count: trees.length }) as unknown as Draw;
const frame = (trees: Trees, planes?: readonly Plane[]) => { crowns.begin(EYE, [drawn(trees)], planes); return trees.map((t) => crowns.add(t, 1)); };
/** What the card has been sent of the twigs, and the foot of each that the first tree in its list wears. */
const card = new Uint32Array(TWIG_ROOM * TWIG_WORDS), feet = new Float32Array(card.buffer);
const worn = () => {
  crowns.send((at, words, from, n) => card.set(words.subarray(from, from + n), at));
  return Array.from({ length: crowns.count }, (_, t) => t * TREE_WORDS).filter((o) => crowns.data[o] === crowns.data[0] && crowns.data[o + 2] === crowns.data[2])
    .flatMap((o) => Array.from({ length: whole[o + 13] }, (_, i) => [...feet.subarray((whole[o + 12] + i) * TWIG_WORDS, (whole[o + 12] + i) * TWIG_WORDS + 3)]));
};
/** Which places this frame's trees are remembered by. */
const places = () => Array.from({ length: crowns.count }, (_, i) => whole[i * TREE_WORDS + 14]);

/** How many twigs of each of these the card is told, and of the tree that stands first in the list of all. */
const twigs = (t?: Trees[number]) => { let n = 0; for (let i = 0; i < crowns.count; i++) { const o = i * TREE_WORDS; if (!t || (crowns.data[o] === t.data[0] && crowns.data[o + 2] === t.data[2])) n += whole[o + 13]; } return n; };
/** Trees 7 m apart, `across` wide, from 6 m off on, along -z. */
const wood = (across: number, rows: number, way = 1) => Array.from({ length: across * rows }, (_, i) => tree((i % across - (across - 1) / 2) * 7, -way * (6 + Math.floor(i / across) * 7)));
/** What an eye that looks along -z, or back, has in sight. */
const view = (way = 1) => { const c = new PerspectiveCamera(75, 2.17, 0.1, 3000); c.position.y = 2; c.rotation.y = way > 0 ? 0 : Math.PI; c.updateMatrixWorld(); return new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse)).planes; };
const FAR_OFF = { x: 9000, y: 0, z: 0 };

beforeEach(() => { crowns.begin(FAR_OFF); frame([]); crowns.shape('oak-0', new Uint32Array(TWIGS * 3 * TWIG_WORDS)); });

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
    crowns.begin(EYE, [drawn([a], [share]), drawn(next >= 0 ? [a] : [], [rest], 1)]);
    crowns.add(a, share);
    const { count } = crowns;
    if (next >= 0) crowns.add(a, rest);
    expect(crowns.count).toBe(count);
    expect(crowns.data[11], `${d} m`).toBeCloseTo(1);
  }
});

test('far off fewer twigs stand for the whole crown', () => {
  frame([tree(3)]);
  const near = twigs();
  frame([tree(90)]);
  expect(twigs()).toBeLessThan(near / 2);
});

test('in a thick wood every tree stays in leaf, in as many twigs as the card holds', () => {
  const trees = wood(13, 14); // all of it asks for four times that
  expect(frame(trees)).toEqual(trees.map(() => true));
  expect(twigs()).toBeLessThan(LEAVES.most);
  expect(twigs()).toBeGreaterThan(LEAVES.most * 0.8);
  expect(crowns.count).toBeLessThanOrEqual(TREES);
  for (const t of trees) expect(twigs(t), `the tree at ${t.data[0]}, ${t.data[2]}`).toBeGreaterThan(8);
});

test('what stands behind the eye takes nothing from the trees before it', () => {
  const before = wood(9, 5), all = [...before, ...wood(9, 5, -1)];
  frame(before, view());
  const whole_ = before.map(twigs);
  frame(all, view());
  expect(before.map(twigs)).toEqual(whole_);
  frame(all);
  expect(twigs(before[40])).toBeLessThan(whole_[40]); // the farthest of them, when both are in sight
});

test('to whoever stands and looks round no twig comes and goes', () => {
  const some = wood(3, 3), all = [...some, ...wood(13, 14, -1)];
  frame(all, view(-1));
  const then = some.map(twigs);
  for (const way of [1, -1, 1]) { frame(all, view(way)); expect(some.map(twigs)).toEqual(then); }
  crowns.begin({ x: 60, y: 0, z: 0 }); // and away from there they are whole again
  frame(all, view());
  expect(twigs(some[7])).toBeGreaterThan(then[7]);
});

test('a wood that comes into sight as another leaves it is in leaf at once', () => {
  frame(wood(13, 14));
  const next = wood(13, 14, -1);
  expect(frame(next)).toEqual(next.map(() => true));
});

test('the card is told of every place that goes to another tree, or it would take the one for the other', () => {
  frame([tree(8)]);
  const old = places();
  crowns.handed.length = 0;
  frame([tree(8, 8)]);
  expect(places().filter((p) => old.includes(p) && !crowns.handed.includes(p))).toEqual([]);
});

test('afar a pine has leaves up to its top', () => {
  const { twigs: own, height } = growTree('pine', 0, 0, true);
  crowns.shape('pine-0', own!);
  frame([tree(0, -90, 'pine-0')]);
  const high = worn().map(([, y]) => y / height);
  expect(high.length).toBeLessThan(own!.length / TWIG_WORDS / 3);
  expect(high.filter((h) => h > 0.6).length).toBeGreaterThan(high.length / 8);
});

test('however many kinds of trees a walk leads past, each has its own leaves, and those first met have them on the way back', () => {
  const kind = (k: number) => new Uint32Array(new Float32Array(1500 * TWIG_WORDS).fill(k + 1).buffer), all = Array.from({ length: 60 }, (_, k) => `kind-${k}`);
  all.forEach((name, k) => crowns.shape(name, kind(k)));
  expect(60 * 1500).toBeGreaterThan(TWIG_ROOM * 2);
  for (const k of [...all.keys(), 0, 1, 0]) {
    expect(frame([tree(3, 0, all[k]), tree(9, 0, all[(k + 1) % 60])])).toEqual([true, true]);
    const own = worn();
    expect([own.length > 1000, own.every(([x]) => x === k + 1)], all[k]).toEqual([true, true]);
  }
});

test('a card that takes the place of a lost one is sent what is in sight again', () => {
  const { twigs: own } = growTree('birch', 0, 0, true);
  crowns.shape('birch-0', own!);
  frame([tree(3, 0, 'birch-0')]);
  const before = worn();
  card.fill(0);
  crowns.forget();
  expect(worn()).toEqual(before);
  expect(before.some(([, y]) => y > 1)).toBe(true);
});

test('more trees than there are places are told so', () => {
  const trees = Array.from({ length: TREES + 1 }, (_, i) => tree(i % 20 - 10, -90 - i));
  expect(frame(trees).filter((told) => !told).length).toBeGreaterThan(0);
});

afterEach(() => { vi.unstubAllGlobals(); });
test('every tier wears blades and leaves, but the lowest where the middle one was too much, until the address asks for more or for none', () => {
  expect((['low', 'med', 'high'] as const).map(thickOn)).toEqual([true, true, true]);
  leftTier('med');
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
