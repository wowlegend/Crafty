// The great ring as play sees it: it joins a piece for each part of the story that is done, once, and leads to those places.
import { beforeEach, expect, it, vi } from 'vitest';
import { HOME_RING } from '../../world/hubLayout.js';
import { JOIN, makeRing, PARTS, wayAt } from './ring.ts';

vi.mock('../../net/role.ts', () => { const does: Record<string, (args: object) => void> = {}; return { leadsWorld: () => true, act: (name: string, args: object) => does[name](args), onAct: (name: string, fn: () => void) => { does[name] = fn; } }; });
const at = vi.hoisted(() => ({ x: 0, y: 0, z: 0 }));
vi.mock('../../net/players.ts', async (load) => ({ ...await load<object>(), me: () => at }));

let state: any, clock: number;
const BELL = { id: 'bell', x: 200, y: 60, z: 40, yaw: 0 };
function ringOf(missions: object) {
  state = { missions, isAlive: true, journey: null, resumeSpawn: null };
  const deps: any = { getState: () => state, setState: (p: object) => Object.assign(state, p), now: () => clock, mobs: () => [], remove: () => {} };
  return makeRing(deps, { places: () => [BELL], front: () => ({ x: 200, y: 61, z: 49, yaw: 0 }) } as any);
}
const run = (ring: ReturnType<typeof ringOf>, ms: number) => { for (const end = clock + ms; clock < end; clock += 250) ring.tick(); };
const stand = (x: number, z: number) => Object.assign(at, { x: HOME_RING.x + x, y: HOME_RING.y + 1, z: HOME_RING.z + z });

beforeEach(() => { clock = 9000; stand(0, 12); });

it('joins the pieces of what is done, one after another, when the player is home to see it', () => {
  const ring = ringOf({ bell: { done: true }, mirror: { done: true }, pup: { heard: true } });
  Object.assign(at, { x: 400, z: 400 }); run(ring, 4000);
  expect(ring.age('bell')).toBe(-1);
  stand(0, 12); run(ring, 2000);
  expect(state.missions.mend.ring).toEqual({ bell: true, mirror: true });
  expect(ring.age('bell') - ring.age('mirror')).toBe(JOIN.each);
  expect(ring.age('pup')).toBe(-1);
});

it('leads to a place whose mission is done, and home again from it', () => {
  const ring = ringOf({ bell: { done: true }, mend: { ring: { bell: true } } });
  const bell = wayAt(PARTS.indexOf('bell')), mirror = wayAt(PARTS.indexOf('mirror'));
  stand(mirror.x, mirror.z);
  expect(ring.offer()).toBe(null);
  stand(bell.x, bell.z);
  expect(ring.offer()).toBe('act.go.bell');
  expect(ring.use()).toBe(true);
  run(ring, 1000);
  expect(state.resumeSpawn).toEqual({ x: 200, y: 61, z: 49 });
  // The Player has stood them there.
  Object.assign(at, { x: 200, y: 61, z: 44 }); state.resumeSpawn = null; run(ring, 500);
  expect([state.journey, ring.offer()]).toEqual([null, 'act.go.home']);
});
