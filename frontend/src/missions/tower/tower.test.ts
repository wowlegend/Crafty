import { describe, expect, it } from 'vitest';
import { FRESH, objective, sanitize, step, stoneHome } from './rules.ts';
import { COPIES, RAIL, ROOMS, copyAt, otherCopy, roomAt, stoneAt, stoneIn, toCopy, toOwn } from './plan.ts';
import { ROLL_MS, rollLeft } from './turn.ts';

const push = (s: typeof FRESH, copy: 'up' | 'down', by: number) => step(s, 'push', { copy, by });

describe('the tower\'s record', () => {
  it('rolls the stone along one rail in each copy, and home only by both', () => {
    let s = FRESH;
    expect(push(s, 'up', 1), 'the ceiling\'s rail starts where the floor\'s ends').toBe(s);
    for (let i = 0; i < RAIL.steps; i++) s = push(s, 'down', 1);
    expect(push(s, 'down', 1), 'the rail ends').toBe(s);
    for (let i = 0; i < RAIL.steps; i++) s = push(s, 'up', 1);
    expect(stoneHome(s)).toBe(true);
    expect(push(s, 'down', -1), 'and it stays home').toBe(s);
  });

  it('a hatch once free stays free, whatever is turned', () => {
    const s = step(step(step(FRESH, 'library'), 'turn', 'up'), 'turn', 'down');
    expect([s.library, s.turns, s.from]).toEqual([true, 2, 'down']);
    expect(step(s, 'treasure'), 'the chest waits for its keeper').toBe(s);
  });

  it('takes any save, and says a next step from every one of them until it is done', () => {
    for (const raw of [null, [], 'x', { stone: { ix: 9, iz: 2 }, turns: -4 }, { keeper: true }, { works: 1 }, { done: true }]) {
      const s = sanitize(raw as never);
      expect(s.stone.iz === 0 || s.stone.ix === RAIL.steps).toBe(true);
      for (const room of [null, 'attic', 'library', 'works', 'hall']) for (const copy of COPIES) expect(!!objective(s, room, copy)).toBe(!s.done);
    }
    expect(sanitize({ keeper: true }).works).toBe(true);
  });
});

describe('the tower\'s two copies', () => {
  it('are one place turned over: a point carried over and back has not moved, and no height is in both', () => {
    for (const copy of COPIES) {
      for (const [name, r] of Object.entries(ROOMS)) {
        const p = { x: 1.5, n: r.n[0] + 1.2, z: -2.5 }, to = toCopy(copy, p);
        expect(toOwn(copy, to)).toEqual({ x: p.x, n: expect.closeTo(p.n), z: p.z });
        expect(copyAt(to.h)).toBe(copy);
        expect(roomAt(p)).toBe(name);
        expect(stoneIn(copy, p) , `${name} is open in ${copy}`).toBe(stoneIn(otherCopy(copy), p));
      }
    }
    expect(stoneAt(FRESH.stone, 'up').n - stoneAt(FRESH.stone, 'down').n, 'the stone falls the works\' height').toBe(8);
  });

  it('the view rolls back from upside down to upright, one way', () => {
    let last = Math.PI + 1e-6;
    for (let ms = 0; ms < ROLL_MS; ms += 30) { const a = rollLeft(ms, 1)!; expect(a).toBeLessThanOrEqual(last); last = a; }
    expect(rollLeft(0, -1)).toBeCloseTo(-Math.PI);
    expect(rollLeft(ROLL_MS, 1)).toBe(null);
  });
});
