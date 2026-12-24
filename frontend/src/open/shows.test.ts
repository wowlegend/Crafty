// What a stranger's page may put before the others' eyes in a world open to whoever comes.
import { expect, it } from 'vitest';
import { NOTE } from '../powers/notes.ts';
import { makeShows } from './shows.ts';

const by = { x: 100, y: 40, z: 0 };
const burst = (x: number) => [NOTE.goesOff, 0, x * 10, 0, 0, 30];

it('shows nothing far from who casts it, whichever part of the note says where', () => {
  const s = makeShows();
  expect(s.pass(1, by, [100, 40, 0], [burst(5), burst(90), [NOTE.held, 1, 1, 0, 0]])).toEqual([burst(5), [NOTE.held, 1, 1, 0, 0]]);
  expect(s.pass(1, by, [5000, 40, 5000], [burst(5), [NOTE.picture, 2, 0, 0, 0, 0, 5, 160], [NOTE.sky, 0, 0, 0, 0], [77, 1]])).toEqual([]);
});

it('lets a hard fight by and not a flood', () => {
  const s = makeShows(), pass = (n: number, note: number[]) => s.pass(1, by, [100, 40, 0], Array.from({ length: n }, () => note)).length;
  expect([pass(5, burst(5)), pass(200, burst(5)), pass(50, [NOTE.sky, 0, 0, 0, 0]), pass(40, [NOTE.spike, 0, 0, 0, 0, 10, 20])]).toEqual([5, 3, 0, 0]);
  s.left(1);
  expect(pass(40, [NOTE.spike, 0, 0, 0, 0, 10, 20])).toBe(40);
});
