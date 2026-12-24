import * as THREE from 'three';
import { expect, it } from 'vitest';
import { sampleScript } from '../render/colourScript.ts';
import { resolveKeyLight } from '../render/keyLight.ts';
import { HUB_FIRE } from './hubLayout.ts';
import { layWay, newPose, poseAt, visitAt } from './isleback.ts';

const FIRST = visitAt(360)!, flat = () => 50;

it('comes over the fire before a new world is three minutes old, and then once a day at an hour nobody can tell', () => {
  const p = poseAt(FIRST.at, layWay(FIRST, flat), newPose());
  expect(Math.hypot(p.at.x - HUB_FIRE.x, p.at.z - HUB_FIRE.z)).toBeLessThan(1);
  const seen = new Set<number>();
  for (let clock = 0; clock < 1200 * 10; clock += 5) { const v = visitAt(clock); if (v) seen.add(v.at); }
  expect([...seen].sort((a, b) => a - b).slice(0, 5)).toEqual([360, 910, 1775, 2525, 4510]);
  expect(visitAt(640)).toBeNull();
});

it('sends its shadow ahead, over the fire well before it is there itself', () => {
  for (const clock of [360, 910, 1775, 2525]) {
    const v = visitAt(clock)!, way = layWay(v, flat), p = newPose();
    let first = Infinity;
    for (let t = v.at - 160; t < v.at; t += 2) {
      const f = (t / 1200) % 1, [x, y, z] = resolveKeyLight([-55, 48, -52], f, sampleScript(f)).keyDir, { at } = poseAt(t, way, p), long = (at.y - 50) / y;
      if (Math.hypot(at.x - x * long - HUB_FIRE.x, at.z - z * long - HUB_FIRE.z) < 60) first = Math.min(first, t);
    }
    expect(v.at - first, `the visit at ${v.at}`).toBeGreaterThan(30);
  }
});

it('keeps well over the highest hill on its way, never jumps, and is not there where its way begins and ends', () => {
  for (const clock of [360, 910, 1775, 2525]) {
    const v = visitAt(clock)!, ground = (x: number, z: number) => (Math.hypot(x + 250, z + 200) < 90 ? 170 : 48), way = layWay(v, ground), p = newPose(), was = new THREE.Vector3();
    for (let t = -165; t <= 165; t += 0.5) {
      poseAt(v.at + t, way, p);
      for (const [dx, dz] of [[0, 0], [50, 0], [-50, 0], [0, 50], [0, -50]] as const) expect(p.at.y - ground(p.at.x + dx, p.at.z + dz)).toBeGreaterThan(45);
      if (t > -165) expect(p.at.distanceTo(was)).toBeLessThan(5);
      if (Math.abs(t) === 165) expect(p.here).toBe(0);
      was.copy(p.at);
    }
  }
});
