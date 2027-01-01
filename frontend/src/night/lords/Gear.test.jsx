// @vitest-environment jsdom
// What a lord wears is as large as the body it is on and as high off the ground, a red moon's lord and one that leaps up out of the earth too.
import { afterEach, expect, it, vi } from 'vitest';
import * as THREE from 'three';

// tests/gates/_r3f.jsx says why the ESM build.
vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
vi.mock('../../render/playerRender.tsx', () => ({ useHeldModel: () => ({ gltf: {} }) }));
vi.mock('../../render/lightPool.jsx', () => ({ PooledLight: () => null }));
const told = {};
vi.mock('./carved.ts', async (real) => ({ ...await real(), carve: () => ({}), uncarve() {}, mirror: () => ({ root: new THREE.Group(), step: (t) => Object.assign(told, t), dispose() {} }) }));
const { mountR3F } = await import('../../../tests/gates/_r3f.jsx');
const { rankStature } = await import('../eliteLook.ts');
const { tossHeight } = await import('../../game/mobSlide.ts');
const { worldNow } = await import('../../game/worldClock.ts');
const { Gear } = await import('./Gear.tsx');

let view;
afterEach(async () => { await view.unmount(); });

it.each([null, 'bloodlord'])('on one of rank %s', async (elite) => {
  const e = { id: 1, type: 'duskhound', elite, missionLord: 'mirrored', missionSize: 2, position: new THREE.Vector3(4, 51.5, 0), rotation: 0, bodyTop: 1 };
  view = await mountR3F(<Gear e={e} />);
  await view.step(60);
  expect(told.size).toBeCloseTo(2 * rankStature(elite).scale, 1);
  const gear = view.three().scene.getObjectByName('lord-gear');
  expect(gear.position.y).toBeCloseTo(51, 2);
  e.toss = { at: worldNow() - 1000, h: 2.4, ms: 2000 };
  await view.step();
  expect(tossHeight(e, worldNow()), 'SETUP: it is in the air').toBeGreaterThan(2);
  expect(gear.position.y).toBeCloseTo(51 + tossHeight(e, worldNow()), 1);
});
