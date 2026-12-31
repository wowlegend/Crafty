// The frozen bay (world/frozenBays.ts) and the old one under it (missions/secrets/listener.ts): what is built beside it, a dive under it, and who runs from what they woke. And what the
// village tells of it and of the rest (missions/secrets/rumours.ts).
import { beforeAll, beforeEach, expect, it, vi } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import { openWaterAt } from '../../src/player/probe.ts';
import { makeListener } from '../../src/missions/secrets/listener.ts';
import { makeRumours } from '../../src/missions/secrets/rumours.ts';
import { useGameStore } from '../../src/store/useGameStore.tsx';
import { bayNear, bayOf, onIce } from '../../src/world/bayHere.ts';
import { climateNoise, seedClimate, surfaceBlockUnderfoot } from '../../src/world/climate.ts';
import { bayIn, FLOOR_M, floorOf, HOLE_R, ICE_FACE, type FrozenBay } from '../../src/world/frozenBays.ts';
import { SEA_LEVEL } from '../../src/world/oceanProfile.ts';
import { WRECK_SQUARE_M, wreckIn } from '../../src/world/wrecks.ts';

const here = vi.hoisted(() => ({ t: 100_000, at: { x: 0, y: 30.6, z: 0 } }));
vi.mock('../../src/game/worldClock.ts', async (whole) => ({ ...(await whole<object>()), worldNow: () => here.t }));
vi.mock('../../src/net/players.ts', async (whole) => ({ ...(await whole<object>()), me: () => ({ id: 0, self: true, alive: true, ...here.at }) }));
const away = (p: { x: number; z: number }, q: { x: number; z: number }) => Math.hypot(p.x - q.x, p.z - q.z);
/** The bay by (x, z) as the page finds it: a square a call. */
const find = (x: number, z: number) => { let b: FrozenBay | null = null; for (let i = 0; i < 12; i++) b = bayNear(x, z); return b; };

beforeAll(async () => { await RAPIER.init(); });
beforeEach(() => { seedClimate(12345); useGameStore.setState({ worldBlocks: new Map(), travelGear: {}, isDay: true, isAlive: true }); find(5000, 5000); });

it('what is set down on its ice or on the shore beside it leaves it there; what stands in the water keeps it away', () => {
  const b = find(-549, 413)!, stands = (key: string) => { useGameStore.setState({ worldBlocks: new Map([[key, 1]]) }); find(b.x + 700, b.z); return find(b.x, b.z)?.key; };
  expect(onIce(b, { x: b.x + 12, y: ICE_FACE + 1.6, z: b.z })).toBe(true);
  expect(stands(`${Math.floor(b.x + 12)}_${Math.floor(ICE_FACE + 0.01)}_${Math.floor(b.z)}`), 'on the ice').toBe(b.key);
  expect(stands(`${Math.floor(b.x + b.dx * (b.r - 3))}_27_${Math.floor(b.z + b.dz * (b.r - 3))}`), 'dug into the beach').toBe(b.key);
  expect(stands(`${Math.floor(b.x + 12)}_24_${Math.floor(b.z)}`), 'under the sea').toBeUndefined();
});

it('there is water under it, to swim up in', () => {
  const bay = bayIn(-1, 0, surfaceBlockUnderfoot)!, world = new RAPIER.World({ x: 0, y: 0, z: 0 }), body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(bay.x, ICE_FACE, bay.z)), { points, index } = floorOf(bay);
  world.createCollider(RAPIER.ColliderDesc.trimesh(points, index), body);
  world.createCollider(RAPIER.ColliderDesc.cuboid(HOLE_R + 0.6, FLOOR_M / 2, HOLE_R + 0.6).setTranslation(0, -FLOOR_M / 2, 0), body);
  world.step();
  const water = (r: number, y: number) => openWaterAt({ world, rapier: RAPIER, body: { current: null }, others: undefined } as never, { x: bay.x - bay.dx * r, y, z: bay.z - bay.dz * r });
  for (const [r, down] of [[2, 3], [12, 3], [12, 6]] as const) expect(water(r, SEA_LEVEL - down), `${r} m from its middle, ${down} m down`).not.toBeNull();
  world.free();
});

it('none froze over a sunken ship', () => {
  let bays = 0;
  for (const seed of [12345, 777, 4242]) {
    seedClimate(seed);
    for (let i = -3; i < 3; i++) for (let j = -3; j < 3; j++) {
      const b = bayOf(i, j);
      if (!b) continue;
      bays++;
      const u = Math.floor(b.x / WRECK_SQUARE_M), v = Math.floor(b.z / WRECK_SQUARE_M);
      for (let k = 0; k < 9; k++) { const w = wreckIn(u - 1 + (k % 3), v - 1 + Math.floor(k / 3), climateNoise()); if (w) expect(away(w, b)).toBeGreaterThan(b.r); }
    }
  }
  expect(bays).toBeGreaterThan(8);
});

it('whoever ran for the shore as it broke the ice can come back and call it again', () => {
  const b = find(-549, 413)!, once = new Set<string>();
  let due: { at: number; then: () => void }[] = [];
  const l = makeListener({ say: () => {}, sound: () => {}, once: (w: string) => !once.has(w) && !!once.add(w), away, later: (ms: number, then: () => void) => { due.push({ at: here.t + ms, then }); }, push: () => {}, night: () => false } as never);
  const run = (ms: number, off = 0) => { for (let k = 0; k < ms; k += 250) { here.t += 250; here.at.x += off * 0.25; const now = due.filter((d) => d.at <= here.t); due = due.filter((d) => d.at > here.t); now.forEach((d) => d.then()); l.tick(); } };
  const knocks = () => { for (let i = 0; i < 3; i++) { expect(l.use(), `knock ${i + 1}`).toBe(true); run(i < 2 ? 4000 : 0); } };
  Object.assign(here.at, { x: b.x + 12, y: ICE_FACE + 1.6, z: b.z });
  run(1000);
  knocks();
  run(14000, 6);
  expect(useGameStore.getState().travelGear.bays ?? 0, 'they were gone before it gave').toBe(0);
  run(20000);
  here.at.x = b.x + 12;
  run(1000);
  knocks();
  run(12000);
  expect(useGameStore.getState().travelGear.bays).toBe(1);
}, 20000);

it('the village tells of another once they have stood before the first, though it is not solved, on this page and on the next', () => {
  const said: string[] = [], found = { found: () => 0, say: (line: string, { far }: { far: number }) => said.push(`${line} ${far}`), away };
  for (let page = 0; page < 2; page++) {
    const told = makeRumours(found as never, () => here.t), run = (n: number) => { while (n-- > 0) { here.t += 250; told.tick(true); } };
    for (let round = 0; round < 2; round++) {
      Object.assign(here.at, { x: 3, y: 52, z: 6 });
      run(5 * 60 * 4 + 200);
      const to = told.leads()!;
      Object.assign(here.at, { x: to.x, z: to.z });
      run(8);
    }
  }
  expect(new Set(said).size).toBe(4);
}, 30000);
