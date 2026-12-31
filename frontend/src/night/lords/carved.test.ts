import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { Mob } from '../../ecs/entity.ts';
vi.mock('../../render/heldLook.ts', () => ({ HELD_GLOW: { emissive: 1, glow: 1 }, heldSky: () => null, heldParts: () => null }));
const { stoneFace } = await import('./carved.ts');

describe('the stone king', () => {
  const at: Record<string, [number, number, number]> = { 'mask-0': [0, 0.3, 0], 'mask-1': [0, -0.2, 0], eyes: [0, 0, 0] };
  const parts = Object.keys(at).map((node) => ({ key: node, node, order: 0, geometry: new THREE.BufferGeometry(), ...(node === 'eyes' ? { kind: 'glow' as const, material: new THREE.MeshBasicMaterial() } : { kind: 'paint' as const, material: new THREE.MeshStandardMaterial() }) }));
  const e = { missionOpen: false } as unknown as Mob, face = stoneFace({ parts, at, light: null, drift: [], alive: false });
  let now = 1000;
  const run = (ms: number) => { for (let t = 0; t < ms; t += 16) { now += 16; face.step({ e, size: 1, tall: 4, wide: 2, front: 1, now, dt: 0.016, camera: new THREE.Camera() }); } };
  const brow = () => face.root.children[1].position.y;

  it('hangs before its lord, lies on the ground once it is broken, and is whole again', () => {
    run(100);
    expect(brow()).toBeGreaterThan(2);
    e.missionOpen = true; run(800);
    expect(brow()).toBeLessThan(0.5);
    expect(face.root.children[0].visible, 'its eyes burn on over the rubble').toBe(false);
    e.missionOpen = false; run(1200);
    expect(brow()).toBeGreaterThan(2);
  });
});
