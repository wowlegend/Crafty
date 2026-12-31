// The great ring as play sees it: it joins a piece for each part of the story that is done, once, and leads to those places.
import { beforeEach, expect, it, vi } from 'vitest';
import { HOME_RING, RING_AHEAD } from '../../world/hubLayout.ts';
import { standRing } from '../../world/ringSpot.ts';
import { MISSION_STRINGS } from '../strings.ts';
import { WORDS as MIRROR } from '../mirror/words.ts';
import { WORDS as TOWER } from '../tower/words.ts';
import { useWords } from '../../store/words.ts';
import { JOIN, makeRing } from './ring.ts';
import { PARTS, wayAt } from './ringShapes.ts';

vi.mock('../../net/role.ts', () => { const does: Record<string, (args: object) => void> = {}; return { leadsWorld: () => !guest.is, act: (name: string, args: object) => does[name](args), onAct: (name: string, fn: () => void) => { does[name] = fn; } }; });
const guest = vi.hoisted(() => ({ is: false }));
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

it('waits for a fight to be over, and for the words over a lord that fell', () => {
  const ring = ringOf({ bell: { done: true } });
  state.fightSize = 1; run(ring, 6000);
  expect(ring.age('bell')).toBe(-1);
  state.fightSize = 0; useWords.setState({ taken: true }); run(ring, 6000);
  expect(ring.age('bell')).toBe(-1);
  useWords.setState({ taken: false }); run(ring, 2000);
  expect(ring.age('bell')).toBeGreaterThan(-1);
});

const FIVE = Object.fromEntries(['bell', 'mirror', 'pup', 'tower', 'maps'].map((id) => [id, { done: true }])), STAND = Object.fromEntries(Object.keys(FIVE).map((id) => [id, true]));
it('closes the story with its last piece: the ending comes as the film ends, once, and never on the way home', () => {
  const ring = ringOf({ ...FIVE, giant: { done: true, owed: true }, mend: { ring: STAND } }), ended = vi.fn(() => { state.endingPending = true; });
  state.bossTier = 1;
  ring.onWhole(ended);
  Object.assign(at, { x: 900, z: 400 }); run(ring, 20000);
  expect(ended, 'far from home').not.toHaveBeenCalled();
  stand(0, 12); run(ring, 3000);
  expect(state.missions.mend.ring.giant).toBe(true);
  expect(ended, 'over its film').not.toHaveBeenCalled();
  state.missionShot = null; run(ring, 3000);
  expect(ended).toHaveBeenCalledTimes(1);
  state.endingPending = false; state.missions.giant.owed = false; run(ring, 20000);
  expect(ended, 'it is answered').toHaveBeenCalledTimes(1);
});
it('owes the ending to whoever shut the page on it, and not before the dragon has fallen', () => {
  const ring = ringOf({ ...FIVE, giant: { done: true, owed: true }, mend: { ring: { ...STAND, giant: true } } }), ended = vi.fn(() => { state.endingPending = true; });
  ring.onWhole(ended);
  run(ring, 9000);
  expect(ended).not.toHaveBeenCalled();
  state.bossTier = 1; state.gameStarted = false; run(ring, 9000);
  expect(ended, 'behind the title, where it would be answered unseen').not.toHaveBeenCalled();
  state.gameStarted = true; run(ring, 9000);
  expect(ended).toHaveBeenCalledTimes(1);
});

it('shows the ending to a friend who was far off or fought as the ring closed in the leader\'s world, once they are home, and to nobody who joins it later', () => {
  guest.is = true;
  const visit = (how: { x?: number; fightSize?: number; answered?: boolean }) => {
    clock = 9000;
    const ring = ringOf({ ...FIVE, giant: { done: true, owed: true }, mend: { ring: STAND } }), ended = vi.fn(() => { state.endingPending = true; });
    state.bossTier = 1; state.fightSize = how.fightSize; ring.onWhole(ended);
    stand(how.x ?? 0, 12);
    const before = state.missions.mend;
    state.missions = { ...state.missions, giant: { done: true, owed: !how.answered }, mend: { ring: { ...STAND, giant: true } } };
    ring.changed(before); run(ring, 3000);
    state.missions = { ...state.missions, giant: { done: true } }; // the leader has answered theirs
    expect(ended).not.toHaveBeenCalled();
    state.fightSize = 0; stand(0, 12); run(ring, 9000);
    state.endingPending = false; run(ring, 20000);
    return ended.mock.calls.length;
  };
  expect([visit({ x: 900 }), visit({ fightSize: 1 }), visit({ x: 900, answered: true })]).toEqual([1, 1, 0]);
  guest.is = false;
});

