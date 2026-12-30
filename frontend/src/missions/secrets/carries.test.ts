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
import { getClimateSeed, seedClimate, surfaceBlockAt } from '../../world/climate.ts';
import { clears } from './bowWay.ts';
import { makeSecrets } from './secrets.ts';

it('takes a rider off the pup, nobody out of a cave, and pays once', () => {
  seedClimate(12345);
  let day = 0;
  while (clears(getClimateSeed(), day) === null) day++;
  const noon = () => useGameStore.setState({ gameTime: (day + clears(getClimateSeed(), day)! + 0.2) * 1200, isAlive: true }), purse = () => useGameStore.getState().coins;
  const s = makeSecrets({ getState: useGameStore.getState, setState: useGameStore.setState as never, now: () => clock, mobs: () => [], remove: () => {} });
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
