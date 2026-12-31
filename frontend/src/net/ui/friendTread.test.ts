import { afterEach, expect, it } from 'vitest';
import { useGameStore } from '../../store/useGameStore.tsx';
import { FriendTread } from './friendTread.ts';

afterEach(() => { useGameStore.setState({ playSpatialSound: null }); });

/** What is heard of a friend who does `at(t)` for `s` seconds, sixty times each. */
function heard(s: number, at: (t: number) => { speed?: number; vy?: number; ground?: boolean; dist?: number; wood?: boolean; heavy?: boolean }) {
  const said: string[] = [], feet = new FriendTread();
  useGameStore.setState({ playSpatialSound: (name: string) => { said.push(name); } });
  for (let i = 0; i < s * 60; i++) {
    const { speed = 0, vy = 0, ground = true, dist = 4, wood = true, heavy = false } = at(i / 60);
    feet.step(0, 50, 0, speed, vy, { ground, deck: wood ? 'wood' : null, heavy, dist }, 10_000 + (i * 1000) / 60);
  }
  return said;
}

it('a friend who runs by is heard step by step, one who stands or is far off is not', () => {
  const run = heard(3, () => ({ speed: 7 }));
  expect(new Set(run)).toEqual(new Set(['footstep:wood']));
  expect(run.length).toBeGreaterThan(6);
  expect(run.length).toBeLessThan(11);
  expect(heard(3, () => ({ speed: 0.4 }))).toEqual([]);
  expect(heard(3, () => ({ speed: 7, dist: 30 }))).toEqual([]);
  expect(new Set(heard(2, () => ({ speed: 5, heavy: true })))).toEqual(new Set(['land:wood']));
});

it('and comes down with a thud, once, from a height and not from a stone', () => {
  const drop = (fall: number) => heard(3, (t) => (t < 1 ? { ground: false, vy: -fall * t } : {}));
  expect(drop(20)).toEqual(['land:wood']);
  expect(drop(3)).toEqual([]);
  expect(heard(3, (t) => (t < 1 ? { ground: false, vy: -20 * t } : t < 2 ? { ground: false, vy: 0 } : {})), 'out of the water they fell into').toEqual([]);
});
