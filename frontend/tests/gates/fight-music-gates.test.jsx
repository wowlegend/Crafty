// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import React from 'react';
import * as THREE from 'three';

// The real SpawnerSystem counts who hunts the player for the music (audio/musicScene.js), and the count is the world's.
vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
const { mountR3F } = await import('./_r3f.jsx');
const { SpawnerSystem } = await import('../../src/systems/SpawnerSystem.jsx');
const { useGameStore } = await import('../../src/store/useGameStore.jsx');
const { buildSaveData } = await import('../../src/game/saveSchema.js');
const { mobEntity } = await import('../../src/game/mobTypes.js');
const { ecs } = await import('../../src/ecs/world.js');

afterEach(() => { vi.restoreAllMocks(); ecs.clear(); });

it('a fight has its music, and it does not follow the player into the world they load next', async () => {
  let now = 1_000_000;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  const s = () => useGameStore.getState();
  const calm = buildSaveData(s());
  const r = await mountR3F(<SpawnerSystem />);
  const second = async () => { now += 1001; await r.step(1); };
  ecs.add({ ...mobEntity('zombie', 1, new THREE.Vector3(3, 0, 3)), isAggro: true });
  await second();
  expect(s().fightSize, 'SETUP: a husk at the player\'s heels is no fight').toBe(1);
  ecs.clear();
  s().loadWorldData(calm);
  await second();
  expect(s().fightSize, 'the last world\'s fight plays on in this one').toBe(0);
  await r.unmount();
});

it('what is left a hundred metres behind is gone, but for the lord of the night, who goes to the fire', async () => {
  let now = 1_000_000;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  const r = await mountR3F(<SpawnerSystem />);
  const [husk, lord] = [{}, { missionLord: 'stone' }].map((tag, i) => ecs.add({ ...mobEntity('zombie', i + 1, new THREE.Vector3(150, 0, 0)), ...tag }));
  now += 1001; await r.step(1);
  expect([ecs.has(husk), ecs.has(lord)]).toEqual([false, true]);
  await r.unmount();
});
