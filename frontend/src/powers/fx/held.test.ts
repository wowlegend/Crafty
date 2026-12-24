import { expect, it } from 'vitest';
import * as THREE from 'three';
import { makeStream } from './held.ts';
import { looks } from './classic.ts';

const DT = 1 / 60;
/** The sheet of a blade a metre long that turned at `speed` rad/s for a fifth of a second or more and ended level, pointing along +x. */
function after(speed: number, step = DT) {
  const stream = Object.assign(makeStream(looks), { from: 0.1, to: 1.1, rises: 0.3 }), hand = new THREE.Group();
  for (let i = -12; i <= 0; i++) {
    hand.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(Math.cos(i * step * speed), 0, Math.sin(i * step * speed)));
    stream.burn(hand, step);
  }
  const at = stream.mesh.geometry.getAttribute('position'), rows = 9, cols = at.count / rows;
  return { stream, at: (away: number, along: number) => new THREE.Vector3().fromBufferAttribute(at, Math.round(along * (rows - 1)) * cols + Math.round(away * (cols - 1))) };
}

it('goes straight up from a blade held still', () => {
  const { at } = after(0);
  expect(at(0, 1).x).toBeCloseTo(1.1, 2);
  expect(at(1, 1).x).toBeCloseTo(1.1, 2);
  expect(at(1, 1).y - at(0, 1).y).toBeGreaterThan(0.15);
});

it('is as round at 24 frames a second as at 60', () => {
  const slow = after(15, 1 / 24), fast = after(15);
  for (let away = 0; away <= 1; away += 1 / 17) for (const along of [0, 1]) expect(slow.at(away, along).distanceTo(fast.at(away, along))).toBeLessThan(0.05);
});

it('streams along the way a swung blade came, as long as the blade all the way', () => {
  const { at } = after(15), flat = (away: number, along: number) => { const p = at(away, along); return new THREE.Vector2(p.x, p.z); };
  // A tenth of a second ago it pointed 1.65 rad back, and about half as far at the middle of the sheet.
  expect(flat(1, 1).angle() - Math.PI * 2).toBeCloseTo(-15 * 0.11, 1);
  expect(flat(9 / 17, 1).angle() - Math.PI * 2).toBeCloseTo(-15 * 0.11 * 9 / 17, 1);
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

it('is thin where the blade turned back, and whole from a blade that is still or swings on', () => {
  const thick = (turn: (s: number) => number) => {
    const stream = Object.assign(makeStream(looks), { from: 0.1, to: 1.1, rises: 0.3 }), hand = new THREE.Group();
    for (let i = -24; i <= 0; i++) {
      hand.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(Math.cos(turn(i * DT)), 0, Math.sin(turn(i * DT))));
      stream.burn(hand, DT);
    }
    const way = stream.mesh.geometry.getAttribute('aWay');
    return Array.from({ length: way.count / 9 }, (_, c) => way.getW(c));
  };
  // It turned back 0.055 s ago, at the middle of the sheet.
  const back = thick((s) => 1.1 * Math.cos((s + 0.055) * 22));
  expect(Math.min(...back.slice(7, 11))).toBeLessThan(0.1);
  expect(back[1]).toBeGreaterThan(0.9);
  expect(Math.min(...thick(() => 0))).toBe(1);
  expect(Math.min(...thick((s) => s * 15))).toBeGreaterThan(0.95);
});

it('gives the card a number for every corner from its first frame on', () => {
  // One that is no number spreads from the flame to the whole picture (the glow blurs it), and the screen flashes black.
  const stream = Object.assign(makeStream(looks), { from: 0.1, to: 1.1, rises: 0.3 }), hand = new THREE.Group();
  const numbers = () => { stream.burn(hand, DT); for (const name of ['position', 'aWay']) expect(stream.mesh.geometry.getAttribute(name).array.every(Number.isFinite), name).toBe(true); };
  numbers();
  for (let i = 0; i < 12; i++) numbers(); // held quite still
  hand.position.set(300, 0, 0); // carried off by a door
  numbers();
});
