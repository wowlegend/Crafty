import { expect, it } from 'vitest';
import { isDark } from './dark.ts';
import { biteOf, burnt, dawn, deepAfter, feed, FRESH, GRACE_S, heldBy, hungerOf, kept, lays, lightOf, MARK_EVERY, MOST_LOADS, needOf, RINGS, ringOf, sanitize, takes, throws, type Vigil } from './vigil.ts';

const at = { x: 1, y: 51, z: 2 };

it('the fire grows by what it eats, carries over what was too much, asks more of more people, and is whole at the last step', () => {
  let v: Vigil = feed(FRESH, 'log', 1);
  expect([v.step, v.fed]).toEqual([0, 1]);
  v = feed(v, 'star', 1);
  expect([v.step, v.fed], '2 for the first step, and 2 over').toEqual([1, 2]);
  expect(feed(FRESH, 'star', 1).step).toBe(1);
  expect(needOf(1, 5)).toBeGreaterThan(needOf(1, 1) * 2);
  for (let i = 0; i < 40; i++) v = feed(v, 'star', 1);
  expect([v.step, v.fed, ringOf(v.step), needOf(v.step, 1)]).toEqual([RINGS.length, 0, Infinity, 0]);
});

it('a night the fire lives through counts, each third is a mark, and a fire that goes out falls back to the last mark and no further', () => {
  let v: Vigil = { ...FRESH, step: 1 };
  for (let i = 0; i < MARK_EVERY + 2; i++) v = dawn(v);
  expect([v.held, v.best, v.mark]).toEqual([5, 5, { held: 3, step: 1 }]);
  v = dawn({ ...lays(v, 'log', at), step: 4, fed: 3, out: 5 });
  expect(v).toMatchObject({ held: 3, best: 5, step: 1, fed: 0, loads: [], out: null });
  expect(dawn({ ...FRESH, held: 2, best: 9, out: 2 })).toMatchObject({ held: 0, best: 9 });
});

it('a thing is in one hand at a time, a hand holds one, and what is thrown lies where it came down', () => {
  const two = lays(lays(FRESH, 'log', at), 'horn', at), [log, horn] = two.loads;
  const mine = takes(two, log.id, 0)!;
  expect(heldBy(mine, 0)?.kind).toBe('log');
  expect(takes(mine, log.id, 1), 'out of another\u2019s hand').toBeNull();
  expect(takes(mine, horn.id, 0), 'a second').toBeNull();
  expect(throws(mine, 1, at, at, 100), 'what they do not have').toBeNull();
  const thrown = throws(mine, 0, at, { x: 9, y: 50, z: 9 }, 700)!;
  expect(thrown.loads[0]).toEqual({ id: log.id, kind: 'log', x: 9, y: 50, z: 9, by: null, n: 1, from: at, ms: 700 });
  expect(burnt(thrown, log.id).loads).toEqual([horn]);
});

it('only so much lies about: the oldest log goes first, and never what is in a hand or came of a deed', () => {
  let v = takes(lays(lays(FRESH, 'log', at), 'star', at), 1, 0)!;
  for (let i = 0; i < MOST_LOADS + 5; i++) v = lays(v, 'log', at);
  expect(v.loads).toHaveLength(MOST_LOADS);
  expect(v.loads.slice(0, 2).map((o) => o.kind)).toEqual(['log', 'star']);
  expect(new Set(v.loads.map((o) => o.id)).size).toBe(MOST_LOADS);
});

it('the dark lets one breathe, and then bites harder the longer', () => {
  expect(biteOf(GRACE_S - 0.1)).toBe(0);
  expect(biteOf(GRACE_S + 5)).toBeGreaterThan(biteOf(GRACE_S));
});

it('a record from a save or a friend is made safe, and a save keeps nothing in a hand', () => {
  expect([sanitize(null), sanitize('x'), kept(null)]).toEqual([null, null, undefined]);
  const bad = sanitize({ held: 4, best: 1, step: 99, fed: -3, mark: { held: 9, step: 2 }, loads: [{ id: 3, kind: 'log', x: NaN, y: 0, z: 0 }, { id: 7, kind: 'gold', ...at }, { id: 8, kind: 'star', ...at, by: 2, n: 1 }], next: 1, out: 'no' })!;
  expect(bad).toMatchObject({ held: 4, best: 4, step: RINGS.length, fed: 0, mark: { held: 4, step: 2 }, next: 9, out: null });
  expect(bad.loads.map((o) => o.id)).toEqual([8]);
  expect(kept(bad)!.loads[0].by).toBeNull();
  expect(sanitize(JSON.parse(JSON.stringify(kept(bad))))).toEqual(kept(bad));
});

it('one who does nothing holds the first night and not the third; each night and each friend make the fire hungrier', () => {
  expect(hungerOf(1, 1)).toBeLessThan(3);
  expect(hungerOf(3, 1)).toBeLessThan(4);
  expect(hungerOf(4, 1)).toBeGreaterThan(4);
  for (const [n, p] of [[1, 1], [4, 2], [9, 4]] as const) { expect(hungerOf(n + 1, p)).toBeGreaterThan(hungerOf(n, p)); expect(hungerOf(n, p + 1)).toBeGreaterThan(hungerOf(n, p)); }
  // Never more than each of them can fetch: a log is a quarter, and a tree and back is about half a minute.
  for (let p = 1; p <= 5; p++) expect((hungerOf(100, p) - 4) / p).toBeLessThanOrEqual(6);
});
it('the light draws in as the fire burns down, by night alone', () => {
  expect(lightOf(0, 1, false)).toBe(RINGS[0]);
  expect(lightOf(0, 0.25, true)).toBe(RINGS[0]);
  expect([1, 0.75, 0.5, 0.25].map((f) => lightOf(0, f, false)).every((r, i, all) => !i || r < all[i - 1]!)).toBe(true);
  expect(lightOf(RINGS.length, 0.25, false)).toBe(Infinity);
});
it('where friends hold the night nobody picks how deep the dark goes: from the ninth on it goes one step deeper with each night held, and comes back with the mark', () => {
  expect([0, 5, 8, 9, 14, 40].map((held) => deepAfter(held).step)).toEqual([0, 0, 0, 1, 6, 20]);
  expect(isDark({ ...deepAfter(12) }), 'as a friend\u2019s page takes it').toBe(true);
});
