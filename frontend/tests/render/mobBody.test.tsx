// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import React from 'react';
import { modelsFromDisk } from './_modelsFromDisk.js';

// A settler met in the wild carries a wave of its own. Only the hub's neighbours were ever asked for theirs.
vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
vi.mock('@react-three/drei/web/Html.js', () => ({ Html: () => null }));
modelsFromDisk();
const { mountR3F } = await import('../gates/_r3f.jsx');
const { MobModel } = await import('../../src/render/MobModel.tsx');
const { characterModelUrl, loadCharacterModel, _resetCharacterModels } = await import('../../src/render/characterModels.ts');
const { mobEntity } = await import('../../src/game/mobTypes.ts');
const { isHeld } = await import('../../src/game/perfectDodge.ts');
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

// A dark shape stood where a monster's model was still on its way; unseen and awake, it would have struck from nowhere.
it('a monster whose body is not here yet is not drawn and does nothing, then rises out of the ground, with what it wears', async () => {
  _resetCharacterModels();
  const entity = Object.assign(mobEntity('zombie', 9, new THREE.Vector3()), { trait: 'plate' as const });
  const h = await mountR3F(<MobModel entity={entity} />);
  await h.step(1, 0.05);
  const meshes = () => { let n = 0; h.three().scene.traverse((o: THREE.Object3D) => { if ((o as THREE.Mesh).isMesh) n++; }); return n; };
  expect([meshes(), isHeld(entity, 0)]).toEqual([0, true]);
  await loadCharacterModel(characterModelUrl(entity)!);
  await h.step(1, 0);
  const foot = (name = 'root') => { h.three().scene.updateMatrixWorld(true); return h.three().scene.getObjectByName(name)!.getWorldPosition(new THREE.Vector3()).y; };
  const low = foot(), worn = foot('trait');
  for (let i = 0; i < 20; i++) { vi.advanceTimersByTime(50); await h.step(1, 0.05); }
  expect(meshes()).toBeGreaterThan(0);
  expect(isHeld(entity, 0)).toBe(false);
  expect(foot() - low).toBeGreaterThan(1.5);
  expect(foot('trait') - worn, 'its plate').toBeCloseTo(foot() - low, 1);
  await h.unmount();
});

it('a shield that broke is no longer seen before whoever held it', async () => {
  const entity = Object.assign(mobEntity('zombie', 12, new THREE.Vector3()), { trait: 'ward' });
  const h = await mountR3F(<MobModel entity={entity} />);
  const seen = () => { let n = 0; h.three().scene.getObjectByName('trait').traverseVisible((o: THREE.Object3D) => { if ((o as THREE.Mesh).isMesh) n++; }); return n; };
  await h.step(1, 0.05);
  expect(seen()).toBe(1);
  entity.trait = null as never;
  await h.step(1, 0.05);
  expect(seen()).toBe(0);
  await h.unmount();
});
