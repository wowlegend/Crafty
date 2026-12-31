import { expect, it } from 'vitest';
import * as THREE from 'three';
import { HOLE_R, ICE_FACE, ICE_THICK } from '../../world/frozenBays.ts';
import { alongTrail, DIVES_S, GOES_S, makeSwims, over, STANDS_S, swim, type Does } from './listenerWay.ts';

const bay = { key: 'x', x: 100, z: -40, r: 40, dx: 1, dz: 0 }, by = { x: 118, z: -36 }, STEP = 1.09;
it('it goes through the ice at the hole alone, its body after its head, and looks down at who called it', () => {
  const s = makeSwims(bay), spine = Array.from({ length: 44 }, () => new THREE.Vector3());
  let highest = -99, nearest = 99;
  const act = (does: Does, long: number, dt = 1 / 30) => {
    for (let t = 0; t < long; t += dt) {
      swim(s, bay, does, by, t, dt);
      alongTrail(spine, s, STEP);
      if (does === 'stands') { highest = Math.max(highest, over(s)); nearest = Math.min(nearest, Math.hypot(s.head.x - by.x, s.head.z - by.z)); }
      spine.forEach((p, i) => {
        if (i) expect(p.distanceTo(spine[i - 1]!)).toBeLessThan(STEP * 1.02);
        if (p.y > ICE_FACE - ICE_THICK - 1 && p.y < ICE_FACE + 0.4) expect(Math.hypot(p.x - bay.x, p.z - bay.z), `${does} ${t.toFixed(1)} s, joint ${i}`).toBeLessThan(HOLE_R - 0.6);
      });
    }
  };
  act('by', 12); act('comes', 9); act('dives', DIVES_S); act('stands', STANDS_S);
  expect(highest).toBeGreaterThan(6); expect(over(s)).toBeGreaterThan(2); expect(nearest).toBeLessThan(15);
  act('goes', GOES_S); act('by', 10);
  expect(over(s)).toBeLessThan(-3);
});
