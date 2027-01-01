// @vitest-environment jsdom
// The fire on a body is drawn apart from it, all of them in one draw: it is there only while the body is to be seen, and as thin as it.
import { afterEach, expect, it, vi } from 'vitest';
import * as THREE from 'three';

// tests/gates/_r3f.jsx says why the ESM build.
vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
const { mountR3F } = await import('../../tests/gates/_r3f.jsx');
const { Burning } = await import('./Burning.tsx');
const { settle } = await import('./oneWalk.ts');

let view;
afterEach(async () => { await view.unmount(); });

it('goes with the body where that is hidden from a picture, and thins with it before the lens', async () => {
  const head = Object.assign(new THREE.Bone(), { name: 'head' }), mesh = new THREE.SkinnedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial()), me = { thin: 0 };
  mesh.add(head); mesh.bind(new THREE.Skeleton([head]));
  const fire = { light: 3, from: [0, 1, 0], flames: [{ on: 'head', at: [0, 1, 0], wide: 0.5, high: 1, bright: 0.8 }] };
  view = await mountR3F(<group name="whoever"><group><primitive object={mesh} /><Burning mesh={mesh} fire={fire} lit={{ current: 1 }} me={me} /></group></group>);
  const { scene } = view.three(), body = scene.getObjectByName('whoever');
  const flame = async () => { await view.step(1); settle(scene); await view.step(1); const [, , high, bright] = scene.getObjectByName('wild-flames').geometry.getAttribute('aPuff').array; return [high, bright].map((v) => Math.round(v * 100) / 100); };
  expect(await flame()).toEqual([1, 0.8]);
  body.visible = false;
  expect((await flame())[0]).toBe(0);
  body.visible = true; me.thin = 0.75;
  expect(await flame()).toEqual([1, 0.2]);
});
