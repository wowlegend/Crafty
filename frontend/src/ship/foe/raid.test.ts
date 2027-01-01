import { afterAll, beforeEach, expect, it, vi } from 'vitest';
import { GameMethods } from '../../GameMethods.ts';
import { clearPlayerPoint, setPlayerPoint } from '../../game/playerPoint.ts';
import { setNetRole } from '../../net/role.ts';
import { setFriends } from '../../net/players.ts';
import { sharedVessels } from '../../net/vessels.ts';
import { useGameStore } from '../../store/useGameStore.tsx';
import { SEA_LEVEL } from '../../world/oceanProfile.ts';
import { newHull, type Hull } from '../sail.ts';
import { CAPTAINS, FIRST_SUIT } from './captains.ts';
import { burns, foe, hasten, stepRaid } from './raid.ts';

vi.mock('../../world/climate.ts', async (real) => ({ ...(await real<typeof import('../../world/climate.ts')>()), surfaceBlockAt: () => ({ groundY: 4 }) }));
vi.mock('../../world/standingWaveHere.ts', async (real) => ({ ...(await real<object>()), onWave: () => false }));
const time = vi.hoisted(() => ({ now: 1e6 }));
vi.mock('../../game/worldClock.ts', async (real) => ({ ...(await real<object>()), worldNow: () => time.now }));
const heard = vi.hoisted(() => [] as ((at: { x: number; y: number; z: number }, r: number) => void)[]);
vi.mock('../gun.ts', async (real) => ({ ...(await real<object>()), onBlast: (cb: (typeof heard)[number]) => { heard.push(cb); return () => {}; } }));
vi.mock('../../sea/seaHere.ts', () => ({ seaHere: () => ({ islands: [{ id: 'reef', x: 9000, z: 0 }] }) }));

let aboard = true;
const ship: Hull = newHull({ x: 0, z: 0, yaw: 0 }, SEA_LEVEL), st = useGameStore.getState, hurt: unknown[] = [], won = { coins: 0, xp: 0, bag: [] as string[] };
/** So many seconds of it, the ship going `v` metres a second unless she lies. */
const sail = (seconds: number, v = 8) => { for (let i = 0; i < seconds * 20; i++) { time.now += 50; ship.vz = -v; ship.z -= v * 0.05; setPlayerPoint({ x: ship.x, y: ship.y + 2, z: ship.z }); stepRaid(0.05); } };
/** One of our balls comes down on her: where she is, or `off` metres behind her middle. */
const shoot = (off = 0) => { const h = foe.hull, p = { x: h.x + Math.sin(h.yaw) * off, y: h.y + 1, z: h.z + Math.cos(h.yaw) * off }; for (const cb of heard) cb(p, 5); };

beforeEach(() => {
  aboard = true; hurt.length = 0; Object.assign(won, { coins: 0, xp: 0 }); won.bag = [];
  Object.assign(ship, newHull({ x: 0, z: 0, yaw: 0 }, SEA_LEVEL));
  GameMethods.ship = { hull: () => ship, aboard: () => aboard, bears: () => false, boarding: null } as never;
  useGameStore.setState({
    helm: 0, isDay: true, isAlive: true, missions: {}, raid: null, missionCard: null, maxHealth: 200, worldLoadedAt: (Number(st().worldLoadedAt) || 0) + 1, dawnRush: null, bossActive: false,
    damagePlayer: ((...a: unknown[]) => { hurt.push(a); }) as never, addCoins: ((n: number) => { won.coins += n; }) as never, grantXP: ((n: number) => { won.xp += n; }) as never,
    addToInventory: ((id: string) => { won.bag.push(id); return 0; }) as never, playSpatialSound: (() => {}) as never,
  });
});
afterAll(() => { setNetRole('solo'); setFriends([]); clearPlayerPoint(); GameMethods.ship = undefined as never; });

