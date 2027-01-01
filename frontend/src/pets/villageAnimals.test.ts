// The hand held out to the village's cat, in the running store: offered in reach and in view, and every friend's page hears of it.
import { expect, it, vi } from 'vitest';
import { advance, worldNow } from '../game/clock.ts';
import { ecs } from '../ecs/world.ts';
import { emit, on, EVENTS } from '../game/eventBus.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { EYE_HEIGHT_M } from '../combat/swingOrigin.ts';
import { animals, animalsHere, catOffer, installAnimals, stepVillageAnimals, strokeCat, swingAtHens } from './villageAnimals.ts';

const cat = animals.at(-1)!;
/** The player on foot at (x, z), who looks along (dx, dz). */
function stand(x: number, z: number, dx: number, dz: number, over = 0) {
  const d = Math.hypot(dx, dz) || 1, elements = [1, 0, 0, 0, 0, 1, 0, 0, -dx / d, 0, -dz / d, 0, x, 53, z, 1];
  const at = { x, y: 52 + over + 0.9 + EYE_HEIGHT_M, z };
  useGameStore.setState({ isAlive: true, isDay: true, playerPosition: at, gameCamera: { position: at, matrixWorld: { elements } } } as never);
}
let wall = 0;
const run = (s: number) => { for (let t = 0; t < s; t += 0.05) { wall += 50; advance(wall, wall, false, 1); stepVillageAnimals(0.05); } };

it('the cat can be stroked by who stands before it and looks at it, and is glad for a while', () => {
  const heard = vi.fn(), sound = vi.fn();
  installAnimals();
  on(EVENTS.catStroked, heard);
  useGameStore.setState({ getMobFloor: () => 52, getMobGroundLevel: () => 52, playSpatialSound: sound, triggerGPUSparks: vi.fn() } as never);
  stand(300, 300, 0, 1);
  run(0.2);
  expect(animalsHere()).toBe(false);
  expect(catOffer()).toBe(null);
  stand(20, 20, 0, 1);
  run(0.3);
  expect(animalsHere()).toBe(true);
  expect(cat.y).toBeGreaterThan(51.9);
  stand(cat.x + 1.2, cat.z, 1, 0); // its back to it
  run(0.1);
  expect(catOffer()).toBe(null);
  expect(strokeCat()).toBe(false);
  stand(cat.x + 1.2, cat.z, -1, 0);
  run(0.1);
  expect(catOffer()).toBe('act.stroke');
  // Somebody right by it, dead ahead, is who they mean; somebody to the side, or well behind it, is not.
  const at = { x: cat.x - 0.4, y: 52.5, z: cat.z + 0.01 }, bram = ecs.add({ id: 9001, type: 'villager', isMob: true, health: 10, role: 'merchant', position: at } as never);
  stand(cat.x + 1.2, cat.z + 0.3, -1, 0);
  expect(catOffer()).toBe(null);
  at.x = cat.x - 1.5;
  expect(catOffer()).toBe('act.stroke');
  at.z = cat.z + 2.6;
  expect(catOffer()).toBe('act.stroke');
  ecs.remove(bram);
  useGameStore.setState({ coach: 'coach.husk' } as never);
  expect(catOffer()).toBe(null);
  useGameStore.setState({ coach: null } as never);
  expect(strokeCat()).toBe(true);
  expect(heard).toHaveBeenCalledTimes(1);
  expect(sound.mock.calls.filter(([name]) => name === 'catPurr')).toHaveLength(1);
  expect(cat.happyUntil).toBeGreaterThan(worldNow());
  expect(catOffer()).toBe(null); // one stroke at a time
  // A friend's stroke, told by the leader: once it has forgotten this one.
  run(3);
  emit(EVENTS.catStroked);
  expect(sound.mock.calls.filter(([name]) => name === 'catPurr')).toHaveLength(2);
});

it('whoever keeps striking at the hens has all of them after them for a while, and is never pecked to death', () => {
  const told = vi.fn(), hen = animals[0];
  useGameStore.setState({ addNotification: told, playerHealth: 20, isDay: true } as never);
  for (let i = 0; i < 6; i++) {
    run(0.6);
    stand(hen.x + 1.2, hen.z, -1, 0);
    run(0.05);
    swingAtHens({ x: hen.x + 1.2, y: hen.y + 1.2, z: hen.z }, { x: -1, y: 0, z: 0 });
    expect(told).toHaveBeenCalledTimes(i < 5 ? 0 : 1);
  }
  run(10);
  expect(useGameStore.getState().playerHealth).toBe(12);
  useGameStore.setState({ playerHealth: 90 } as never);
  run(1);
  expect(useGameStore.getState().playerHealth).toBeLessThan(90);
  // Up on something, out of their reach.
  const up = { ...useGameStore.getState().playerPosition! };
  stand(up.x, up.z, 0, 1, 3);
  useGameStore.setState({ playerHealth: 90 } as never);
  run(1);
  expect(useGameStore.getState().playerHealth).toBe(90);
  run(5);
  stand(up.x, up.z, 0, 1);
  run(6);
  expect(useGameStore.getState().playerHealth, 'they have forgotten').toBe(90);
});
