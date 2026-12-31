import { expect, test } from 'vitest';
import type { Mob } from '../ecs/entity.ts';
import { ecs } from '../ecs/world.ts';
import { me } from '../net/players.ts';
import { greatFrom, Watch } from './watch.ts';

const run = (w: Watch, view: { x: number; y: number }, foe: { x: number; y: number; z: number }, s: number) => { for (let t = 0; t < s; t += 1 / 60) w.step(view, foe, 1 / 60); };

test('a press keeps the view on whom they fight, overhead too, and another lets go', () => {
  const w = new Watch(), view = { x: 0, y: 0 };
  expect(w.toggle(false)).toBe(false);
  expect(w.toggle(true)).toBe(true);
  run(w, view, { x: 10, y: 8, z: 10 }, 2);
  expect(Math.sin(view.y)).toBeCloseTo(Math.sin(Math.atan2(-10, -10)), 1);
  expect(view.x).toBeCloseTo(Math.atan2(8, Math.hypot(10, 10)), 1);
  w.toggle(true);
  expect(w.on).toBe(false);
});
test('whoever looks round by hand is let look, and it comes back a moment later', () => {
  const w = new Watch(), view = { x: 0, y: 0 }, foe = { x: 0, y: 0, z: -10 };
  w.toggle(true);
  run(w, view, foe, 1);
  view.y = 1.5;
  run(w, view, foe, 0.3);
  expect(view.y).toBeCloseTo(1.5, 3);
  run(w, view, foe, 2);
  expect(view.y).toBeCloseTo(0, 1);
});
test('it lets go with nobody left to watch, and tells of itself once, when they have been behind for a while', () => {
  const w = new Watch(), foe = { x: 0, y: 0, z: 10 };
  let said = 0;
  for (let t = 0; t < 8; t += 1 / 60) if (w.asks({ y: 0 }, foe, 1 / 60)) said++;
  expect(said).toBe(1);
  w.toggle(true);
  const gone = (s: number) => { for (let t = 0; t < s; t += 1 / 60) w.step({ x: 0, y: 0 }, null, 1 / 60); };
  gone(3); // a lord of the night that dives comes up again
  expect(w.on).toBe(true);
  gone(3);
  expect(w.on).toBe(false);
});
test('a lord of the night is one to watch, also with its back turned, and not while it is under the ground', () => {
  const e = ecs.add({ id: 1, isMob: true, type: 'spider', position: { x: 4, y: me().y, z: 0 }, health: 10, missionLord: 'digging', isAggro: false } as never) as Mob;
  expect(greatFrom({ x: me().x, y: 0, z: 0 })).toMatchObject({ x: 4 - me().x });
  e.missionSleeps = true;
  expect(greatFrom({ x: 0, y: 0, z: 0 })).toBeNull();
  ecs.remove(e);
});