it('waits for a night\'s fight to be won, and not for the sun', () => {
  const ring = ringOf({ bell: { done: true } });
  state.siege = { night: 3 }; run(ring, 8000);
  expect(state.missions.mend).toBeUndefined();
  state.siege = { night: 3, broken: true }; run(ring, 2000);
  expect(state.missions.mend.ring).toEqual({ bell: true });
});

it('waits for whoever left the page to look at it again', () => {
  const ring = ringOf({ bell: { done: true } });
  Object.assign(at, { away: true }); run(ring, 8000);
  expect(state.missions.mend).toBeUndefined();
  Object.assign(at, { away: false }); run(ring, 2000);
  expect(state.missions.mend.ring).toEqual({ bell: true });
});

it('leads to a place whose mission is done, and home again from it', () => {
  const ring = ringOf({ bell: { done: true }, mend: { ring: { bell: true } } });
  const bell = wayAt(PARTS.indexOf('bell')), mirror = wayAt(PARTS.indexOf('mirror'));
  stand(mirror.x, mirror.z);
  expect(ring.offer()).toBe(null);
  stand(bell.x, bell.z);
  expect([ring.offer(), ring.onWay()]).toEqual(['act.go.bell', true]);
  expect(ring.use()).toBe(true);
  run(ring, 1000);
  expect(state.resumeSpawn).toEqual({ x: 200, y: 61, z: 49 });
  // The Player has stood them there.
  Object.assign(at, { x: 200, y: 61, z: 44 }); state.resumeSpawn = null; run(ring, 500);
  expect([state.journey, ring.offer()]).toEqual([null, 'act.go.home']);
  expect(ring.onWay()).toBe(false);
});

it('leads home from there by day though the fire went out in the night, and at any hour whoever the ending is owed to', () => {
  const ring = ringOf({ bell: { done: true } });
  Object.assign(at, { x: 200, y: 61, z: 44 });
  const offers = (more: object) => { Object.assign(state, { hearthLit: true, hearthFlame: 0 }, more); return ring.offer(); };
  expect([offers({ isDay: true }), offers({ isDay: false }), offers({ missions: { bell: { done: true }, giant: { done: true, owed: true } } })]).toEqual(['act.go.home', null, 'act.go.home']);
});

it('calls the places by the names the rest of the game has for them', () => {
  for (const at of ['en', 'zh-CN'] as const) {
    expect(MISSION_STRINGS[at]['act.go.mirror']).toContain(MIRROR[at]['mission.mirror.title'].replace('The ', ''));
    expect(MISSION_STRINGS[at]['act.go.tower']).toContain(TOWER[at]['mission.tower.title'].replace('The ', ''));
  }
});

it('turns with its front to the Hearth where it stands elsewhere: the ways, the steps and coming home', () => {
  standRing([40, 50.05, 0]);
  const ring = ringOf({ bell: { done: true }, mend: { ring: { bell: true } } }), bell = wayAt(PARTS.indexOf('bell'));
  // Its front is toward the Hearth, west: what was +z is -x, and what was +x is +z.
  Object.assign(at, { x: 40 - bell.z, y: 51, z: bell.x });
  expect(ring.offer()).toBe('act.go.bell');
  expect([ring.stepsAt(40, 2.5), ring.stepsAt(42.5, 0)]).toEqual([Infinity, expect.any(Number)]);
  expect(ring.stepsAt(42.5, 0)).toBeLessThan(52);
  Object.assign(at, { x: 200, y: 61, z: 44 });
  expect(ring.use()).toBe(true); run(ring, 1000);
  expect(state.resumeSpawn.x).toBeCloseTo(31); expect(state.resumeSpawn.z).toBeCloseTo(0);
  standRing([RING_AHEAD.x, RING_AHEAD.y, RING_AHEAD.z]);
});
