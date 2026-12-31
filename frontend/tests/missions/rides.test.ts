// What carries a player through the air, a rainbow, the sky whale and a storm that walks: whom it takes, when it lets go, and what it pays. Through the
// player's own frames (travel/playerTravel.ts), over the land itself.
import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { PerspectiveCamera } from 'three';
import { CYCLE_UNITS } from '../../src/game/dayNight.ts';
import { GameMethods } from '../../src/GameMethods.ts';
import { getInput, resetInput, setActive, setIntent } from '../../src/input/inputState.ts';
import { clears, shows } from '../../src/missions/secrets/bowWay.ts';
import { makeSecrets } from '../../src/missions/secrets/secrets.ts';
import { statuesNear } from '../../src/missions/secrets/statues.ts';
import { useGameStore } from '../../src/store/useGameStore.tsx';
import { travelPlayer } from '../../src/travel/playerTravel.ts';
import { liveGear } from '../../src/travel/gear.ts';
import { makeTravel } from '../../src/travel/travel.ts';
import { getClimateSeed, seedClimate, surfaceBlockAt } from '../../src/world/climate.ts';

/** This page's clock, and how far ahead of it the one of whoever leads the world is. */
let clock = 5000, ahead = 0;
vi.mock('../../src/game/worldClock.ts', async (load) => ({ ...await load<object>(), worldNow: () => clock, leaderNow: () => clock + ahead, isWorldFrozen: () => false }));
const net = vi.hoisted(() => ({ at: { id: 0, x: 0, y: 0, z: 0 } }));
vi.mock('../../src/net/players.ts', async (load) => ({ ...await load<object>(), me: () => net.at, players: () => [net.at] }));

vi.mock('../../src/net/role.ts', async (load) => {
  const does: Record<string, (args: unknown, by: unknown) => void> = {};
  return { ...await load<object>(), onAct: (name: string, fn: () => void) => { does[name] = fn; }, act: (name: string, args: unknown) => { does[name]?.(args, net.at); return true; } };
});

const S = useGameStore, camera = new PerspectiveCamera();
let secrets: ReturnType<typeof makeSecrets>, world: RAPIER.World, body: RAPIER.RigidBody;
beforeAll(async () => {
  seedClimate(12345);
  await RAPIER.init();
  world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
  world.step();
  camera.updateMatrixWorld();
});
beforeEach(() => {
  resetInput(); setActive(true);
  S.setState({ isAlive: true, isDay: true, coins: 0, missions: {}, travelGear: {} });
  secrets = makeSecrets({ getState: S.getState, setState: S.setState, now: () => clock, mobs: () => [], remove: () => {} });
  GameMethods.mission = secrets as never;
  GameMethods.hasPower = (n) => n === 'glider';
});

const ground = (x: number, z: number) => surfaceBlockAt(x, z).groundY + 0.5, high = () => net.at.y - ground(net.at.x, net.at.z), coins = () => S.getState().coins ?? 0;
let tr = makeTravel(), v = { x: 0, y: 0, z: 0 }, frames = 0, live = true;
/** The Player's frames, 30 a second, with the land under them and nothing else, until `done`. */
function play(ms: number, done?: () => boolean) {
  for (const end = clock + ms; clock < end && !done?.();) {
    clock += 1000 / 30;
    const p = net.at, grounded = p.y <= ground(p.x, p.z) + 0.95;
    const trip = travelPlayer(tr, { dt: 1 / 30, grounded, live, jumped: false, input: getInput(), camera, pos: { ...p }, vx: v.x, vy: v.y, vz: v.z, face: null, world, rapier: RAPIER, body, filter: () => true });
    v = trip ? { ...trip.vel } as typeof v : { x: 0, y: grounded ? 0 : v.y - 26 / 30, z: 0 };
    p.x += v.x / 30; p.z += v.z / 30; p.y = Math.max(ground(p.x, p.z) + 0.9, p.y + v.y / 30);
    if (++frames % 8 === 0) secrets.tick();
  }
}
const jump = () => { for (const on of [true, false]) { setIntent('kite', on); setIntent('jump', on); if (on) play(60); } };
const stand = (x: number, z: number) => { Object.assign(net.at, { x, z, y: ground(x, z) + 0.9 }); v = { x: 0, y: 0, z: 0 }; tr = makeTravel(); };
const looks = (x: number, y: number) => { camera.rotation.set(x, y, 0, 'YXZ'); camera.updateMatrixWorld(); };
/** A rainbow stands, and the player at one foot of it. */
function atBow() {
  const seed = getClimateSeed();
  let t = 1;
  while (clears(seed, Math.floor(t)) === null || shows(seed, t * CYCLE_UNITS) <= 0.99) t += 0.01;
  S.setState({ gameTime: t * CYCLE_UNITS });
  stand(0, 0);
  for (let i = 0; i < 200 && !secrets.bow.near().length; i++) { clock += 250; secrets.tick(); }
  const q = secrets.bow.near()[0]!;
  stand(q.a.x, q.a.z);
  return q;
}

