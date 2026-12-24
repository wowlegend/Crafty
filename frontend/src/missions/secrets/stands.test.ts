// The seven stands at home: an empty one hints, a statue's secret found anywhere brings its small one home once, and all seven
// together hold a player up once a day.
import { beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { seedClimate } from '../../world/climate.ts';
import { HOME_RING } from '../../world/hubLayout.ts';
import { OPEN } from './kind.ts';
import { makeStands, SEVEN, standAt } from './stands.ts';
import { statuesNear } from './statues.ts';

const at = vi.hoisted(() => ({ id: 0, x: 0, y: 0, z: 0 }));
vi.mock('../../net/role.ts', () => { const does: Record<string, (args: object) => void> = {}; return { act: (name: string, args: object) => does[name](args), onAct: (name: string, fn: () => void) => { does[name] = fn; } }; });
vi.mock('../../net/players.ts', () => ({ me: () => at }));

let state: any, clock: number, said: string[], stands: ReturnType<typeof makeStands>;
const stand = (x: number, y: number, z: number) => Object.assign(at, { x, y, z });
const run = (ms: number) => { for (const end = clock + ms; clock < end; clock += 250) stands.tick(); };
beforeAll(() => { seedClimate(12345); });
beforeEach(() => {
  clock = 9000; said = [];
  state = { missions: {}, isAlive: true, isDay: true, nightCount: 3, playerHealth: 4, maxHealth: 200 };
  stands = makeStands({ getState: () => state, setState: (p) => { const was = state.missions; Object.assign(state, p); if (state.missions !== was) stands.changed(was); }, now: () => clock }, { say: (key) => { said.push(key); }, sound: () => {} });
});

it('hints at what an empty stand is for', () => {
  const owl = standAt(SEVEN.indexOf('owl'));
  stand(owl.x, owl.y, owl.z + 1);
  expect(stands.offer()).toBe('act.stand');
  expect(stands.use()).toBe(true);
  expect(said).toEqual(['stands.owl.hint']);
  stand(HOME_RING.x, HOME_RING.y + 1, HOME_RING.z);
  expect([stands.offer(), stands.use()]).toEqual([null, false]);
});

it('brings home, once, the statue whose secret is out, when a player is there to see it', () => {
  const [one, two] = statuesNear({ x: 0, z: 0 }, 1500, ['owl']);
  state.missions = { secrets: { [one.key]: OPEN, [two.key]: OPEN + 1 } }; stands.reset();
  stand(300, 60, 300); run(4000);
  expect(state.missions.stands).toBeUndefined();
  stand(0, HOME_RING.y, 0); run(3000);
  expect(state.missions.stands).toEqual({ owl: true });
  expect([stands.age('owl') >= 0, stands.age('king')]).toEqual([true, -1]);
  const began = stands.age('owl'); run(1000);
  expect(stands.age('owl')).toBeGreaterThan(began);
});

it('takes the blow that would fell a player once a day, and only with all seven home', () => {
  state.missions = { stands: Object.fromEntries(SEVEN.slice(1).map((id) => [id, true])) };
  expect(stands.catches()).toBe(false);
  state.missions = { stands: Object.fromEntries(SEVEN.map((id) => [id, true])) };
  expect([stands.ready(), stands.catches(), state.playerHealth, stands.ready(), stands.catches()]).toEqual([true, true, 100, false, false]);
  stands.reset(); // the same world, loaded again
  expect(stands.catches(), 'a reload is a second rescue').toBe(false);
  Object.assign(state, { isDay: false, nightCount: 4 }); // the night that follows is the same day
  expect(stands.catches()).toBe(false);
  state.isDay = true;
  expect(stands.catches()).toBe(true);
  // The very first night, before any day has been counted.
  Object.assign(state, { isDay: false, nightCount: 0 }); stands.reset();
  expect(stands.catches()).toBe(true);
});
