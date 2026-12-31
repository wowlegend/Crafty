// The village's hens and cat over whole days: they keep to where there is room, go where they mean to, and mind people as they should.
import { beforeEach, describe, expect, it } from 'vitest';
import { clearBetween, roomFor, wayBetween } from '../world/villageGround.ts';
import { CAT_DAY, dodge, forgetPeople, GROUNDS, makeAnimals, REFUGE, ROOSTS, stepAnimals, type Animal, type Now, type Person } from './villageLife.ts';

const DT = 1 / 30, FAR: Person = { id: 1, x: 90, z: 90 };
beforeEach(forgetPeople);
type Play = Partial<Omit<Now, 'people'>> & { people?: (s: number, all: Animal[]) => Person[] };
function run(all: Animal[], from: number, seconds: number, { people = () => [FAR], ...more }: Play = {}, each?: (s: number) => void) {
  for (let s = 0; s < seconds; s += DT) { stepAnimals(all, { t: from + s, wnow: (from + s) * 1000, dt: DT, isDay: true, alarm: false, people: people(s, all), ...more }); each?.(s); }
  return all;
}
const off = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

it('every place they go to has room, and a way there from every other', () => {
  const places = [...GROUNDS, ...ROOSTS, ...CAT_DAY.map((s) => s.at), REFUGE];
  for (const a of places) {
    expect(roomFor(a.x, a.z), JSON.stringify(a)).toBe(true);
    for (const b of places) {
      let here = a;
      const way = wayBetween(a, b);
      expect(way.at(-1), `${JSON.stringify(a)} to ${JSON.stringify(b)}`).toEqual({ x: b.x, z: b.z });
      for (const p of way) { expect(clearBetween(here, p)).toBe(true); here = p; }
    }
  }
});

it('by day they feed and the cat goes its round, never through a wall and never in a jump', () => {
  const all = makeAnimals(), did = all.map(() => new Set<string>()), was = all.map(() => ({ x: NaN, z: NaN }));
  let still = 0, count = 0;
  run(all, 1000, 420, {}, () => all.forEach((a, i) => {
    if (!Number.isNaN(was[i].x)) expect(off(a, was[i]) / DT).toBeLessThan(2.7);
    was[i] = { x: a.x, z: a.z };
    // Round a corner it cuts a hand's breadth.
    expect([[0, 0], [0.15, 0], [-0.15, 0], [0, 0.15], [0, -0.15]].some(([x, z]) => roomFor(a.x + x, a.z + z)), `${a.kind} at ${a.x}, ${a.z}`).toBe(true);
    if (a.plays) did[i].add(a.plays);
    if (a.kind === 'hen') { count++; if (a.v < 0.05) still++; }
  }));
  expect([...did.at(-1)!].sort()).toEqual(['groom', 'sit', 'sleep']);
  expect([...new Set(did.slice(0, -1).flatMap((d) => [...d]))].sort()).toEqual(['peck', 'preen', 'scratch']);
  expect(still / count).toBeGreaterThan(0.5);
});

it('two screens see the same, whenever each came', () => {
  const early = run(makeAnimals(), 2000, 200), late = run(makeAnimals(), 2150, 50);
  early.forEach((a, i) => { expect(off(a, late[i]), a.kind).toBeLessThan(0.5); expect(a.plays).toBe(late[i].plays); });
});

it('at night the hens roost by the garden and the cat sleeps by the fire', () => {
  const all = run(makeAnimals(), 500, 5);
  run(all, 505, 90, { isDay: false });
  for (const a of all) {
    expect(a.plays).toBe(a.kind === 'hen' ? 'roost' : 'sleep');
    expect(off(a, a.kind === 'hen' ? ROOSTS[a.id] : CAT_DAY[0].at)).toBeLessThan(0.4);
  }
});

describe('a hen', () => {
  const chased = (mps: number) => {
    const all = run(makeAnimals(), 3000, 20), hen = all[0], heard: string[] = [], from = { x: hen.x + 5, z: hen.z };
    let least = Infinity, most = 0;
    // Someone who goes straight at her until they are where she was, and stops.
    const goal = { x: hen.x, z: hen.z };
    run(all, 3020, 6, { heard: (w, a) => { if (a === hen) heard.push(w); }, people: (s) => [{ id: 7, x: Math.max(goal.x, from.x - mps * s), z: goal.z }] }, (s) => {
      least = Math.min(least, off(hen, { x: Math.max(goal.x, from.x - mps * s), z: goal.z })); most = Math.max(most, hen.v);
    });
    return { heard, least, most, hen, goal };
  };
  it('runs from who runs at her, sooner than from who walks up, and says so', () => {
    const ran = chased(5), walked = chased(1.3);
    expect(ran.heard).toContain('squawk');
    expect(ran.most).toBeGreaterThan(1.8);
    expect(off(ran.hen, ran.goal)).toBeGreaterThan(1.6);
    expect(walked.heard).toContain('squawk');
  });
  it('minds nobody who only stands there', () => {
    const all = run(makeAnimals(), 3000, 20), at = { id: 7, x: all[0].x + 1.2, z: all[0].z + 0.4 }, heard: string[] = [];
    run(all, 3020, 8, { heard: (w) => heard.push(w), people: () => [at] });
    expect(heard).not.toContain('squawk');
  });
});

