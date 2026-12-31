// What carries whoever steps into it, a rainbow and a storm: the pup's rider is taken off it, whoever is in a cave under the storm is left there,
// and neither pays twice, also when the page is opened again.
import { expect, it, vi } from 'vitest';
let clock = 5000;
const at = vi.hoisted(() => ({ id: 0, x: 0, y: 0, z: 0, alive: true }));
vi.mock('../../game/worldClock.ts', async (load) => ({ ...await load<object>(), worldNow: () => clock }));
vi.mock('../../net/players.ts', async (load) => ({ ...await load<object>(), me: () => at, players: () => [at] }));
import { mount, riding } from '../../pets/ride.ts';
import { useGameStore } from '../../store/useGameStore.tsx';
import { liveGear } from '../../travel/gear.ts';
import { climateNoise, getClimateSeed, seedClimate, surfaceBlockAt, surfaceBlockUnderfoot } from '../../world/climate.ts';
import { clears } from './bowWay.ts';
import { makeSecrets } from './secrets.ts';
import { SEA_LEVEL } from '../../world/oceanProfile.ts';
import { falls, torrentIn } from '../../world/torrents.ts';
import { openWaterHere } from '../../world/openWater.ts';
import { bayIn, HOLE_R, ICE_FACE } from '../../world/frozenBays.ts';
import { fromGrotto, grottoIn, PEARL_AT } from '../../world/grottos.ts';
import { wreckIn } from '../../world/wrecks.ts';
import { chestOf } from '../../world/wreckHere.ts';

const s = makeSecrets({ getState: useGameStore.getState, setState: useGameStore.setState as never, now: () => clock, mobs: () => [], remove: () => {} });

it('takes a rider off the pup, nobody out of a cave, and pays once', () => {
  seedClimate(12345);
  let day = 0;
  while (clears(getClimateSeed(), day) === null) day++;
  const noon = () => useGameStore.setState({ gameTime: (day + clears(getClimateSeed(), day)! + 0.2) * 1200, isAlive: true }), purse = () => useGameStore.getState().coins;
  const wait = (n: number) => { while (n-- > 0) { clock += 250; s.tick(); } };
  const along = (on: () => boolean) => { for (let n = 1; on() && n < 6000; n++) { const v = s.carry(at); if (v) { at.x += v.x / 60; at.y += v.y / 60; at.z += v.z / 60; } clock += 1000 / 60; if (n % 15 === 0) s.tick(); } };
  const open = () => { useGameStore.setState({ travelGear: liveGear(JSON.parse(JSON.stringify(useGameStore.getState().travelGear))) }); noon(); s.reset(); clock += 60000; wait(400); };
  const overTheBow = () => { const [q] = s.bow.near(); Object.assign(at, { x: q.a.x, y: q.a.y + 1.5, z: q.a.z }); mount('pup', 0); wait(1); expect(riding()).toBe(null); along(() => s.bow.riding() >= 0); wait(60); expect(Math.hypot(at.x - q.b.x, at.z - q.b.z), 'and is not swept back while they stand there').toBeLessThan(3); expect(s.bow.riding()).toBe(-1); at.x = at.z = 0; };
  open(); const had = purse();
  overTheBow(); expect(purse()).toBeGreaterThan(had);
  const paid = purse();
  open(); overTheBow(); expect(purse()).toBe(paid);

  const g = s.gyre.near()[0], m = s.gyre.at(g), wall = { x: m.x + 25, z: m.z };
  Object.assign(at, wall, { y: surfaceBlockAt(wall.x, wall.z).groundY - 20 }); wait(1);
  expect(s.gyre.whirling()).toBe(-1);
  at.y += 21.5; mount('pup', 0); wait(1);
  expect([s.gyre.whirling() >= 0, riding()]).toEqual([true, null]);
  along(() => s.gyre.whirling() >= 0);
  for (let i = 0; i < 40; i++) { const e = s.gyre.at(g); Object.assign(at, e, { y: e.y + 1.5 }); wait(1); }
  expect([purse() > paid, s.gyre.has(g)]).toEqual([true, false]);
  open();
  expect(s.gyre.has(s.gyre.near().find((q) => q.key === g.key)!)).toBe(false);
});

