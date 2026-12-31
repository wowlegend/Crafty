import { describe, expect, it } from 'vitest';
import type { Mob } from '../ecs/entity.ts';
import { dozes, makeCalm, restsAt, startle, stepCalm, WAKES_M, type Around } from './wildLife.ts';

const herd = Array.from({ length: 40 }, (_, i) => `mob-${i}`);
const at = (id: string, more: Partial<Around> = {}): Around => ({ id, t: 0, dt: 0.1, night: false, near: 40, mps: 0, sore: 99, follows: false, ...more });
const run = (id: string, s: number, more: Partial<Around> = {}, from = 0, me = makeCalm()) => { const seen: (string | null)[] = []; for (let t = 0; t < s; t += 0.1) seen.push(stepCalm(me, at(id, { t: from + t, ...more }))); return seen; };

it('a herd is seldom of one mind: by day a few lie and most graze or stand, by night most sleep', () => {
  const share = (night: boolean, what: string | null) => { let n = 0; for (const id of herd) for (let k = 0; k < 20; k++) if (run(id, 1, { night }, 1000 + k * 61).at(-1) === what) n++; return n / 800; };
  expect(share(false, 'sleep')).toBeGreaterThan(0.1);
  expect(share(false, 'sleep')).toBeLessThan(0.32);
  expect(share(false, 'graze')).toBeGreaterThan(0.35);
  expect(share(false, null)).toBeGreaterThan(0.15);
  expect(share(true, 'sleep')).toBeGreaterThan(0.75);
});

it('it wakes for who comes near, lies down again once they have gone, and is on its feet while it is sore or walks', () => {
  const id = herd.find((h) => restsAt(h, 3, false) && restsAt(h, 40, false))!, me = makeCalm();
  expect(run(id, 2, {}, 3, me).at(-1)).toBe('sleep');
  expect(run(id, 1, { near: WAKES_M - 1 }, 5, me).at(-1)).toBe(null);
  expect(run(id, 1, { near: WAKES_M + 1 }, 6, me).at(-1)).toBe(null);
  expect(run(id, 1, { near: 20 }, 7, me).at(-1)).toBe('sleep');
  expect(run(id, 1, { sore: 3 }, 8, me).at(-1)).toBe(null);
  expect(run(id, 1, { mps: 1 }, 9, me).at(-1)).toBe(null);
});

it('an ally lies down beside a player who stays, by day or night', () => {
  const me = makeCalm();
  expect(run('a', 10, { follows: true, near: 2 }, 0, me).at(-1)).toBe(null);
  expect(run('a', 6, { follows: true, near: 2 }, 10, me).at(-1)).toBe('sleep');
  expect(run('a', 0.2, { follows: true, near: 5, mps: 2 }, 16, me).at(-1)).toBe(null);
});

describe('a blow on the dark by day', () => {
  const husk = (id: number, more: Partial<Mob> = {}) => ({ id, type: 'zombie', natural: true, ...more }) as Mob, id = Array.from({ length: 50 }, (_, i) => i).find((i) => dozes(husk(i), 5, 5000, false))!;
  const worth = (more: Partial<Mob>, night = false) => startle(husk(id, more), 5, 5000, night);
  it('counts for most on what sleeps, for more on what is getting up, and for no more on what a mission put there', () => {
    const [asleep, waking, up] = [worth({}), worth({ isAggro: true, tired: { wakes: 6000 } }), worth({ isAggro: true, tired: { wakes: 4000 } })];
    expect(asleep).toBeGreaterThan(waking);
    expect(waking).toBeGreaterThan(up);
    expect(up).toBe(1);
    expect(worth({ mission: 'bell' })).toBe(1);
    expect(worth({}, true)).toBe(1);
  });
  it('wakes it, from however far it came, and the next counts for no more', () => {
    const m = husk(id);
    startle(m, 5, 5000, false);
    expect(m.staggerUntil).toBeGreaterThan(5500);
    for (const later of [50, 1200, 9000]) { expect(dozes(m, 5 + later / 1000, 5000 + later, false)).toBe(false); expect(startle(m, 5 + later / 1000, 5000 + later, false)).toBe(1); }
  });
  it('one turned away from the Hearth walks off, and does not lie down by it', () => { expect(dozes(husk(id, { marchX: 40, marchZ: 0 }), 5, 5000, false)).toBe(false); });
});
