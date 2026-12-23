// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import React from 'react';
import { modelsFromDisk } from './_modelsFromDisk.js';

// A settler met in the wild carries a wave of its own. Only the hub's neighbours were ever asked for theirs.
vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
vi.mock('@react-three/drei', async () => ({ Outlines: () => null, Html: () => null }));
modelsFromDisk();
const { mountR3F } = await import('../gates/_r3f.jsx');
const { MobModel } = await import('../../src/render/MobModel.tsx');
const { characterModelUrl, loadCharacterModel } = await import('../../src/render/characterModels.ts');
const { mobEntity } = await import('../../src/game/mobTypes.ts');
const { useGameStore } = await import('../../src/store/useGameStore.jsx');

beforeEach(() => { vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] }); });
afterEach(() => { vi.useRealTimers(); });

/** How high above its shoulder a settler's hands get in two seconds with the player `d` metres off. */
async function reach(d: number) {
  const entity = mobEntity('villager', 6, new THREE.Vector3());
  await loadCharacterModel(characterModelUrl(entity)!);
  useGameStore.setState({ playerPosition: { x: d, y: 0, z: 0 } });
  const h = await mountR3F(<MobModel entity={entity} />);
  const at = (name: string) => h.three().scene.getObjectByName(name).getWorldPosition(new THREE.Vector3()).y;
  let top = -Infinity;
  for (let i = 0; i < 40; i++) {
    vi.advanceTimersByTime(50);
    await h.step(1, 0.05);
    h.three().scene.updateMatrixWorld(true);
    top = Math.max(top, at('hand_R') - at('arm_R'), at('hand_L') - at('arm_L'));
  }
  await h.unmount();
  return top;
}

it('a settler waves when the player comes up to it, and to nobody far off', async () => {
  expect(await reach(30)).toBeLessThan(0);
  expect(await reach(2)).toBeGreaterThan(0.1);
});
