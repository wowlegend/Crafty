// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import * as THREE from 'three';

const { skipWhileHidden } = await import('./matrixWalk.js');
const { makeWarmUp } = await import('./warmUp.js');
const { buildsWhile } = await import('../utils/turns.ts');
const { useGameStore } = await import('../store/useGameStore.jsx');

const at = (o) => new THREE.Vector3().setFromMatrixPosition(o.matrixWorld).toArray();
/** How many times the frame's walk composed `o`'s matrix. */
const countUpdates = (o) => { const spy = vi.spyOn(o, 'updateMatrix'); return () => spy.mock.calls.length; };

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

  it('holds it while its program is still being built, or the first blow of a fight throws no sparks', () => {
    useGameStore.setState({ isSpawnChunkLoaded: true, worldDrawn: true, qualityTier: 'high' });
    let busy = true;
    buildsWhile(() => busy);
    const warming = makeWarmUp(3);
    for (let i = 0; i < 10; i++) expect(warming(), 'it cooled before its program was there').toBe(true);
    busy = false;
    expect([warming(), warming(), warming(), warming()]).toEqual([true, true, true, false]);
  });
});