it('the carp take up nobody in a beast\'s shape, let go of whoever falls, and a waterfall pays once', () => {
  const land = (x: number, z: number) => { const d = Math.hypot(x - 200, z - 200); return d < 60 ? 118 - d * 0.12 : Math.max(SEA_LEVEL - 6, 111 - (d - 60) * 2.6); };
  falls.set('0_0', torrentIn(0, 0, land, 5)!);
  useGameStore.setState({ isAlive: true, travelGear: {} });
  const purse = () => useGameStore.getState().coins;
  const tick = (n: number) => { while (n-- > 0) { clock += 250; s.tick(); } };
  const foot = () => { const [g] = s.carp.near(); return { x: g.foot.x + g.out.x * 3, y: SEA_LEVEL, z: g.foot.z + g.out.z * 3 }; };
  const up = () => { Object.assign(at, foot()); tick(1); for (let i = 0; s.carp.leaping() && i < 900; i++) { const v = s.carry(at); if (v) { at.x += v.x / 60; at.y += v.y / 60; at.z += v.z / 60; } clock += 1000 / 60; } };
  Object.assign(at, { x: 200, y: 60, z: 200 }); tick(1);
  Object.assign(at, foot()); useGameStore.setState({ beastFormActive: true }); tick(1);
  expect(s.carp.leaping()).toBeNull();
  useGameStore.setState({ beastFormActive: false }); tick(1);
  expect(s.carp.leaping()).not.toBeNull();
  const had = purse();
  Object.assign(at, { x: 0, z: 0 }); tick(60); s.carry(at); // they fell on the way up, and rose at the Hearth
  expect([s.carp.leaping(), purse()]).toEqual([null, had]);
  tick(60); up();
  const paid = purse();
  expect(paid).toBeGreaterThan(had);
  useGameStore.setState({ travelGear: liveGear(JSON.parse(JSON.stringify(useGameStore.getState().travelGear))) });
  s.reset(); tick(120); up();
  expect(purse()).toBe(paid);
  falls.clear();
});

it('the chest of a sunken ship is opened once, and her air lifts whoever opened it out of her and into the light', () => {
  seedClimate(12345);
  useGameStore.setState({ isAlive: true, travelGear: {} });
  const purse = () => useGameStore.getState().coins, tick = (n: number) => { while (n-- > 0) { clock += 250; s.tick(); } };
  let w = null;
  for (let i = -4; i < 4 && !w; i++) for (let j = -4; j < 4 && !w; j++) w = wreckIn(i, j, climateNoise());
  const c = chestOf(w!), had = purse();
  Object.assign(at, { x: w!.x + 60, y: SEA_LEVEL, z: w!.z }); tick(20);
  expect([s.deeps.near()?.key, s.offer(), s.use()]).toEqual([w!.key, null, false]);
  Object.assign(at, { x: c.x, y: c.y + 1, z: c.z }); tick(1);
  // Her deck is over them, and she is full of water all the same.
  expect(openWaterHere(at.x, at.y, at.z, () => true)).toBe(true);
  expect(s.offer()).toBe('act.deeps');
  expect(s.use()).toBe(true);
  const paid = purse();
  expect(paid).toBeGreaterThan(had);
  tick(5);
  expect(s.deeps.lifts()).toBe(true);
  let top = -Infinity;
  for (let i = 0; s.deeps.lifts() && i < 900; i++) { const v = s.carry(at); if (v) { at.x += v.x / 60; at.y += v.y / 60; at.z += v.z / 60; } top = Math.max(top, at.y); clock += 1000 / 60; }
  expect(top).toBeGreaterThan(SEA_LEVEL + 5);
  useGameStore.setState({ travelGear: liveGear(JSON.parse(JSON.stringify(useGameStore.getState().travelGear))) });
  s.reset(); Object.assign(at, { x: c.x, y: c.y + 1, z: c.z }); tick(20);
  expect([s.deeps.since(w!), s.offer(), s.use(), purse()]).toEqual([Infinity, null, false, paid]);
});

