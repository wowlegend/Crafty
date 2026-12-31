// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js' as string));
const { mountR3F } = await import('../../tests/gates/_r3f.jsx');
const { buildNodeMesh } = await import('../../tests/gates/_nodeBuild.js');
const { Atmosphere } = await import('./Atmosphere.tsx');
const { TIERS } = await import('./quality.ts');
const { CASCADE_SPLITS } = await import('./sunCascades.ts');
const { islebackAt } = await import('./islebackShade.ts');

let mounted: { unmount(): Promise<void> } | null = null;
afterEach(async () => { await mounted?.unmount(); mounted = null; });

// It swims over what the shadow maps hold, so a thing has its shadow only if what draws the thing asks where the beast is.
it.each(Object.keys(TIERS) as (keyof typeof TIERS)[])('the Isleback throws its shadow on what the sun shines on, at the quality %s', async (tier) => {
  const e = 72, r = mounted = await mountR3F(<Atmosphere shadowConfig={{ mapSize: [1024, 1024], extent: e, camera: { left: -e, right: e, top: e, bottom: -e, near: 0.1, far: 400 } }} cascadeSplits={CASCADE_SPLITS[tier]} />);
  const { scene, camera } = r.three() as { scene: THREE.Scene; camera: THREE.PerspectiveCamera };
  const meadow = new THREE.Mesh(new THREE.PlaneGeometry(), new MeshStandardNodeMaterial());
  meadow.receiveShadow = true;
  scene.add(meadow);
  const { builder } = await buildNodeMesh(meadow, scene, camera), read = (builder as unknown as { uniforms: { fragment: { node: unknown }[] } }).uniforms.fragment;
  expect(read.length, 'SETUP: it is lit').toBeGreaterThan(10);
  expect(read.some((u) => u.node === islebackAt)).toBe(true);
});
