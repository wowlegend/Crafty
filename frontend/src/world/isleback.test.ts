import * as THREE from 'three';
import { expect, it } from 'vitest';
import { heightsOf, poseAt, type Pose } from './isleback.ts';

const pose = (): Pose => ({ at: new THREE.Vector3(), heads: new THREE.Vector2(), climb: 0, bank: 0 });

it('crosses over the fire in the first minutes of a new world, and comes round again', () => {
  const heights = heightsOf(() => 50), p = pose();
  for (const clock of [190, 690, 1190]) { poseAt(clock, heights, p); expect(Math.hypot(p.at.x, p.at.z)).toBeLessThan(1); }
});

it('keeps well over the highest hill on its way, and never jumps', () => {
  const ground = (x: number, z: number) => (Math.hypot(x + 200, z - 400) < 70 ? 170 : 48), heights = heightsOf(ground), p = pose(), was = new THREE.Vector3();
  for (let clock = 0; clock <= 2000; clock += 1) {
    poseAt(clock, heights, p);
    for (const [dx, dz] of [[0, 0], [50, 0], [-50, 0], [0, 50], [0, -50]] as const) expect(p.at.y - ground(p.at.x + dx, p.at.z + dz)).toBeGreaterThan(45);
    if (clock) expect(p.at.distanceTo(was)).toBeLessThan(8);
    expect(Math.abs(p.climb)).toBeLessThan(0.6);
    was.copy(p.at);
  }
});
