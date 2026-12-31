// @vitest-environment jsdom
// Whoever is without a line for a minute as a landmark first comes into sight still gets it: a shrine is where the player is led to.
import { afterEach, expect, it, vi } from 'vitest';
import * as THREE from 'three';

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
vi.mock('@react-three/rapier', () => ({ useRapier: () => ({ world: { getCollider: () => null, createCollider: () => ({ handle: 1 }), removeCollider() {} }, rapier: {} }) }));
vi.mock('../../src/world/structureColliders.ts', () => ({ modelCollider: () => ({ handle: 1 }), bodyInStone: () => false }));
const line = vi.hoisted(() => ({ up: false, lost: 0 }));
vi.mock('../../src/render/placeModels.ts', () => ({ loadPlace: async () => {
  if (!line.up) { line.lost++; throw new Error('no line'); }
  const near = new THREE.BoxGeometry(), n = near.getAttribute('position').count;
  for (const name of ['color', 'fx']) near.setAttribute(name, new THREE.BufferAttribute(new Float32Array(n * 4).fill(1), 4));
  return { near, far: new THREE.BoxGeometry(), solid: new THREE.BoxGeometry() };
} }));
const { mountR3F } = await import('../gates/_r3f.jsx');
const { useGameStore } = await import('../../src/store/useGameStore.tsx');
const { seedClimate } = await import('../../src/world/climate.ts');
const { greatOnesFound } = await import('../../src/world/landmarkField.ts');
const { default: LandmarkModels } = await import('../../src/render/LandmarkModels.tsx');
const { default: Chests } = await import('../../src/drops/Chests.tsx');

afterEach(() => { vi.useRealTimers(); });

it('the landmarks and the chests come once the line is back', async () => {
  seedClimate(12345);
  while (!greatOnesFound(0, 0, 50)) { /* a few at a time */ }
  useGameStore.setState({ playerPosition: { x: 0, y: 50, z: 0 }, litShrines: [], treasureChestsList: [{ id: 1, position: [4, 51, 4], kind: 'oak' }] });
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const r = await mountR3F(<><LandmarkModels /><Chests /></>, { webgpu: true });
  const stand = async () => {
    await r.step(2);
    let landmarks = 0;
    r.three().scene.traverse((o) => { if (/^landmark-(?!lights)/.test(o.name)) landmarks++; });
    const chests = r.three().scene.getObjectByName('chests').getObjectsByProperty('type', 'Mesh').length;
    return [landmarks > 5, chests];
  };
  expect(await stand()).toEqual([false, 0]);
  await vi.advanceTimersByTimeAsync(120_000);
  expect(line.lost, 'SETUP: each was asked for some times').toBeGreaterThan(20);
  expect(await stand()).toEqual([false, 0]);
  line.up = true;
  await vi.advanceTimersByTimeAsync(40_000);
  expect(await stand()).toEqual([true, 1]);
  await r.unmount();
}, 30_000);
