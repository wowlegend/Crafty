import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { blowLands } from '../combat/blowPath.ts';
import type { Mob } from '../ecs/entity.ts';
import { ecs } from '../ecs/world.ts';
import { GameMethods } from '../GameMethods.ts';
import { mobEntity } from '../game/mobTypes.ts';
import { worldNow } from '../game/worldClock.ts';
import { setActive } from '../input/inputState.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { createGroundIndex } from '../world/groundIndex.ts';
import { createEditSeq, createPlacedCellColliders } from '../world/placedCellColliders.ts';
import { eye } from './eye.ts';
import { clearFields, raise, stepFields, whirl } from './fields.ts';
import { clearSpells, press, release, spikes, stepHeld, stepPatches } from './spells.ts';
import { burning } from './states.ts';
import { clearStage, lay, runDue } from './stage.ts';
import { dropWalls, stepWalls } from './wall.ts';

beforeAll(() => RAPIER.init());
const mobs: Mob[] = [], was = useGameStore.getState();
let physics: Parameters<typeof stepWalls>[0], ground: ReturnType<typeof createGroundIndex>;
beforeEach(() => {
  vi.useFakeTimers();
  vi.advanceTimersByTime(5000);
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  physics = { world, rapier: RAPIER } as unknown as typeof physics;
  ground = createGroundIndex();
  GameMethods.placedCells = createPlacedCellColliders(world, RAPIER, createEditSeq(), ground);
  eye.at.set(0, 1.6, 0); eye.dir.set(0, 0, -1); eye.hand.set(-0.3, 1.3, -0.7);
  setActive(true);
  useGameStore.setState({ isAlive: true, useMana: () => true, playerPosition: { x: 0, y: 1.6, z: 0 }, gameCamera: null, getMobFloor: () => 0, getMobGroundLevel: () => 0, playerRigidBodyRef: { current: { translation: () => ({ x: 0, y: 0.9, z: 0 }) } } } as never);
});
afterEach(() => {
  clearSpells(); clearFields(); dropWalls(physics); clearStage();
  for (const e of mobs.splice(0)) ecs.remove(e);
  delete GameMethods.placedCells;
  delete GameMethods.damageMob;
  useGameStore.setState({ useMana: was.useMana, getMobFloor: was.getMobFloor, getMobGroundLevel: was.getMobGroundLevel, playerRigidBodyRef: was.playerRigidBodyRef, playerPosition: was.playerPosition });
  setActive(false);
  vi.useRealTimers();
});
const pass = (ms: number) => { for (let t = 0; t < ms; t += 50) { vi.advanceTimersByTime(50); stepHeld(0.05); stepPatches(); stepWalls(physics); runDue(); physics.world.step(); } };
/** Whether something `m` metres down the line stops a body's walk across it, and a blow over it. */
const stops = (m: number) => {
  const ray = new RAPIER.Ray({ x: 3, y: 0.8, z: -m }, { x: -1, y: 0, z: 0 });
  return [physics.world.castRay(ray, 6, true) !== null, !blowLands(ground.floorAt, { x: 1.5, z: -m }, 0, { x: -1.5, z: -m }, 0)];
};

it('the ridge of ice is a wall: to the player, to whoever walks by the land\'s index and to a blow, for as long as it stands', () => {
  press('frost'); pass(400); release('frost'); pass(1000);
  expect(spikes.length).toBeGreaterThan(5);
  const [near, far] = [-spikes[0].z, -spikes.at(-1)!.z], along: number[] = [];
  for (let m = near + 0.4; m < far - 0.4; m += 0.4) along.push(m);
  expect(along.map((m) => stops(m)[1]), 'no way through anywhere along it').toEqual(along.map(() => true));
  expect([stops(near), stops(far)].map(([body]) => body)).toEqual([true, true]);
  expect(stops(far + 3)).toEqual([false, false]);
  pass(7000);
  expect([stops(near), stops(far)]).toEqual([[false, false], [false, false]]);
  expect(physics.world.colliders.len()).toBe(0);
});

it('a second ridge over the first goes as far', () => {
  useGameStore.setState({ getMobFloor: ((x: number, z: number, feet: number) => { const f = ground.floorAt(x, z, feet); return f === null ? 0 : f; }) as never });
  press('frost'); pass(400); release('frost'); pass(1000);
  const n = spikes.length;
  press('frost'); pass(400); release('frost'); pass(1000);
  expect(spikes.length).toBe(2 * n);
});

it('it closes on nobody: where a monster stands it is solid once they have gone', () => {
  press('frost'); pass(400); release('frost'); pass(60);
  const e = mobEntity('zombie', 800, new THREE.Vector3(0, 0.5, -6));
  e.elite = 'captain'; // thrown no way off
  ecs.add(e); mobs.push(e);
  const at = () => -spikes.reduce((a, b) => (Math.abs(b.z + 6) < Math.abs(a.z + 6) ? b : a)).z;
  pass(1000);
  expect(stops(at())).toEqual([false, false]);
  e.position.set(9, 0.5, -6);
  pass(100);
  expect(stops(at())).toEqual([true, true]);
});

/** Stone three high all along the column x = 1. */
const walled = () => useGameStore.setState({ getMobFloor: ((x: number, _z: number, feet: number) => (Math.floor(x) !== 1 ? 0 : feet < 3 ? Infinity : 3)) as never });
const stand = (id: number, x: number, z = 0) => { const e = mobEntity('zombie', id, new THREE.Vector3(x, 0.5, z)); ecs.add(e); mobs.push(e); return e; };

it('fire that a wall threw back burns on this side of it, and nobody behind it', () => {
  walled();
  const behind = stand(801, 2.4), before = stand(802, 0);
  lay('fire', { x: 1, y: 0, z: 0 }, 1.7, 3000, 'player'); // on the wall's very face
  pass(1500);
  expect([burning(before, worldNow()), burning(behind, worldNow())]).toEqual([true, false]);
});

it('a pillar touches and draws who is in the open, and nobody behind the wall', () => {
  walled();
  const hurt = new Set<unknown>();
  GameMethods.damageMob = ((id: number) => { hurt.add(id); return mobs.find((e) => e.id === id) ?? null; }) as never;
  const behind = stand(811, 2.4), open = stand(812, -2.4);
  raise('void', { x: 0.4, y: 0, z: 0 }, 4000, 1);
  for (let t = 0; t < 1500; t += 50) { vi.advanceTimersByTime(50); stepFields(0.05); }
  expect([...hurt]).toEqual([812]);
  expect([!!behind.slide, !!behind.gripped, !!open.slide || !!open.gripped]).toEqual([false, false, true]);
});

it('a whirlwind goes to one it can reach, past a nearer one behind the wall', () => {
  walled();
  const hurt = new Set<unknown>();
  GameMethods.damageMob = ((id: number) => { hurt.add(id); return mobs.find((e) => e.id === id) ?? null; }) as never;
  stand(821, 2.4); stand(822, -7);
  whirl('storm', { x: 0, y: 0, z: 0 }, 5000);
  for (let t = 0; t < 3000; t += 50) { vi.advanceTimersByTime(50); stepFields(0.05); }
  expect([...hurt]).toEqual([822]);
});
