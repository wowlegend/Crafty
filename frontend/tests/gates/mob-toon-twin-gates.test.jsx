// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import React from 'react';

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
const { mountR3F } = await import('./_r3f.jsx');
const { MobToonMaterial, setMobToonMaterialClass, mobToonMaterialClass } = await import('../../src/render/MobToonMaterial.jsx');
const { MobToonNodeMaterial } = await import('../../src/render/mobToonNodeMaterial.js');

/**
 * THE MOB TOON MATERIAL IS CHOSEN BY THE CANVAS IT DRAWS IN (docs/superpowers/plans/2026-12-01-webgpu-renderer-plan.md,
 * step 2). render/webgpuRenderer.js installs the node twin for the game's WebGPU canvas, but the title screen's diorama
 * (the mascot, the creature parade) is a WebGL canvas that stays up through the world build. A WebGLRenderer cannot
 * compile a node material: under ?renderer=webgpu it threw on every frame it drew the hero. Mounted through R3F's own
 * reconciler (tests/gates/_r3f.jsx), with no GPU: the gate reads which material each canvas built.
 */
describe('<MobToonMaterial>', () => {
  it('is the node twin only in a WebGPU canvas, once that renderer installs it', async () => {
    const classic = mobToonMaterialClass();
    const mount = async (webgpu) => {
      const h = await mountR3F(<mesh><boxGeometry /><MobToonMaterial color="#88AA66" /></mesh>, { webgpu });
      const { material } = h.three().scene.children[0];
      const out = { node: material instanceof MobToonNodeMaterial, rim: !!material.userData.rim };
      await h.unmount();
      return out;
    };
    expect([await mount(false), await mount(true)]).toEqual([{ node: false, rim: true }, { node: false, rim: true }]);
    setMobToonMaterialClass(MobToonNodeMaterial);
    try {
      expect((await mount(true)).node).toBe(true);
      expect(await mount(false), 'a WebGL canvas would get a node material it cannot compile').toEqual({ node: false, rim: true });
    } finally {
      setMobToonMaterialClass(classic);
    }
  });
});
