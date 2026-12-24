import RAPIER from '@dimforge/rapier3d-compat';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { postCollider } from '../world/structureColliders.ts';
import { SUNK_M, buildPalm, trunkOf } from './palm.ts';

it('a palm is solid where its trunk is drawn, however it is turned and grown', async () => {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 }), drawn = buildPalm().getAttribute('position'), v = new Vector3(), up = new Vector3(0, 1, 0);
  for (const [i, yaw] of [0, 1.9, -2.6].entries()) {
    const p = { x: i * 40, y: 30, z: 7, yaw, scale: 0.8 + 0.2 * i };
    const trunk = trunkOf(p).map(({ a, b, r }) => postCollider(world, RAPIER, a, b, r));
    const stands = new Matrix4().compose(new Vector3(p.x, p.y - SUNK_M, p.z), new Quaternion().setFromAxisAngle(up, yaw), new Vector3().setScalar(p.scale));
    world.step();
    for (let k = 0; k < 248; k += 3) { // the trunk's own rings come first
      v.fromBufferAttribute(drawn, k).applyMatrix4(stands);
      const off = Math.min(...trunk.map((c) => { const at = c.projectPoint(v, true)!.point; return Math.hypot(at.x - v.x, at.y - v.y, at.z - v.z); }));
      expect(off, `corner ${k} at ${yaw}`).toBeLessThan(0.25);
    }
    const middle = new Vector3(0, 1.4, 0).add(p as unknown as Vector3), way = trunk[0].translation();
    const to = new Vector3(way.x - middle.x - 5, 0, way.z - middle.z).normalize();
    expect(world.castRay(new RAPIER.Ray({ x: middle.x + 5, y: middle.y, z: middle.z }, to), 8, true)?.timeOfImpact ?? 99).toBeLessThan(5);
  }
});
