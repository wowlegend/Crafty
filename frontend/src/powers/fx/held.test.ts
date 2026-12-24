import { expect, it } from 'vitest';
import * as THREE from 'three';
import { makeStream } from './held.ts';
import { looks } from './classic.ts';

const DT = 1 / 60;
/** The sheet of a blade a metre long that turned at `speed` rad/s for a fifth of a second and ended level, pointing along +x. */
function after(speed: number) {
  const stream = Object.assign(makeStream(looks), { from: 0.1, to: 1.1, rises: 0.3 }), hand = new THREE.Group();
  for (let i = -12; i <= 0; i++) {
    hand.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(Math.cos(i * DT * speed), 0, Math.sin(i * DT * speed)));
    stream.burn(hand, DT);
  }
  const at = stream.mesh.geometry.getAttribute('position'), side = Math.sqrt(at.count);
  return { stream, at: (away: number, along: number) => new THREE.Vector3().fromBufferAttribute(at, Math.round(along * (side - 1)) * side + Math.round(away * (side - 1))) };
}

it('goes straight up from a blade held still', () => {
  const { at } = after(0);
  expect(at(0, 1).x).toBeCloseTo(1.1, 2);
  expect(at(1, 1).x).toBeCloseTo(1.1, 2);
  expect(at(1, 1).y - at(0, 1).y).toBeGreaterThan(0.15);
});

it('streams along the way a swung blade came, as long as the blade all the way', () => {
  const { at } = after(15), flat = (away: number, along: number) => { const p = at(away, along); return new THREE.Vector2(p.x, p.z); };
  // A tenth of a second ago it pointed 1.65 rad back, and half as far at the middle of the sheet.
  expect(flat(1, 1).angle() - Math.PI * 2).toBeCloseTo(-15 * 0.11, 1);
  expect(flat(0.5, 1).angle() - Math.PI * 2).toBeCloseTo(-15 * 0.055, 1);
  for (const away of [0, 0.25, 0.5, 0.75, 1]) expect(flat(away, 1).distanceTo(flat(away, 0))).toBeCloseTo(1, 2);
});

it('is gone when the blade is out, and starts afresh with the next', () => {
  const { stream } = after(15), hand = new THREE.Group();
  stream.out();
  const at = stream.mesh.geometry.getAttribute('position'), drawn = stream.mesh.geometry.drawRange.count, index = stream.mesh.geometry.getIndex()!;
  for (let i = 0; i < drawn; i++) expect(at.getX(index.getX(i)), 'what is still drawn, for its shader, is a triangle of nothing').toBe(0);
  hand.position.set(50, 0, 0);
  stream.burn(hand, DT);
  for (let i = 0; i < at.count; i++) expect(at.getX(i)).toBeCloseTo(50, 5);
  hand.position.set(-50, 0, 0); // carried off by a door: nothing between
  stream.burn(hand, DT);
  for (let i = 0; i < at.count; i++) expect(at.getX(i)).toBeCloseTo(-50, 5);
});
