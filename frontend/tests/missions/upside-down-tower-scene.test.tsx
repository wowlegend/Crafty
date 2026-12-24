// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import React, { act } from 'react';
import * as THREE from 'three';

/**
 * WHAT IS DRAWN OF THE TOWER, on the way a player comes: its models are built from 300 m off, before the scene that stands
 * them is there. A test or a picture that starts at the tower mounts both at once and cannot see the rooms go missing.
 */
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
/** The boxes of it that are solid, and whether a load that waits for them (missions/solid.ts) was let go as the last was made. */
const solid = vi.hoisted(() => ({ boxes: 0, stands: null as (() => boolean | null) | null, early: false }));
vi.mock('@react-three/rapier', () => ({ RigidBody: ({ children }: { children: React.ReactNode }) => children, CuboidCollider: () => { React.useEffect(() => { solid.boxes++; solid.early ||= !!solid.stands?.(); }, []); return null; }, CylinderCollider: () => null, ConeCollider: () => null, TrimeshCollider: () => null, useRapier: () => ({ world: {}, rapier: {} }) }));
const { createRoot, extend, advance } = await import('@react-three/fiber');
extend(THREE as never);
const { TowerScene, TowerFar } = await import('../../src/missions/tower/scene.tsx');
const { makeTower } = await import('../../src/missions/tower/run.ts');
const { groupOf, models } = await import('../../src/missions/tower/models.ts');
const { surface } = await import('../../src/missions/tower/surfaces.ts');
const { useGameStore } = await import('../../src/store/useGameStore');
const { MissionScene } = await import('../../src/missions/scene.tsx');
const { setMissionRuns } = await import('../../src/missions/live.ts');
const { sceneAbout } = await import('../../src/missions/solid.ts');
const { missionSites } = await import('../../src/missions/sites.ts');
const { climateNoise } = await import('../../src/world/climate.ts');
const { landBeforeMissions } = await import('../../src/world/heightAt.ts');

const SITE = { x: 500, z: 0, y: 70, floor: 68, turn: 0 };
const run = makeTower({ getState: useGameStore.getState, setState: useGameStore.setState, now: () => performance.now(), mobs: () => [], remove: () => {}, sites: () => ({ tower: SITE }) } as never);
/** The tower drawn for a player who is set down where the test says. */
async function stage() {
  HTMLCanvasElement.prototype.getContext = () => null;
  const canvas = document.createElement('canvas');
  document.body.append(canvas);
  const gl = { domElement: canvas, render() {}, setPixelRatio() {}, setSize() {}, dispose() {}, forceContextLoss() {}, shadowMap: {}, xr: { addEventListener() {}, removeEventListener() {} } };
  const root = createRoot(canvas);
  await root.configure({ gl: () => gl, size: { width: 100, height: 100, top: 0, left: 0 }, frameloop: 'never' } as never);
  let store: ReturnType<typeof root.render> | null = null, t = 0;
  return {
    root,
    at: (x: number, y = 70, z = 13) => useGameStore.setState({ playerPosition: { x, y, z } } as never),
    show: (near: boolean) => act(async () => { store = root.render(<><TowerFar run={run} />{near && <TowerScene run={run} />}</>); }),
    frames: async (n: number) => { for (let i = 0; i < n; i++) await act(async () => { advance((t += 1 / 60)); }); },
    scene: () => store!.getState().scene as unknown as THREE.Object3D,
    end: () => act(async () => { root.unmount(); canvas.remove(); }),
  };
}

it('walked up to from far off, and come back to, all of it stands in the scene', async () => {
  const { at, show, frames, scene, end } = await stage();
  const missing = () => {
    const parts = Object.entries(models()).flatMap(([name, part]) => (Array.isArray(part) ? part : [part]).map((p) => [name, groupOf(p)] as const));
    return parts.filter(([, g]) => { let o: THREE.Object3D | null = g; while (o && o !== scene()) o = o.parent; return !o; }).map(([name]) => name);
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
  await end();
}, 30000);

it('whoever walks up to it from lower ground sees it all the way, and nobody sees it from the rooms under it', async () => {
  const { at, show, frames, end } = await stage();
  await show(false);
  const seen = async (x: number, y: number, z = 0) => {
    at(x, y, z);
    await frames(12);
    for (let o: THREE.Object3D | null = models().outside!; o; o = o.parent) if (!o.visible) return false;
    return true;
  };
  for (const far of [45, 39, 36, 30, 24]) expect(await seen(SITE.x + far, SITE.floor - 9), `${far} m off, 9 m under its floor`).toBe(true);
  expect(await seen(SITE.x, SITE.floor - 52 + 1.6), 'in the hall under it').toBe(false);
  await end();
}, 30000);

it('whoever wins the hook sees it rise out of its chest, and whoever comes back finds the chest open and empty', async () => {
  const { at, show, frames, end } = await stage();
  /** How high the gold over the chest's middle reaches: the hook alone is ever there, the lid lies behind it. */
  const top = () => {
    let high = 0;
    models().chest!.group.traverse((o) => {
      const p = o instanceof THREE.Mesh && (o.material as THREE.Material).userData.surface === 'gold' ? o.geometry.attributes.position : null;
      for (let i = 0; p && i < p.count; i++) if (Math.hypot(p.getX(i), p.getZ(i)) < 0.3) high = Math.max(high, p.getY(i));
    });
    return high;
  };
  const wins = (tower: object) => useGameStore.setState({ missions: { tower } } as never);
  at(SITE.x, SITE.floor - 52 + 1.6, -9);
  wins({ keeper: true });
  await show(true);
  await frames(30);
  expect(top(), 'in its chest').toBeLessThan(1);
  wins({ keeper: true, done: true });
  await frames(120);
  expect(top(), 'over it').toBeGreaterThan(1.4);
  await show(false);
  await show(true);
  await frames(3);
  expect(top(), 'gone').toBeLessThan(0.7);
  wins({});
  await end();
}, 30000);

it('a load is told that its boxes stand once every one is made, the works\' shut bars too, and when they are gone', async () => {
  const { at, frames, end, root } = await stage(), noise = climateNoise(), here = missionSites(noise, landBeforeMissions(noise)).tower!;
  solid.stands = () => sceneAbout(here);
  setMissionRuns({ tower: run } as never);
  useGameStore.setState({ missions: { tower: { library: true } }, missionHere: null } as never);
  at(SITE.x);
  await act(async () => { root.render(<MissionScene />); });
  expect(solid.stands()).toBe(false);
  solid.boxes = 0;
  await act(async () => { useGameStore.setState({ missionHere: 'tower' } as never); });
  const made = solid.boxes;
  expect([solid.stands(), solid.early]).toEqual([true, false]);
  await frames(2);
  expect(solid.boxes, 'none comes after').toBe(made);
  await act(async () => { useGameStore.setState({ missionHere: null } as never); });
  expect(solid.stands()).toBe(false);
  solid.stands = null;
  await end();
}, 30000);

it('no surface asks for a picture that has not come: WebGPU stops every frame on one', () => {
  for (const name of ['wall', 'gold', 'grass'] as const) {
    const { map, normalMap } = surface(name);
    for (const t of [map!, normalMap!]) expect(t.image ? 1 : t.version, name).toBe(t.image ? 1 : 0);
  }
});
