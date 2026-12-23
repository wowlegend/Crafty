// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import React from 'react';
import * as THREE from 'three';

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
const { mountR3F } = await import('../../tests/gates/_r3f.jsx');
const { Static } = await import('./Static.jsx');
const { skipWhileHidden } = await import('./matrixWalk.js');
const { makeWarmUp } = await import('./warmUp.js');
const { useGameStore } = await import('../store/useGameStore.jsx');

const at = (o) => new THREE.Vector3().setFromMatrixPosition(o.matrixWorld).toArray();
/** How many times the frame's walk composed `o`'s matrix. */
const countUpdates = (o) => { const spy = vi.spyOn(o, 'updateMatrix'); return () => spy.mock.calls.length; };

describe('<Static>', () => {
  it('places its children once, leaves them out of later walks, and places them again when its owner renders', async () => {
    const tree = (x) => (
      <group position={[0, 5, 0]}><Static position={[1, 0, 0]}><group><mesh name="stone" position={[x, 0, 0]} /></group></Static></group>
    );
    const h = await mountR3F(tree(2));
    const { scene } = h.three();
    const stone = scene.getObjectByName('stone');
    scene.updateMatrixWorld();
    expect(at(stone)).toEqual([3, 5, 0]);
    const updates = countUpdates(stone);
    scene.updateMatrixWorld();
    scene.updateMatrixWorld();
    expect(updates(), 'a still child was walked again').toBe(0);
    const { act } = await import('@react-three/fiber');
    await act(async () => { h.render(tree(7)); });
    scene.updateMatrixWorld();
    expect(at(stone)).toEqual([8, 5, 0]);
    await h.unmount();
  });
});

describe('skipWhileHidden', () => {
  it('leaves a hidden group out of the walk, and shows it where it and its parent now stand', () => {
    const parent = new THREE.Group(), pool = new THREE.Group(), child = new THREE.Mesh();
    parent.add(pool);
    pool.add(child);
    skipWhileHidden(pool);
    pool.visible = false;
    const updates = countUpdates(child);
    parent.position.x = 4;
    parent.updateMatrixWorld();
    expect(updates()).toBe(0);
    child.position.y = 2;
    pool.visible = true;
    parent.updateMatrixWorld();
    expect(at(child)).toEqual([4, 2, 0]);
  });
});

describe('makeWarmUp', () => {
  const before = { isSpawnChunkLoaded: useGameStore.getState().isSpawnChunkLoaded, worldDrawn: useGameStore.getState().worldDrawn, qualityTier: useGameStore.getState().qualityTier };
  afterEach(() => useGameStore.setState(before));

  it('holds a pool in the frame until the world has been drawn for its frames, and again after a tier step', () => {
    useGameStore.setState({ isSpawnChunkLoaded: false, qualityTier: 'high' });
    const warming = makeWarmUp(3);
    for (let i = 0; i < 10; i++) expect(warming(), 'it cooled before the world was up').toBe(true);
    useGameStore.setState({ isSpawnChunkLoaded: true, worldDrawn: true });
    expect([warming(), warming(), warming(), warming(), warming()]).toEqual([true, true, true, false, false]);
    useGameStore.setState({ qualityTier: 'low' });
    expect([warming(), warming(), warming(), warming()]).toEqual([true, true, true, false]);
  });
});
