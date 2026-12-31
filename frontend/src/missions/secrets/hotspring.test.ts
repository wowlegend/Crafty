// A warm spring (hotspring.ts): its water heals, its vent throws, and the first throw gives up its secret, once.
import { expect, it, vi } from 'vitest';
let clock = 5000;
const at = vi.hoisted(() => ({ id: 0, x: 0, y: 0, z: 0, alive: true }));
vi.mock('../../game/worldClock.ts', async (load) => ({ ...await load<object>(), worldNow: () => clock }));
vi.mock('../../net/players.ts', async (load) => ({ ...await load<object>(), me: () => at, players: () => [at] }));
import { BODY_OVER_FEET_M } from '../../combat/swingOrigin.ts';
import { GAME_UNITS_PER_SECOND } from '../../game/dayNight.ts';
import { setFriends } from '../../net/players.ts';
import { sharedSeconds } from '../../net/sharedClock.ts';
import { useGameStore } from '../../store/useGameStore.tsx';
import { seedClimate } from '../../world/climate.ts';
import { greatLandmarkOf, landmarkStanding } from '../../world/landmarkField.ts';
import { pools, VENT, WADE_M } from '../../world/hotspring.ts';
import { ERUPTS, roundOf } from '../../world/hotspringClock.ts';
import { fromStatue } from './kind.ts';
import { makeSecrets } from './secrets.ts';

it('heals who bathes, throws who climbs, and pays once', () => {
  seedClimate(12345);
  const secrets = makeSecrets({ getState: useGameStore.getState, setState: useGameStore.setState as never, now: () => clock, mobs: () => [], remove: () => {} });
  useGameStore.subscribe((s, was) => { if (s.missions !== was.missions) secrets.changed(was.missions); });
  let s = null;
  for (let i = -9; i < 9 && !s; i++) for (let j = -9; j < 9 && !s; j++) { const g = greatLandmarkOf(i, j), st = g && landmarkStanding(g); if (st?.kind === 'hotspring') s = { key: `${g!.cx}_${g!.cz}`, x: g!.worldX, z: g!.worldZ, ...st }; }
  if (!s) throw new Error('SETUP: no warm spring');
  const spring = s, stand = (p: { x: number; z: number }, up: number) => Object.assign(at, fromStatue(spring, p), { y: spring.y + up + BODY_OVER_FEET_M });
  const run = (ms: number) => { for (const end = clock + ms; clock < end; clock += 250) secrets.tick(); };
  const pool = pools()[60]!;
  useGameStore.setState({ playerHealth: 20, maxHealth: 100, isAlive: true, missions: {} as never });
  stand(pool, pool.y - WADE_M); run(5000);
  expect(useGameStore.getState().playerHealth).toBeGreaterThan(30);
  stand({ x: 0, z: 0 }, 0.5); const had = useGameStore.getState().playerHealth; run(5000);
  expect(useGameStore.getState().playerHealth, 'dry land').toBe(had);
  while (roundOf(clock / 1000, spring.x, spring.z) > 1) clock += 250;
  clock += 1000;
  stand(VENT, VENT.y - 1);
  expect(secrets.lift(at)).toBeGreaterThan(8);
  expect(secrets.found(spring.key)).toBe(0);
  stand(VENT, VENT.y + 12); expect(secrets.lift(at)).toBeGreaterThan(8); run(500);
  expect(secrets.found(spring.key)).toBeGreaterThan(3);
  expect(secrets.soft(at)).toBeLessThan(9);
  const purse = useGameStore.getState().coins;
  clock += ERUPTS.every * 1000; run(500);
  expect(useGameStore.getState().coins).toBe(purse);
});

it('goes round while a night is held with a friend in, and is by the leader\'s hour again once that goes on', () => {
  setFriends([{ id: 1, self: false, x: 3, y: 65, z: 0, alive: true } as never]);
  const hour = (seconds: number) => useGameStore.setState({ gameTime: seconds * GAME_UNITS_PER_SECOND, isDay: false, dawnRush: null }), seen = new Set<number>();
  hour(500);
  for (let i = 0; i < 100 * 20; i++) { clock += 50; seen.add(Math.floor(roundOf(sharedSeconds(), 0, 0))); }
  expect(seen.size, 'the seconds of a round that were ever had').toBe(ERUPTS.every);
  hour(501);
  expect(sharedSeconds()).toBeCloseTo(501);
  setFriends([]);
});
