// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { worldNow } from '../../src/game/worldClock.ts';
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
const { dozes, restsAt } = await import('../../src/game/wildLife.ts');
const { forgetHome, residentBodies, stepHome } = await import('../../src/pets/homeCreatures.ts');
const { HUB_FIRE } = await import('../../src/world/hubLayout.ts');
const { drawnBody } = await import('../../src/fight/seen.ts');

beforeEach(() => { vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] }); vi.advanceTimersByTime(1); }); // a model that came at 0 gives its place in the line back to nobody (render/modelLoader.ts)
afterEach(() => { vi.useRealTimers(); });

/** How high above its shoulder a settler's hands get in two seconds with the player `d` metres off. */
async function reach(d: number) {
  const entity = mobEntity('villager', 4, new THREE.Vector3());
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

it('an Ember Husk stands in flames, frost puts them out even while it holds him fast, and they come back', async () => {
  const entity = mobEntity('emberhusk', 5, new THREE.Vector3());
  await loadCharacterModel(characterModelUrl(entity)!);
  const h = await mountR3F(<MobModel entity={entity} />), { camera, scene } = h.three();
  camera.position.set(4, 2, 0);
  const tall = async (n: number) => {
    for (let i = 0; i < n; i++) { vi.advanceTimersByTime(50); await h.step(1, 0.05); }
    scene.updateMatrixWorld(true);
    const { array } = (scene.getObjectByName('wild-flames') as THREE.Mesh).geometry.getAttribute('aPuff');
    return Math.max(...Array.from({ length: array.length / 4 }, (_, i) => array[i * 4 + 2]));
  };
  expect(await tall(4)).toBeGreaterThan(0.6);
  entity.outUntil = worldNow() + 2500; entity.frozenUntil = worldNow() + 2000;
  expect(await tall(40)).toBeLessThan(0.15);
  expect(await tall(50)).toBeGreaterThan(0.6);
  await h.unmount();
  expect(scene.getObjectByName('wild-flames')).toBeUndefined();
});

// Whoever sleeps by day was seen standing from afar, and lay down as the player came: every monster there at once.
it.each(['zombie', 'spider'])('a %s that sleeps lies there with its eyes shut however far off it is first seen, and is not seen lying down', async (type) => {
  const t = () => performance.now() / 1000, id = Array.from({ length: 200 }, (_, i) => i).find((i) => [0, 2, 4, 6, 8].every((s) => dozes({ id: i, type, natural: true }, t() + s, 0, false)))!;
  const entity = Object.assign(mobEntity(type, id, new THREE.Vector3()), { natural: true });
  const model = await loadCharacterModel(characterModelUrl(entity)!), glows = new THREE.Texture();
  model!.gltf.scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m) m.emissiveMap = glows; }); // its eyes, which a model read here has left behind with its pictures
  useGameStore.setState({ isDay: true, playerPosition: { x: 70, y: 0, z: 0 } });
  const h = await mountR3F(<MobModel entity={entity} />), { camera, scene } = h.three();
  const top = () => { scene.updateMatrixWorld(true); return scene.getObjectByName('head')!.getWorldPosition(new THREE.Vector3()).y; };
  const lit = () => { let most = 0; scene.traverse((o: THREE.Object3D) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m?.emissiveMap === glows) most = Math.max(most, m.emissiveIntensity); }); return most; };
  const seen = new Set<string | null>(), heights: number[] = [];
  for (let x = 70; x > 20; x -= 1) {
    camera.position.set(x, 2, 0);
    useGameStore.setState({ playerPosition: { x, y: 0, z: 0 } });
    vi.advanceTimersByTime(100);
    await h.step(1, 0.1);
    if (x < 66) { seen.add(drawnBody(entity)?.blow() ?? null); heights.push(top()); expect(lit(), `its eyes, ${x} m off`).toBeLessThan(0.3); }
  }
  if (type === 'zombie') expect([...seen]).toEqual(['sleep']);
  expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(0.15);
  entity.isAggro = true;
  for (let i = 0; i < 40; i++) { vi.advanceTimersByTime(100); await h.step(1, 0.1); }
  expect(top()).toBeGreaterThan(Math.max(...heights) + 0.1);
  expect(lit()).toBeGreaterThan(0.6);
  await h.unmount();
});

it('one left at home stands guard by the fire all through a night of monsters, and lies down once it is over', async () => {
  const at = { x: HUB_FIRE.x + 13, y: 52, z: HUB_FIRE.z + 3 };
  useGameStore.setState({ isDay: false, siege: { wave: 1 }, atTitle: false, isAlive: true, home: [{ type: 'cow' }], gameCamera: null, playerPosition: at, getMobFloor: () => 50, getMobGroundLevel: () => 50 } as never);
  await loadCharacterModel(characterModelUrl(mobEntity('cow', 1, new THREE.Vector3()))!);
  while (![0, 14, 28, 50, 60].every((s) => restsAt('home_cow#0', performance.now() / 1000 + s, true))) vi.advanceTimersByTime(1000);
  stepHome(0.1);
  const [cow] = residentBodies(), h = await mountR3F(<MobModel entity={cow} />), does = new Set<string | null>();
  h.three().camera.position.set(at.x, at.y, at.z);
  const go = async (s: number, each = () => {}) => { for (let t = 0; t < s; t += 0.1) { vi.advanceTimersByTime(100); stepHome(0.1); await h.step(1, 0.1); each(); } };
  await go(14);
  expect(Math.hypot(cow.position.x - HUB_FIRE.x, cow.position.z - HUB_FIRE.z)).toBeLessThan(5);
  await go(14, () => does.add(drawnBody(cow as never)?.blow() ?? null));
  expect([...does]).toEqual([null]);
  useGameStore.setState({ siege: null });
  await go(30);
  expect(drawnBody(cow as never)?.blow()).toBe('sleep');
  await h.unmount();
  forgetHome();
});
