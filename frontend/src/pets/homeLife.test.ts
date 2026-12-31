import { expect, it } from 'vitest';
import { HUB_FIRE } from '../world/hubLayout.ts';
import { roomFor } from '../world/villageGround.ts';
import { roomAround, settle, stepResident, type Around, type Resident } from './homeLife.ts';

const HALF = { aurorel: 1.25, cow: 0.6, rimelet: 0.35, duskhound: 0.45, ashwhale: 1.6, calderox: 0.74 };
const who = (...types: (keyof typeof HALF)[]) => types.map((type, i) => ({ key: `${type}#${i}`, type, half: HALF[type] }));
const calm: Omit<Around, 't'> = { dt: 0.1, siege: false, night: false, people: [], foes: [], rests: () => false };
const live = (all: Resident[], s: number, more: Partial<Around> = {}, each: (r: Resident) => void = () => {}) => { for (let t = 0; t < s; t += 0.1) for (const r of all) { stepResident(r, { ...calm, t, ...more }); each(r); } };

it('each has a place of its own that its body fits in, clear of the square, and they are not on top of one another', () => {
  const all = settle(who('aurorel', 'cow', 'rimelet', 'duskhound', 'ashwhale', 'calderox', 'rimelet', 'cow', 'duskhound'));
  for (const r of all) {
    expect(roomAround(r.spot, r.half), r.type).toBe(true);
    expect(Math.hypot(r.spot.x, r.spot.z)).toBeGreaterThan(6);
    for (const o of all) if (o !== r) expect(Math.hypot(o.spot.x - r.spot.x, o.spot.z - r.spot.z), `${o.key} and ${r.key}`).toBeGreaterThan(o.half + r.half);
  }
});

it('who is there keeps its place when another comes, and that one walks in from where it left the player', () => {
  const [cow] = settle(who('cow')), was = { ...cow.spot };
  const all = settle([{ key: 'cow#0', type: 'cow', half: 0.6 }, { key: 'rimelet#0', type: 'rimelet', half: 0.35, from: { x: 0.5, z: 5 } }], [cow]);
  expect(all[0]).toBe(cow);
  expect(cow.spot).toEqual(was);
  const newt = all[1];
  expect([newt.x, newt.z]).toEqual([0.5, 5]);
  live([newt], 60);
  expect(Math.hypot(newt.x - newt.spot.x, newt.z - newt.spot.z)).toBeLessThan(4);
});

it('by day they stroll about their places and never through a wall; one stops and looks round at who comes near', () => {
  const all = settle(who('cow', 'rimelet', 'duskhound', 'calderox')), from = all.map((r) => ({ x: r.x, z: r.z })), went = all.map(() => 0);
  live(all, 200, {}, (r) => { const i = all.indexOf(r); went[i] += Math.hypot(r.x - from[i].x, r.z - from[i].z); from[i] = { x: r.x, z: r.z }; expect(roomFor(r.x, r.z)).toBe(true); });
  expect(Math.min(...went)).toBeGreaterThan(2);
  const [r] = all, p = { x: r.x + 2, z: r.z };
  live([r], 4, { people: [p] });
  expect(Math.hypot(r.x - p.x, r.z - p.z)).toBeCloseTo(2, 1);
  expect(Math.cos(r.yaw - Math.PI / 2)).toBeGreaterThan(0.98);
});

it('on a night of monsters they stand round the fire and face whatever comes in reach', () => {
  const all = settle(who('cow', 'rimelet', 'duskhound'));
  live(all, 25, { siege: true, night: true });
  for (const r of all) expect(Math.hypot(r.x - HUB_FIRE.x, r.z - HUB_FIRE.z), r.type).toBeLessThan(5);
  const [r] = all, foe = { id: 7, x: r.x + Math.sin(r.yaw) * 2, z: r.z + Math.cos(r.yaw) * 2 };
  expect(stepResident(r, { ...calm, t: 0, siege: true, night: true, foes: [foe] })).toEqual(foe);
  expect(stepResident(r, { ...calm, t: 0, siege: true, night: true, foes: [{ ...foe, x: foe.x + 9 }] })).toBe(null);
});
