// The hand held out to the village's cat, in the running store: offered in reach and in view, and every friend's page hears of it.
import { expect, it, vi } from 'vitest';
import { advance, worldNow } from '../game/clock.ts';
import { on, EVENTS } from '../game/eventBus.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { EYE_HEIGHT_M } from '../combat/swingOrigin.ts';
import { animals, animalsHere, catOffer, installAnimals, stepVillageAnimals, strokeCat } from './villageAnimals.ts';

const cat = animals.at(-1)!;
/** The player on foot at (x, z), who looks along (dx, dz). */
function stand(x: number, z: number, dx: number, dz: number) {
  const d = Math.hypot(dx, dz) || 1, elements = [1, 0, 0, 0, 0, 1, 0, 0, -dx / d, 0, -dz / d, 0, x, 53, z, 1];
  const at = { x, y: 52 + 0.9 + EYE_HEIGHT_M, z };
  useGameStore.setState({ isAlive: true, isDay: true, playerPosition: at, gameCamera: { position: at, matrixWorld: { elements } } } as never);
}
let wall = 0;
const run = (s: number) => { for (let t = 0; t < s; t += 0.05) { advance(wall += 50, 50, false, 1); stepVillageAnimals(0.05); } };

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
  expect(strokeCat()).toBe(true);
  expect(heard).toHaveBeenCalledTimes(1);
  expect(sound.mock.calls.map(([name]) => name)).toContain('catPurr');
  expect(cat.happyUntil).toBeGreaterThan(worldNow());
  expect(catOffer()).toBe(null); // one stroke at a time
});
