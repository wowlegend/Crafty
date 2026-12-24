// @vitest-environment jsdom
// What the arms draw (ArmsVfx.tsx), on its real meshes. The card draws nothing at all of a picture in which one mesh is asked for more than it holds.
import React from 'react';
import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import * as THREE from 'three';

const frames = vi.hoisted(() => new Set());
vi.mock('@react-three/fiber', async (real) => {
  const R = await import('react');
  return { ...await real(), useFrame: (cb) => { const now = R.useRef(cb); now.current = cb; R.useEffect(() => { const run = (...a) => now.current(...a); frames.add(run); return () => { frames.delete(run); }; }, []); } };
});
vi.mock('@react-three/rapier', () => ({ useRapier: () => ({ world: {}, rapier: {} }) }));

import { tickWorldClock } from '../game/worldClock.ts';
import { boonNumber, BOONS } from '../missions/rift/boons.ts';
import { powersOf } from '../missions/rift/powers.ts';
import { setFriends } from '../net/players.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { ArmsVfx } from './ArmsVfx.tsx';
import { circling } from './armsWorld.ts';

afterEach(() => { cleanup(); setFriends([]); circling.theirs.clear(); vi.restoreAllMocks(); });

it('has room for the most Ghost Blades there can be, the player\'s and three friends\'', () => {
  const made = [], { add } = THREE.Object3D.prototype;
  vi.spyOn(THREE.Object3D.prototype, 'add').mockImplementation(function (...o) { made.push(...o.filter((m) => m?.isInstancedMesh)); return add.apply(this, o); });
  vi.spyOn(console, 'error').mockImplementation(() => {}); // <primitive> outside a canvas
  useGameStore.setState({ isAlive: true, playerRigidBodyRef: { current: { translation: () => ({ x: 0, y: 1, z: 0 }) } }, equipment: { ...useGameStore.getState().equipment, relic: 'Ghost Blades' }, relicTiers: { 'Ghost Blades': 3 }, riftPowers: powersOf({ blades: BOONS.blades.max }) });
  const most = 4 + boonNumber('blades', BOONS.blades.max);
  render(<ArmsVfx />);
  const camera = new THREE.PerspectiveCamera();
  let t = 1000;
  const drawn = () => { tickWorldClock(t += 16); for (const f of frames) f({ camera, clock: { elapsedTime: t / 1000 } }, 0.016); expect(made.filter((m) => m.count > m.instanceMatrix.count)).toEqual([]); return made.reduce((n, m) => n + (m.visible ? m.count : 0), 0); };
  expect(drawn()).toBe(most);
  setFriends([1, 2, 3].map((id) => ({ id, self: false, alive: id < 3, x: id * 9, y: 2, z: 0 })));
  for (const id of [1, 2, 3]) circling.theirs.set(id, { n: most, wide: false });
  expect(drawn(), 'one of the friends has fallen').toBe(most * 3);
  setFriends(Array.from({ length: 9 }, (_, i) => ({ id: i + 1, self: false, alive: true, x: i, y: 2, z: 0 }))); // a world of more than four
  for (let id = 1; id <= 9; id++) circling.theirs.set(id, { n: most, wide: false });
  expect(drawn()).toBeGreaterThanOrEqual(most * 4);
});
