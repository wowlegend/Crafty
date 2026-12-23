// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import React, { act } from 'react';
import * as THREE from 'three';

/**
 * WHAT IS DRAWN OF THE TOWER, on the way a player comes: its models are built from 300 m off, before the scene that stands
 * them is there. A test or a picture that starts at the tower mounts both at once and cannot see the rooms go missing.
 */
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock('@react-three/rapier', () => ({ RigidBody: () => null, CuboidCollider: () => null, useRapier: () => ({ world: {}, rapier: {} }) }));
const { createRoot, extend, advance } = await import('@react-three/fiber');
extend(THREE as never);
const { TowerScene, TowerFar } = await import('../../src/missions/tower/scene.tsx');
const { makeTower } = await import('../../src/missions/tower/run.ts');
const { groupOf, models } = await import('../../src/missions/tower/models.ts');
const { surface } = await import('../../src/missions/tower/surfaces.ts');
const { useGameStore } = await import('../../src/store/useGameStore');

it('walked up to from far off, and come back to, all of it stands in the scene', async () => {
  HTMLCanvasElement.prototype.getContext = () => null;
  const site = { x: 500, z: 0, y: 70, floor: 68, turn: 0 };
  const run = makeTower({ getState: useGameStore.getState, setState: useGameStore.setState, now: () => performance.now(), mobs: () => [], remove: () => {}, sites: () => ({ tower: site }) } as never);
  const canvas = document.createElement('canvas');
  document.body.append(canvas);
  const gl = { domElement: canvas, render() {}, setPixelRatio() {}, setSize() {}, dispose() {}, forceContextLoss() {}, shadowMap: {}, xr: { addEventListener() {}, removeEventListener() {} } };
  const root = createRoot(canvas);
  await root.configure({ gl: () => gl, size: { width: 100, height: 100, top: 0, left: 0 }, frameloop: 'never' } as never);
  let store: ReturnType<typeof root.render> | null = null, t = 0;
  const at = (x: number) => useGameStore.setState({ playerPosition: { x, y: 70, z: 13 } } as never);
  const show = (near: boolean) => act(async () => { store = root.render(<><TowerFar run={run} />{near && <TowerScene run={run} />}</>); });
  const frames = async (n: number) => { for (let i = 0; i < n; i++) await act(async () => { advance((t += 1 / 60)); }); };
  const missing = () => {
    const m = models(), scene = store!.getState().scene;
    const parts = Object.entries(m).flatMap(([name, part]) => (Array.isArray(part) ? part : [part]).map((p) => [name, groupOf(p)] as const));
    return parts.filter(([, g]) => { let o: THREE.Object3D | null = g; while (o && o !== (scene as unknown)) o = o.parent; return !o; }).map(([name]) => name);
  };

  at(300);
  await show(false);
  await frames(200);
  expect(Object.keys(models()).length).toBeGreaterThan(14);
  at(498);
  await show(true);
  await frames(3);
  expect(missing(), 'walked up').toEqual([]);
  await show(false);
  await frames(3);
  await show(true);
  await frames(3);
  expect(missing(), 'gone and come back').toEqual([]);
  await act(async () => { root.unmount(); });
}, 30000);

it('no surface asks for a picture that has not come: WebGPU stops every frame on one', () => {
  for (const name of ['wall', 'gold', 'grass'] as const) {
    const { map, normalMap } = surface(name);
    for (const t of [map!, normalMap!]) expect(t.image ? 1 : t.version, name).toBe(t.image ? 1 : 0);
  }
});
