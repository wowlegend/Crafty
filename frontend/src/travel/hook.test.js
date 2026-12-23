import { describe, it, expect } from 'vitest';
import { HOOK, AIM_RINGS, throwHook, biteHook, stepHaul, stepFling, mantle } from './hook.ts';

const wall = (x, y, z) => ({ x, y, z, nx: 0, ny: 0, nz: 1 });
/** Ride `h` from `from` until it ends; returns how it ended, where, and how long it took. */
function ride(h, from, c = {}, hz = 60, most = 6) {
  const p = { ...from };
  biteHook(h, { x: 0, y: 0, z: 0 });
  let t = 0, end = 'haul';
  while (end === 'haul' && t < most) {
    end = stepHaul(h, p, c, 1 / hz);
    p.x += h.vel.x / hz; p.y += h.vel.y / hz; p.z += h.vel.z / hz;
    t += 1 / hz;
  }
  return { end, p, t };
}

describe('the hook', () => {
  it('hauls the player up a 30 metre cliff in under two seconds, at any frame rate', () => {
    for (const hz of [30, 60, 144]) {
      const r = ride(throwHook(wall(0, 30, -10), 32), { x: 0, y: 0, z: 0 }, {}, hz);
      expect(r.end).toBe('arrived');
      expect(r.t).toBeLessThan(2);
    }
  });
  it('gives up in the end on an anchor it cannot bring the player to', () => {
    const h = throwHook(wall(0, 30, 0), 30);
    biteHook(h, { x: 0, y: 0, z: 0 });
    let end = 'haul', t = 0;
    while (end === 'haul' && t < 10) { end = stepHaul(h, { x: 0, y: 0, z: 0 }, {}, 1 / 60); t += 1 / 60; }
    expect(end).toBe('gave');
  });
  it('held back it swings: the line never grows, and the player passes under the anchor', () => {
    const h = throwHook({ x: 0, y: 20, z: 0, nx: 0, ny: -1, nz: 0 }, 14);
    biteHook(h, { x: 0, y: 0, z: 0 });
    const p = { x: 0, y: 10, z: 10 };
    let far = 0, crossed = false;
    for (let i = 0; i < 300; i++) { // longer than a haul may last
      stepHaul(h, p, {}, 1 / 60, true);
      p.x += h.vel.x / 60; p.y += h.vel.y / 60; p.z += h.vel.z / 60;
      far = Math.max(far, Math.hypot(p.x, p.y - 20, p.z));
      crossed ||= p.z < -4;
    }
    expect(far).toBeLessThan(15.5);
    expect(crossed).toBe(true);
    expect(stepHaul(h, p, {}, 1 / 60)).toBe('haul');
  });
  it('the hop over an edge clears it, with a little to spare', () => {
    for (const rise of [0, 1, 2.4]) {
      const v = mantle({ anchor: wall(0, 0, 0) }, rise);
      expect((v.y * v.y) / (2 * HOOK.gravity)).toBeGreaterThan(rise + 0.4);
      expect(v.z).toBeLessThan(-4);
    }
  });
  it('steering turns a fling and never feeds it', () => {
    const v = { x: 0, y: 5, z: -26 };
    for (let i = 0; i < 40; i++) stepFling(v, { wish: true, wx: 1, wz: 0 }, 1 / 60);
    expect(v.x).toBeGreaterThan(5);
    expect(Math.hypot(v.x, v.z)).toBeLessThanOrEqual(26);
  });
  it('a throw tries dead ahead first', () => {
    expect(AIM_RINGS[0]).toEqual([0, 0]);
    expect(AIM_RINGS.length).toBe(17);
  });
});