it('the pearl of a blue grotto is taken once, from the shore in it, and its pool is water though the rock is over it', () => {
  seedClimate(12345);
  useGameStore.setState({ isAlive: true, travelGear: {} });
  const purse = () => useGameStore.getState().coins, tick = (n: number) => { while (n-- > 0) { clock += 250; s.tick(); } };
  let g = null;
  for (let i = -4; i < 4 && !g; i++) for (let j = -4; j < 4 && !g; j++) g = grottoIn(i, j, surfaceBlockUnderfoot, climateNoise());
  const to = (x: number, y: number, z: number) => Object.assign(at, fromGrotto(g!, { x, y, z })), had = purse();
  to(40, 1, 0); tick(20);
  expect([s.grotto.near()?.key, s.offer(), s.use()]).toEqual([g!.key, null, false]);
  to(0, -3, 0);
  expect(openWaterHere(at.x, at.y, at.z, () => true)).toBe(true);
  to(PEARL_AT.x + 1.6, PEARL_AT.y + 1.2, PEARL_AT.z);
  expect([s.offer(), s.use()]).toEqual(['act.pearl', true]);
  const paid = purse();
  expect(paid).toBeGreaterThan(had);
  useGameStore.setState({ travelGear: liveGear(JSON.parse(JSON.stringify(useGameStore.getState().travelGear))) });
  s.reset(); tick(20);
  expect([s.grotto.since(g!), s.offer(), s.use(), purse()]).toEqual([Infinity, null, false, paid]);
});

it('the old one under a frozen bay answers two knocks, breaks the ice at the third, gives once, and swims on under whoever comes back', () => {
  seedClimate(12345);
  useGameStore.setState({ isAlive: true, travelGear: {} });
  const purse = () => useGameStore.getState().coins, tick = (n: number) => { while (n-- > 0) { clock += 250; s.tick(); } };
  let b = null;
  for (let i = -4; i < 4 && !b; i++) for (let j = -4; j < 4 && !b; j++) b = bayIn(i, j, surfaceBlockUnderfoot);
  const stand = (r: number) => Object.assign(at, { x: b!.x + b!.dx * r, y: ICE_FACE + 1, z: b!.z + b!.dz * r }), had = purse();
  stand(b!.r + 12); tick(20);
  expect([s.listener.near()?.key, s.offer(), s.use()]).toEqual([b!.key, null, false]);
  stand(HOLE_R + 9);
  expect([s.offer(), s.use(), s.offer(), s.use()]).toEqual(['act.knock', true, null, false]);
  tick(16);
  expect([s.listener.state()?.does, s.offer(), s.use()]).toEqual(['by', 'act.knock.again', true]);
  tick(16);
  expect([s.listener.state()?.does, s.listener.broken(), s.use()]).toEqual(['comes', false, true]);
  tick(14);
  expect([s.listener.state()?.does, s.listener.broken()]).toEqual(['stands', true]);
  tick(80);
  const paid = purse();
  expect([paid > had, s.listener.state()?.does, s.offer()]).toEqual([true, 'by', null]);
  useGameStore.setState({ travelGear: liveGear(JSON.parse(JSON.stringify(useGameStore.getState().travelGear))) });
  // Where somebody has built in the water there is no ice.
  useGameStore.setState({ worldBlocks: new Map([[`${Math.floor(b!.x) + 9}_${Math.floor(ICE_FACE) - 4}_${Math.floor(b!.z)}`, 3]]) });
  Object.assign(at, { x: b!.x + 2000 }); tick(40); stand(HOLE_R + 9); tick(20);
  expect(s.listener.near()?.key).not.toBe(b!.key);
  useGameStore.setState({ worldBlocks: new Map() });
  Object.assign(at, { x: b!.x + 2000 }); tick(40);
  expect(s.listener.state(), 'its view still stands for a frame when they have gone').toBe(null);
  stand(HOLE_R + 9);
  s.reset(); tick(20);
  expect([s.listener.broken(), s.offer(), s.use(), purse()]).toEqual([false, null, false, paid]);
});

it('the village tells of the nearest wonder not seen yet, the compass holds it till one stands before it, and later there is another', () => {
  seedClimate(12345);
  useGameStore.setState({ isAlive: true, isDay: true, travelGear: {} });
  s.reset();
  const tick = (n: number) => { while (n-- > 0) { clock += 250; s.rumours.tick(true); } };
  Object.assign(at, { x: 3, y: 52, z: 3 }); tick(200);
  const first = s.rumours.leads()!;
  expect(Math.hypot(first.x, first.z)).toBeLessThan(1500);
  Object.assign(at, { x: first.x + 20, z: first.z }); tick(2);
  expect(s.rumours.leads()).toBe(null);
  Object.assign(at, { x: 3, z: 3 }); tick(40);
  expect(s.rumours.leads()).toBe(null);
  tick(1200);
  expect(s.rumours.leads()).not.toBe(null);
});
