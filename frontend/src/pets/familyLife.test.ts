// Fern and Odo over whole days: they go only where there is room, do all their day holds, have a word together, stand for whoever comes up, feed
// the hens, and of an evening nobody is left outside.
import { describe, expect, it } from 'vitest';
import { roomFor, wayBetween } from '../world/villageGround.ts';
import { DOOR } from './childLife.ts';
import { FAMILY_DAY, FEED, grainAt, hasCalled, makeParents, ROUND_S, stepFamily, type FamilyNow, type Parent } from './familyLife.ts';
import { forgetPeople, makeAnimals, stepAnimals } from './villageLife.ts';

const DT = 1 / 30, off = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
type Two = ReturnType<typeof makeParents>;
function run(all: Two, from: number, seconds: number, more: Partial<FamilyNow> = {}, each?: (s: number) => void): Two {
  for (let s = 0; s < seconds; s += DT) { stepFamily(all, { t: from + s, wnow: (from + s) * 1000, dt: DT, indoors: false, dusk: false, watched: () => false, people: [], child: false, ...more }); each?.(s); }
  return all;
}

it('there is a way from their door to all they do', () => {
  for (const day of Object.values(FAMILY_DAY)) for (const { at } of day) {
    const end = wayBetween(DOOR, at).at(-1);
    expect(end && off(end, at), JSON.stringify(at)).toBeLessThan(0.4);
  }
});

it('a round holds all of their day, never through a wall and never in a jump', () => {
  const all = makeParents(), did = { mother: new Set<string>(), father: new Set<string>() }, was = new Map<Parent, { x: number; z: number }>();
  let together = 0;
  run(all, ROUND_S * 7, ROUND_S, {}, (s) => {
    for (const p of all) {
      const w = was.get(p);
      if (w) expect(off(p, w) / DT).toBeLessThan(1.6);
      was.set(p, { x: p.x, z: p.z });
      if (s > 1) expect([[0, 0], [0.15, 0], [-0.15, 0], [0, 0.15], [0, -0.15]].some(([x, z]) => roomFor(p.x + x, p.z + z)), `${p.id} ${p.x}, ${p.z}`).toBe(true);
      if (p.doing) did[p.id].add(p.doing);
    }
    if (all[0].doing === 'talk' && all[1].doing === 'talk') { together += DT; expect(off(all[0], all[1])).toBeLessThan(1.7); }
  });
  expect([...did.mother].sort()).toEqual(['fidget', 'talk', 'watch', 'work']);
  expect([...did.father].sort()).toEqual(['feed', 'talk', 'work']);
  expect(together).toBeGreaterThan(18);
});

it('stands for whoever comes up on the way, but not for ever', () => {
  const all = run(makeParents(), 60, 3), him = all[1], at = { x: him.x, z: him.z };
  const people = [{ id: 7, x: at.x - 1.2, z: at.z }];
  run(all, 63, 3, { people });
  expect(him.met).toBe(true);
  expect(Math.sin(him.toward)).toBeLessThan(-0.9);
  expect(off(him, at)).toBeLessThan(0.8);
  run(all, 66, 14, { people });
  expect(off(him, at)).toBeGreaterThan(2);
});

describe('of an evening', () => {
  it('he calls them in from the step and goes in last', () => {
    const all = run(makeParents(), 60, 40), [her, him] = all;
    let calls = 0;
    const more = { dusk: true, child: true, heard: () => { calls++; } };
    run(all, 100, 24, more);
    expect(him.plays).toBe('call');
    expect(calls).toBe(1);
    expect(hasCalled(all)).toBe(true);
    expect([her.out, him.out]).toEqual([false, true]);
    run(all, 124, 3, { ...more, child: false });
    expect(him.out).toBe(false);
    run(all, 127, 5, more);
    expect([her.out, him.out]).toEqual([false, false]);
    run(all, 132, 1);
    expect([her.out, him.out]).toEqual([true, true]);
  });
  it('a fight has them in at once, and nobody sees them vanish', () => {
    const all = run(makeParents(), 60, 40), seen = { indoors: true, watched: () => true };
    run(all, 100, 14, seen);
    for (const p of all) { expect(p.out).toBe(true); expect(off(p, DOOR)).toBeLessThan(1.2); }
    run(all, 114, 1, { indoors: true });
    expect(all.some((p) => p.out)).toBe(false);
  });
});

it('the hens come to his grain from wherever they are', () => {
  forgetPeople();
  const all = makeParents(), hens = makeAnimals().filter((a) => a.kind === 'hen');
  run(all, ROUND_S * 3, 40, {}, (s) => { const t = ROUND_S * 3 + s; stepAnimals(hens, { t, wnow: t * 1000, dt: DT, isDay: true, alarm: false, people: [], passers: [], grain: grainAt(all, t) }); });
  expect(grainAt(all, ROUND_S * 3 + 40)).toBe(all[1]);
  expect(off(all[1], FEED)).toBeLessThan(0.5);
  for (const h of hens) { expect(off(h, all[1])).toBeLessThan(1.8); expect(off(h, all[1])).toBeGreaterThan(0.5); }
});