/** The land is looked over from where they are, in no time at all. */
const look = () => { for (let i = 0; i < 100; i++) { clock += 1; secrets.tick(); } };
/** A storm that stands, on the first day that one does near one of a few places. */
function storm() {
  for (let day = 1; day < 40; day++) for (const [x, z] of [[0, 0], [1500, 0], [-1500, 0], [0, 1500], [0, -1500], [3000, 3000], [-3000, 3000], [3000, -3000], [-3000, -3000]] as const) {
    S.setState({ gameTime: (day + 0.3) * CYCLE_UNITS });
    stand(x, z);
    for (let i = 0; i < 60; i++) { clock += 250; secrets.tick(); }
    const [q] = secrets.gyre.near();
    if (q) { S.setState({ coins: 0, travelGear: {} }); secrets.reset(); look(); return q; }
  }
  throw new Error('no storm');
}
/** The page is loaded anew: the player's save comes back, and what the secrets knew does not. */
const reload = () => { S.setState({ travelGear: liveGear(JSON.parse(JSON.stringify(S.getState().travelGear))) }); secrets.reset(); };

it('a rainbow ridden to its end pays once, though the page is loaded again', () => {
  const q = atBow();
  play((q.secs + 3) * 1000);
  expect(coins()).toBe(90);
  reload();
  stand(q.a.x, q.a.z);
  play((q.secs + 4) * 1000);
  expect(Math.hypot(net.at.x - q.b.x, net.at.z - q.b.z), 'SETUP: it did not carry them again').toBeLessThan(5);
  expect(coins()).toBe(90);
});

it('whoever stands where a rainbow sets them down stays there, and rides back once they step out and in again', () => {
  const q = atBow();
  play((q.secs + 3) * 1000);
  play(12000);
  expect(Math.hypot(net.at.x - q.b.x, net.at.z - q.b.z)).toBeLessThan(5);
  stand(q.b.x + 12, q.b.z); play(500);
  stand(q.b.x, q.b.z); play(1000);
  expect(secrets.bow.riding()).toBeGreaterThan(0);
});

it('the light in a storm\'s eye pays once, though the page is loaded again', () => {
  const q = storm(), eye = () => { const m = secrets.gyre.at(q); stand(m.x, m.z); look(); };
  eye();
  expect([coins(), secrets.gyre.has(q)]).toEqual([100, false]);
  reload(); eye();
  expect([coins(), secrets.gyre.has(q)]).toEqual([100, false]);
});

it('a storm that walks over a cave leaves whoever is in it alone', () => {
  const q = storm(), wall = (up: number) => {
    const m = secrets.gyre.at(q);
    stand(m.x + 28, m.z); net.at.y += up;
    secrets.gyre.tick();
    const seen = [secrets.gyre.carry(net.at) !== null, secrets.gyre.thick(net.at) > 0.5];
    secrets.reset(); look();
    return seen;
  };
  expect(wall(-30)).toEqual([false, false]);
  expect(wall(0)).toEqual([true, true]);
});

it('friends see the storm and the whale in one place, whenever each of them opened the page', () => {
  const q = storm(), where = () => [secrets.gyre.at(q), secrets.whale.due()], hosts = where();
  clock -= 45000; ahead = 45000;
  try { expect(where()).toEqual(hosts); } finally { clock += 45000; ahead = 0; }
});

it('whoever jumps off a rainbow and opens their kite has let go of it, and is not paid for its end', () => {
  atBow();
  play(6000);
  expect(secrets.bow.riding(), 'SETUP: it never took them').toBeGreaterThan(0);
  looks(-0.5, 0); jump(); play(500);
  expect([tr.mode, secrets.bow.riding()]).toEqual(['glide', -1]);
  play(90000, () => tr.mode === null);
  play(1000);
  expect(coins()).toBe(0);
});

it('neither a hook they have not got nor a key pressed in a panel throws a rider off', () => {
  atBow();
  play(6000);
  expect(secrets.bow.riding(), 'SETUP: it never took them').toBeGreaterThan(0);
  setIntent('hook', true); play(60); setIntent('hook', false);
  expect(secrets.bow.riding()).toBeGreaterThan(0);
  live = false; jump(); live = true;
  expect(secrets.bow.riding()).toBeGreaterThan(0);
});

it('whoever glides down from the sky whale is not snatched up again', () => {
  S.setState({ isDay: false, gameTime: CYCLE_UNITS * 3.6 });
  const [w] = statuesNear({ x: 0, z: 0 }, 6000, ['whale']);
  stand(w!.x, w!.z); secrets.tick();
  play(100000, () => secrets.whale.due() < 80 && secrets.whale.due() > 60 && high() > 20);
  looks(-1.2, 0); jump(); play(400);
  expect(tr.mode, 'SETUP: no kite opened').toBe('glide');
  let turn = 0;
  play(60000, () => { looks(-1.2, turn += 0.05); return tr.mode === null; });
  let up = 0;
  play(6000, () => { up = Math.max(up, high()); return false; });
  expect(up).toBeLessThan(4);
});

it('a rainbow takes nobody in a beast\'s body, and does once they are themselves again', () => {
  atBow();
  S.setState({ beastFormActive: true });
  play(4000);
  expect(secrets.bow.riding()).toBe(-1);
  S.setState({ beastFormActive: false });
  play(1000);
  expect(secrets.bow.riding()).toBeGreaterThan(0);
});
