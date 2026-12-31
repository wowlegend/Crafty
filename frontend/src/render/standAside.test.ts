import { expect, it } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import { lookPast } from './seeThrough.ts';
import { inTheWay, thins } from './standAside.ts';

const lens = (x: number, y: number, z: number, away: number) => {
  const c = new PerspectiveCamera(60, 16 / 9, 0.1, 100);
  c.position.set(x, y, z); c.lookAt(0, away ? 1.12 : y, away ? 0 : z - 5); c.updateMatrixWorld();
  lookPast(c, 0, 1.12, 0, away);
  return c;
};

it('has a creature of one\'s own out of the way between the lens and the hero, and whole beside and before them', () => {
  const c = lens(0, 2, 5, 1), at = (x: number, z: number) => inTheWay(c, new Vector3(x, 0.7, z), 0.9);
  expect(inTheWay(c, new Vector3(1.5, 0.7, -2), 0.9, true)).toBe(true); // before the stones they read
  expect([at(0.3, 2.5), at(-0.6, 1.4), at(1.7, 0), at(0, -2), at(0, 0), at(3, 3)]).toEqual([true, true, false, false, false, false]);
});

it('has one out of the hero\'s own eyes when it stands right before them', () => {
  const c = lens(0, 1.6, 0, 0), at = (x: number, z: number) => inTheWay(c, new Vector3(x, 0.7, z), 0.9);
  expect([at(0, -1.2), at(0, -4), at(0, 2)]).toEqual([true, false, false]);
});

it('goes and comes back softly, and is whole in the end', () => {
  let t = 0;
  for (let i = 0; i < 20; i++) t = thins(t, true, 1 / 60);
  expect(t).toBeGreaterThan(0.8);
  for (let i = 0; i < 60; i++) t = thins(t, false, 1 / 60);
  expect(t).toBe(0);
});
