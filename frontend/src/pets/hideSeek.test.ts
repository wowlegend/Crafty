// Hide and seek: where she hides can be reached and is out of sight, she goes only behind your back, giggles, and is found by whoever comes near and looks.
import { expect, it } from 'vitest';
import { clearBetween, wayBetween } from '../world/villageGround.ts';
import { DOOR } from './childLife.ts';
import { HIDES, hidesAt, startGame, stepGame, type Game, type Told } from './hideSeek.ts';

const AT = { x: 2, z: 5 }, BY = { x: 1, z: 7 }, DT = 1 / 30;
function run(g: Game, seconds: number, seen: boolean, at = AT, by = BY): Told[] {
  const told: Told[] = [];
  for (let s = 0; s < seconds; s += DT) { const what = stepGame(g, { dt: DT, at, by, seen }); if (what) told.push(what); if (what === 'found' || what === 'gaveUp') break; }
  return told;
}

it('every place can be got to, and a game picks one out of sight of the seeker', () => {
  for (const h of HIDES) expect(wayBetween(DOOR, h).at(-1), JSON.stringify(h)).toEqual(h);
  for (let i = 0; i < 20; i++) { const { to } = startGame(AT, BY, () => i / 20); expect(clearBetween(BY, to)).toBe(false); expect(Math.hypot(to.x - BY.x, to.z - BY.z)).toBeGreaterThan(9); }
});

it('she waits for a back, stops when she is looked at, and is off at last whatever they do', () => {
  const g = startGame(AT, BY, () => 0.4);
  expect(run(g, 7, true)).toEqual(['peeks']);
  expect(hidesAt(g)).toBe(null);
  run(g, 1, false);
  expect(hidesAt(g)).toBe(g.to);
  run(g, 0.1, true);
  expect(hidesAt(g)).toBe(null);
  run(g, 15, true);
  expect(hidesAt(g)).toBe(g.to);
  expect(run(g, 0.1, false, g.to)).toEqual(['ready']);
});

it('giggles, oftener with time; is found by who comes near and looks, and wins if nobody does', () => {
  const g = startGame(AT, BY, () => 0.4);
  run(g, 7, false, g.to);
  expect(g.phase).toBe('hid');
  const early = run(g, 28, false, g.to).length, late = (run(g, 32, false, g.to), run(g, 28, false, g.to).length);
  expect(early).toBeGreaterThan(2);
  expect(late).toBeGreaterThan(early * 2);
  const near = { x: g.to.x + (clearBetween({ x: g.to.x + 1, z: g.to.z }, g.to) ? 1 : -1), z: g.to.z };
  expect(run({ ...g }, 1, false, g.to, near)).not.toContain('found');
  expect(run({ ...g }, 1, true, g.to, near)).toEqual(['found']);
  expect(run(g, 60, false, g.to).at(-1)).toBe('gaveUp');
});