it('whoever sails a little while by day meets the first captain, sinks her, and sails on under her sails', () => {
  sail(10);
  expect(st().raid, 'not at once').toBeNull();
  for (let i = 0; i < 20 && !st().raid; i++) sail(0.5);
  expect(st().raid).toMatchObject({ n: 0, left: 5, whole: 5 });
  expect(st().missionCard).toMatchObject({ id: 'raid.custard' });
  expect(Math.hypot(foe.hull.x - ship.x, foe.hull.z - ship.z), 'a long way off').toBeGreaterThan(60);
  shoot(); shoot(); // the second while she reels from the first
  expect(st().raid?.left ?? 5).toBe(5);
  sail(0.1);
  expect(st().raid!.left).toBe(4);
  for (let i = 0; i < 4; i++) { sail(2); shoot(); }
  sail(0.1);
  expect(st().missions.captains).toEqual({ n: 1, suit: FIRST_SUIT });
  expect(st().raid).toBeNull();
  expect(foe.sink()).toBeGreaterThan(0);
});

it('pays whoever was there, once', async () => {
  hasten(); sail(1.5);
  for (let i = 0; i < 5; i++) { shoot(); sail(2); }
  await Promise.resolve();
  expect(won.coins).toBeGreaterThan(50);
  expect(won.bag).toHaveLength(1);
});

it('nobody has to fight: she lets go of whoever goes ashore, and comes again as she was another time', () => {
  hasten(); sail(1.5);
  expect(st().raid).not.toBeNull();
  sail(1); shoot(); sail(0.1);
  aboard = false;
  sail(16, 0);
  expect(st().raid).toBeNull();
  expect(st().missions.captains).toBeUndefined();
  aboard = true;
  sail(60);
  expect(st().raid, 'not straight away').toBeNull();
  hasten(); sail(1.5);
  expect(st().raid).toMatchObject({ n: 0, left: 5 });
});

it('nobody comes by night, in a boss\u2019s fight, or to a ship that lies with nobody at her wheel', () => {
  for (const s of [{ isDay: false }, { bossActive: true }, { helm: -1 }]) {
    useGameStore.setState({ isDay: true, bossActive: false, helm: 0, ...s });
    hasten(); sail(3);
    expect(st().raid, JSON.stringify(s)).toBeNull();
  }
});

it('the one in iron feels a ball only at her stern', () => {
  useGameStore.setState({ missions: { captains: { n: 3, suit: 0 } } });
  hasten(); sail(1.5);
  expect(st().raid).toMatchObject({ n: 3 });
  shoot(); sail(2); shoot(-5); sail(2);
  expect(st().raid!.left).toBe(st().raid!.whole);
  shoot(6); sail(0.1);
  expect(st().raid!.left).toBe(st().raid!.whole - 1);
});

it('the fire on the water burns whoever lies in it, and is out when he is sunk', () => {
  useGameStore.setState({ missions: { captains: { n: 2, suit: 0 } } });
  hasten(); sail(1.5);
  foe.landed.push({ x: ship.x, z: ship.z });
  sail(0.1, 0); hurt.length = 0;
  sail(3, 0);
  expect(hurt.length).toBeGreaterThan(1);
  expect(burns.length).toBeGreaterThan(0);
  for (let i = 0; i < CAPTAINS[2].whole; i++) { shoot(); sail(2, 0); }
  expect(st().missions.captains).toMatchObject({ n: 3 });
  expect(burns).toHaveLength(0);
});

it('a friend at the wheel sees the same captain, and is paid where the host, far off, is not', async () => {
  hasten(); sail(2);
  const vessel = sharedVessels().get('captain')!, pose = vessel.read()!;
  // On the friend's page.
  setNetRole('guest', () => true);
  useGameStore.setState({ missions: {}, raid: null, missionCard: null, worldLoadedAt: Number(st().worldLoadedAt) + 1 });
  vessel.put(pose, 0);
  time.now += 50; stepRaid(0.05);
  expect(st().raid).toMatchObject({ n: 0, left: 5 });
  expect(st().missionCard).toMatchObject({ id: 'raid.custard' });
  vessel.put(pose.map((v, i) => (i === 19 ? 4 : v)), 0); // four blows told
  time.now += 50; stepRaid(0.05);
  expect(st().raid!.left).toBe(1);
  vessel.put(null, 0);
  useGameStore.setState({ missions: { captains: { n: 1, suit: FIRST_SUIT } } });
  await Promise.resolve();
  expect(won.coins).toBeGreaterThan(0);
  time.now += 50; stepRaid(0.05);
  expect(foe.sink(), 'she is seen going under').toBeGreaterThan(0);
  setNetRole('solo');
});
