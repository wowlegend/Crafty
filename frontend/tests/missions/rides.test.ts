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
import { makeTravel } from '../../src/travel/travel.ts';
import { getClimateSeed, seedClimate, surfaceBlockAt } from '../../src/world/climate.ts';

let clock = 5000;
vi.mock('../../src/game/worldClock.ts', async (load) => ({ ...await load<object>(), worldNow: () => clock, isWorldFrozen: () => false }));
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
let tr = makeTravel(), v = { x: 0, y: 0, z: 0 }, frames = 0;
/** The Player's frames, 30 a second, with the land under them and nothing else, until `done`. */
function play(ms: number, done?: () => boolean) {
  for (const end = clock + ms; clock < end && !done?.();) {
    clock += 1000 / 30;
    const p = net.at, grounded = p.y <= ground(p.x, p.z) + 0.95;
    const trip = travelPlayer(tr, { dt: 1 / 30, grounded, live: true, jumped: false, input: getInput(), camera, pos: { ...p }, vx: v.x, vy: v.y, vz: v.z, face: null, world, rapier: RAPIER, body, filter: () => true });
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