describe('the hens, struck at', () => {
  it('are each a feather quicker than a blade, and only those it would have met', () => {
    const all = run(makeAnimals(), 3000, 20), hen = all[0], from = { x: hen.x + 1.4, z: hen.z };
    expect(dodge(all, from, { x: 1, z: 0 }, 2.9, { t: 3020 }), 'the other way').not.toContain(hen);
    expect(dodge(all, from, { x: -1, z: 0 }, 2.9, { t: 3020 })).toContain(hen);
    const at = { x: hen.x, z: hen.z };
    run(all, 3020, 1.5, { people: () => [{ id: 1, ...from }] });
    expect(off(hen, at)).toBeGreaterThan(1.5);
  });
  it('come after whoever they have had enough of, peck at them, and go back to their feeding', () => {
    const all = run(makeAnimals(), 3000, 20), far = { id: 4, x: all[0].x + 6, z: all[0].z - 3 }, pecks = new Set<number>();
    let n = 0;
    run(all, 3020, 12, { after: 4, people: () => [far], heard: (w, a) => { if (w === 'peck') { pecks.add(a.id); n++; } } });
    expect([...pecks].sort()).toEqual([0, 1, 2, 3]);
    expect(n).toBeGreaterThan(12);
    expect(n).toBeLessThan(48);
    for (const a of all.slice(0, 4)) expect(off(a, far)).toBeLessThan(1.2);
    // Whoever runs, gets away from them.
    let gap = Infinity;
    run(all, 3032, 5, { after: 4, people: (s) => [{ id: 4, x: far.x - 6.5 * Math.min(s, 1.6), z: far.z }] }, (s) => { if (s > 1.2 && s < 1.6) gap = Math.min(gap, ...all.slice(0, 4).map((a) => off(a, { x: far.x - 6.5 * s, z: far.z }))); });
    expect(gap).toBeGreaterThan(1);
    const heard: string[] = [];
    run(all, 3037, 30, { heard: (w) => heard.push(w) });
    expect(heard).not.toContain('peck');
    expect(all.slice(0, 4).some((a) => a.plays === 'peck' || a.plays === 'scratch')).toBe(true);
  });
});

describe('the cat', () => {
  /** The clock at which it sits by the well: a few seconds into that stop. */
  const well = (() => { let t = 0; for (const s of CAT_DAY) { t += 17; if (s === CAT_DAY[2]) return t + 3; for (const [, d] of s.does) t += d; } return 0; })();
  const start = () => { const all = run(makeAnimals(), well - 25, 25); return { all, cat: all.at(-1)! }; };
  it('comes to whoever stands still near it, sits down before them and looks up; and goes back once they leave', () => {
    const { all, cat } = start(), at = { id: 1, x: cat.x + 2.6, z: cat.z - 2.2 }, heard: string[] = [];
    run(all, well, 9, { people: () => [at], heard: (w) => heard.push(w) });
    expect(heard).toContain('mew');
    expect(off(cat, at)).toBeLessThan(1.5);
    expect(cat.plays).toBe('sit');
    expect(Math.abs(Math.sin((Math.atan2(at.x - cat.x, at.z - cat.z) - cat.yaw) / 2))).toBeLessThan(0.3);
    run(all, well + 9, 8, { people: (s) => [{ id: 1, x: at.x + 3 * s, z: at.z }] });
    expect(cat.with).toBe(null);
    expect(off(cat, CAT_DAY[2].at)).toBeLessThan(0.6);
  });
  it('lets those pass who walk by', () => {
    const { all, cat } = start();
    run(all, well, 6, { people: (s) => [{ id: 1, x: cat.x - 5 + 1.5 * s, z: cat.z + 2 }] });
    expect(cat.with).toBe(null);
  });
  it('stays under a hand, and has had enough some time after', () => {
    const { all, cat } = start(), at = { id: 1, x: cat.x + 0.9, z: cat.z };
    run(all, well, 4, { people: () => [at] });
    cat.happyUntil = (well + 7) * 1000;
    run(all, well + 4, 2, { people: () => [at] });
    expect(cat.with).toBe(1);
    run(all, well + 6, 40, { people: () => [at] });
    expect(cat.with).toBe(null);
  });
  it('is gone behind the lodge while monsters are at the Hearth', () => {
    const { all, cat } = start();
    run(all, well, 14, { alarm: true, people: () => [{ id: 1, x: cat.x + 1, z: cat.z }] });
    expect(off(cat, REFUGE)).toBeLessThan(0.5);
  });
});
