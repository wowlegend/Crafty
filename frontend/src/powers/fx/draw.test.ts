import * as THREE from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { clearStage, flights } from '../stage.ts';
import { makeFx } from './draw.ts';
import type { Looks } from './looks.ts';

afterEach(() => { clearStage(); vi.useRealTimers(); });

/** The renderers' materials, as far as the drawing writes to them. */
const plain = () => Object.assign(new THREE.MeshBasicMaterial(), { uTime: { value: 0 } });
const looks = { motes: plain, flames: plain, rings: plain, beams: plain, star: plain } as unknown as Looks;

it('a ball of fire in the air while the clock stands grows no brighter, however long the menu is up', () => {
  vi.useFakeTimers();
  const fx = makeFx(looks), eye = new THREE.PerspectiveCamera(), motes = (fx.group.children[0] as THREE.Mesh).geometry as THREE.InstancedBufferGeometry;
  const drawn = (dt: number, frames: number) => { for (let i = 0; i < frames; i++) { fx.step(eye, dt, []); fx.send(); } return motes.instanceCount; };
  flights.push({ kind: 'ball', el: 'fire', x: 0, y: 2, z: -5, vx: 0, vy: 0, vz: -30, born: 0, life: 1e9, r: 0.5, hit: new Set(), worth: 1, by: 'player', size: 1 });
  const flying = drawn(0.016, 5);
  expect(flying).toBeGreaterThan(5);
  expect(drawn(0, 300)).toBe(flying);
  expect(drawn(0.016, 5)).toBeGreaterThan(flying);
  fx.dispose();
});
