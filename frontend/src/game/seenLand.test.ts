import { expect, it } from 'vitest';
import { HALF_M, look, nearlySeen, placeSeen, readSeen, sees, shareSeen, squaresSeen, writeSeen } from './seenLand.ts';

const none = readSeen(undefined);

it('what is seen on foot is near, and from high up far more; it comes back from a save as it was', () => {
  const foot = look(none, { x: 100, z: -300 }, 1.6), air = look(none, { x: 100, z: -300 }, 60);
  expect([placeSeen(foot, { x: 120, z: -290 }), placeSeen(foot, { x: 260, z: -300 }), placeSeen(air, { x: 260, z: -300 })]).toEqual([true, false, true]);
  expect(sees(500)).toBe(sees(400));
  expect(readSeen(writeSeen(air))).toEqual(air);
  expect(writeSeen(air).length).toBeLessThan(1600);
});

it('standing where all has been seen is no news, nor is a place off the map, nor a save that holds something else', () => {
  const seen = look(none, { x: 0, z: 0 }, 0);
  expect(look(seen, { x: 0, z: 0 }, 0)).toBe(seen);
  expect(look(seen, { x: HALF_M * 3, z: 0 }, 0)).toBe(seen);
  for (const bad of [7, {}, '\u4e16', 'x'.repeat(9000)]) expect(readSeen(bad)).toEqual(none);
});

it('a place just past the edge is wondered about, and one far off is not', () => {
  const seen = look(none, { x: 0, z: 0 }, 0);
  expect([nearlySeen(seen, { x: 120, z: 0 }), placeSeen(seen, { x: 120, z: 0 }), nearlySeen(seen, { x: 260, z: 0 })]).toEqual([true, false, false]);
});

it('the squares to draw are those with something seen, the nearest first', () => {
  const squares = squaresSeen(look(look(none, { x: 190, z: 190 }, 0), { x: -700, z: 0 }, 0), 384, { x: 190, z: 190 });
  expect(squares[0]).toEqual([0, 0]);
  expect(squares).toContainEqual([-2, 0]);
  expect(squares.length).toBeLessThan(9);
  expect(shareSeen(look(none, { x: 0, z: 0 }, 0), 60)).toBe(1);
});
