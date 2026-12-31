// Tansy over whole days: she goes only where there is room, does all she means to, comes along with you and copies you, and is indoors by night.
import { describe, expect, it } from 'vitest';
import { roomFor, wayBetween } from '../world/villageGround.ts';
import { BARREL, CHILD_DAY, deedAt, DOOR, makeChild, sees, stepChild, type Around, type Child, type ChildNow } from './childLife.ts';

const DT = 1 / 30, CAT = { x: 1.9, z: -2.0 }, HENS = [{ x: 4.9, z: 1.3 }, { x: 5.5, z: 0.6 }];
const off = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
type Play = Partial<Omit<ChildNow, 'people'>> & { people?: (s: number, c: Child) => Around[] };
function run(c: Child, from: number, seconds: number, { people = () => [], ...more }: Play = {}, each?: (s: number) => void) {
  for (let s = 0; s < seconds; s += DT) { stepChild(c, { t: from + s, wnow: (from + s) * 1000, dt: DT, indoors: false, watched: false, hens: HENS, cat: CAT, people: people(s, c), ...more }); each?.(s); }
  return c;
}
const ROUND = CHILD_DAY.reduce((s, [, t]) => s + t, 0), at = (deed: string, nth = 0) => { let t = 0, k = 0; for (const [d, long] of CHILD_DAY) { if (d === deed && k++ === nth) return ROUND * 9 + t; t += long; } throw new Error(deed); };

it('there is a way from her door to all she does', () => {
  for (const to of [CAT, ...HENS, { x: 1.9, z: 9.6 }, { x: BARREL.x - 0.55, z: BARREL.z + 0.72 }]) {
    const end = wayBetween(DOOR, to).at(-1);
    expect(end && off(end, to), JSON.stringify(to)).toBeLessThan(0.5);
  }
});

it('a day of hers has all of it, never through a wall and never in a jump', () => {
  const c = makeChild(), did = new Set<string>();
  let was: { x: number; z: number } | null = null, knocks = 0;
  run(c, 0, ROUND, { heard: () => { knocks++; } }, () => {
    if (was) expect(off(c, was) / DT).toBeLessThan(3.4);
    was = { x: c.x, z: c.z };
    expect([[0, 0], [0.15, 0], [-0.15, 0], [0, 0.15], [0, -0.15]].some(([x, z]) => roomFor(c.x + x, c.z + z)), `${c.x}, ${c.z}`).toBe(true);
    if (c.plays) did.add(c.plays);
    if (c.doing) did.add(c.doing);
  });
  expect([...did].sort()).toEqual(['backhand', 'leap', 'sit', 'slash']);
  expect(knocks).toBeGreaterThan(12);
});

it('she squats beside the cat and looks at it', () => {
  const c = run(makeChild(), at('cat'), 28);
  expect(c.doing).toBe('sit');
  expect(off(c, CAT)).toBeLessThan(1.3);
  expect(Math.sin(c.toward) * (CAT.x - c.x) + Math.cos(c.toward) * (CAT.z - c.z)).toBeGreaterThan(0.9 * off(c, CAT));
});

describe('with you', () => {
  const beside = (c: Child): Around => ({ id: 7, x: c.x + 2, z: c.z });
  it('she faces you, goes where you go, and after a while has things of her own to do', () => {
    const c = run(makeChild(), at('look'), 14), start = { x: c.x, z: c.z };
    run(c, at('look') + 14, 4, { people: () => [{ id: 7, x: start.x + 2, z: start.z }] });
    expect(c.met).toBe(true);
    expect(Math.sin(c.toward)).toBeGreaterThan(0.95);
    run(c, at('look') + 18, 5, { people: (s) => [{ id: 7, x: start.x, z: start.z - 1.4 * s }] });
    expect(c.with).toBe(7);
    expect(off(c, { x: start.x, z: start.z - 7 })).toBeLessThan(4);
    run(c, at('look') + 23, 60, { people: () => [beside(c)] });
    expect(c.with).toBe(null);
  });
  it('she does what she has seen you do, one after another', () => {
    const c = run(makeChild(), at('look'), 12), told: string[] = [];
    for (let i = 0; i < 4; i++) {
      run(c, at('look') + 12 + i * 3, 1, { people: () => [beside(c)] });
      sees(c, i === 3 ? 'leap' : 'blow');
      const from = c.playsFrom;
      run(c, at('look') + 13 + i * 3, 2, { people: () => [beside(c)] });
      expect(c.playsFrom).not.toBe(from);
      told.push(c.plays!);
    }
    expect(told).toEqual(['slash', 'backhand', 'slash', 'leap']);
  });
  it('and nothing, with nobody by', () => {
    const c = run(makeChild(), at('look'), 14);
    sees(c, 'blow');
    expect(c.next).toBe(null);
  });
});

it('a fight or the night has her run home, and she goes in where nobody sees it', () => {
  const c = run(makeChild(), at('look'), 14);
  run(c, at('look') + 14, 9, { indoors: true, watched: true });
  expect(c.out).toBe(true);
  expect(off(c, DOOR)).toBeLessThan(0.7);
  run(c, at('look') + 23, 1, { indoors: true });
  expect(c.out).toBe(false);
  run(c, at('look') + 24, 1, { watched: true });
  expect(c.out).toBe(false);
  run(c, at('look') + 25, 1);
  expect(c.out).toBe(true);
});

it('at hide and seek she runs where she is told and squats there, and stands where she is while she is looked at', () => {
  const c = run(makeChild(), at('look'), 14), by = { id: 7, x: c.x + 1.5, z: c.z }, was = { x: c.x, z: c.z }, to = { x: -11, z: 11.5 };
  run(c, at('look') + 14, 3, { hides: null, people: () => [by] });
  expect(off(c, was)).toBeLessThan(0.1);
  expect(Math.sin(c.toward)).toBeGreaterThan(0.95);
  run(c, at('look') + 17, 8, { hides: to, people: () => [by] });
  expect(off(c, to)).toBeLessThan(0.7);
  expect([c.doing, c.with]).toEqual(['sit', null]);
});

it('her day goes round', () => { expect(deedAt(5)).toBe('drill'); expect(deedAt(5 + ROUND * 3)).toBe('drill'); expect(deedAt(-1)).toBe('look'); });
