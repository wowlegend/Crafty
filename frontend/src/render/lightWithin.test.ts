import { expect, it } from 'vitest';
import * as THREE from 'three';
import { mobEntity } from '../game/mobTypes.ts';
import { burstsApart } from './burnAway.ts';
import { lightWithin, type Within } from './lightWithin.ts';

const shown = (type: string, left: number, more = {}, now = 1e6) => {
  const out: Within = { hurt: 0, light: new THREE.Color() }, mob = Object.assign(mobEntity(type, 1, new THREE.Vector3()), more);
  mob.health = mob.maxHealth * left;
  lightWithin(mob, now, 1, out);
  return out;
};

it('a thief of light cracks open as it is hurt, and nobody else does', () => {
  expect(shown('zombie', 1).hurt).toBe(0);
  expect(shown('zombie', 0.5).hurt).toBeGreaterThan(0);
  expect(shown('zombie', 0.1).hurt).toBeGreaterThan(shown('zombie', 0.5).hurt);
  expect(shown('zombie', 0.1, { isAlly: true }).hurt).toBe(0);
  expect(shown('cow', 0.1).hurt).toBe(0);
});
it('a blow makes it blaze, and what lies dead goes dark', () => {
  expect(shown('zombie', 0.5, { lastHit: 1e6 }).light.g).toBeGreaterThan(2 * shown('zombie', 0.5, { lastHit: 1 }).light.g);
  expect(shown('zombie', 0, { lastHit: 1e6 - 3000 }).light.g).toBeLessThan(0.05);
});
it('one that bursts is in pieces from the first frame to the last, in its own light', () => {
  const body = new THREE.Group(), skin = new THREE.Mesh(), within = { hurt: 1, light: new THREE.Color(0.01, 0.1, 0.05) };
  body.add(skin);
  for (const t of [0, 0.5, 1]) {
    burstsApart(body, t, within);
    expect(skin.userData.burnt).toBeGreaterThan(1);
    expect(skin.userData.burnt).toBeLessThan(2);
    expect(skin.userData.ash.g).toBeCloseTo(1.7);
  }
});
