// A new player's first creature, in the running store: three come to the fire by day, sit, and the one that is stroked stays and is filmed.
import { beforeEach, expect, it, vi } from 'vitest';
import { EYE_HEIGHT_M } from '../combat/swingOrigin.ts';
import { alliesQuery, ecs } from '../ecs/world.ts';
import { advance } from '../game/clock.ts';
import { registerCreatureTypes } from '../game/creatures.ts';
import { EMPTY_GUIDE } from '../game/fieldGuide.ts';
import { forgetInvites, invited } from '../store/invites.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { HUB_FIRE } from '../world/hubLayout.ts';
import { makeMissions } from '../missions/missions.ts';
import { sitesHere } from '../missions/ward.ts';
import { roomFor } from '../world/villageGround.ts';
import { installFriendFilm } from './friendFilm.ts';
import { forgetLittle, littleOnes, stepLittle } from './littleOnes.ts';

const FLOOR = 52;
/** The talk key and what its button says, as the game asks for them. */
const talk = makeMissions({ getState: useGameStore.getState, setState: useGameStore.setState, methods: {}, sites: sitesHere, mobs: () => [], remove() {}, now: () => 0, deny() {} } as never).door;
/** The player on foot at (x, z), who looks towards (tx, tz). */
function stand(x: number, z: number, tx: number, tz: number) {
  const d = Math.hypot(tx - x, tz - z) || 1, elements = [1, 0, 0, 0, 0, 1, 0, 0, (x - tx) / d, 0, (z - tz) / d, 0, x, 53, z, 1], at = { x, y: FLOOR + 0.9 + EYE_HEIGHT_M, z };
  useGameStore.setState({ playerPosition: at, gameCamera: { position: at, matrixWorld: { elements } } } as never);
}
let wall = 0;
const run = (s: number, each?: () => void) => { for (let t = 0; t < s; t += 0.05) { wall += 50; advance(wall, wall, false, 1); stepLittle(0.05); each?.(); } };
const joins = vi.fn(), says = vi.fn();

beforeEach(() => {
  forgetLittle();
  forgetInvites();
  says.mockClear();
  for (const e of [...ecs.entities]) ecs.remove(e);
  registerCreatureTypes();
  useGameStore.setState({
    gameStarted: true, atTitle: false, isAlive: true, isDay: true, siege: null, fightSize: 0, coach: null, coachAt: null, missionShot: null, missionCard: null, spineCard: null, showCrates: false, treasureChestsList: [],
    fieldGuide: { ...EMPTY_GUIDE, seen: ['zombie'] }, squad: [], home: [], hearthLit: true, crates: { ...useGameStore.getState().crates, first: undefined }, worldSeed: 5,
    getMobFloor: () => FLOOR, getMobGroundLevel: () => FLOOR, playSpatialSound: vi.fn(), triggerGPUSparks: vi.fn(), noteCreatures: joins, addNotification: says,
  } as never);
  stand(HUB_FIRE.x + 1, HUB_FIRE.z + 6, HUB_FIRE.x, HUB_FIRE.z);
});

it('three come by a way with no wall in it, sit before the fire and say so', () => {
  run(2);
  expect(littleOnes().phase).toBe('none');
  run(14, () => { for (const { r, wait } of littleOnes().all) if (wait <= 0) expect(roomFor(r.x, r.z), `${r.type} at ${r.x}, ${r.z}`).toBe(true); });
  const { phase, all } = littleOnes();
  expect(phase).toBe('sit');
  expect(new Set(all.map((l) => l.type)).size).toBe(3);
  for (const l of all) { expect(Math.hypot(l.r.x - HUB_FIRE.x, l.r.z - HUB_FIRE.z)).toBeLessThan(4); expect(l.body?.isResident).toBe(true); }
  expect(says.mock.calls.map(([line]) => line)).toContain('little.come');
});

it('they come once whatever else was asked of a newcomer has had its time, and a line of theirs that waited is for as long as they sit there', () => {
  invited(); run(16);
  expect(littleOnes().phase).toBe('none');
  forgetInvites(); run(16);
  const [, , more] = says.mock.calls.find(([line]) => line === 'little.come') as [string, string, { holds(): boolean }], { r } = littleOnes().all[1]!;
  expect(more.holds()).toBe(true);
  stand(r.x + (r.x - HUB_FIRE.x) * 0.4, r.z + (r.z - HUB_FIRE.z) * 0.4, r.x, r.z);
  talk.use!();
  expect(more.holds(), 'one of them was stroked').toBe(false);
});

it('the one that is stroked stays and is filmed with the hero; the others go home', () => {
  const off = installFriendFilm();
  run(16);
  const { r, type } = littleOnes().all[1]!;
  expect(talk.offer!()).not.toBe(`act.little.${type}`);
  stand(r.x + (r.x - HUB_FIRE.x) * 0.4, r.z + (r.z - HUB_FIRE.z) * 0.4, r.x, r.z);
  expect(talk.offer!()).toBe(`act.little.${type}`);
  expect(talk.use!()).toBe(true);
  expect(alliesQuery.entities.map((a) => a.type)).toEqual([type]);
  expect(joins).toHaveBeenCalledWith([], [type]);
  expect(useGameStore.getState().missionShot?.hero).toBe(true);
  run(1);
  expect(useGameStore.getState().showPupName).toBe(false); // while the film runs
  useGameStore.setState({ missionShot: null, squad: [{ type }] }); run(0.1);
  expect(useGameStore.getState()).toMatchObject({ showPupName: true, naming: { type, at: 0 } });
  useGameStore.setState({ showPupName: false });
  run(12);
  expect(littleOnes()).toEqual({ phase: 'none', all: [] });
  expect(ecs.entities.length).toBe(1);
  off();
});

it('they come to who is off in the land, run after them and sit down before them, and say so once; and give up on who flies away', () => {
  forgetLittle();
  stand(300, 300, 300, 200);
  run(5);
  expect(littleOnes().phase).toBe('none');
  run(10);
  const sits = () => { const { phase, all } = littleOnes(); expect(phase).toBe('sit'); for (const l of all) expect(Math.hypot(l.r.x - useGameStore.getState().playerPosition!.x, l.r.z - useGameStore.getState().playerPosition!.z)).toBeLessThan(3.2); };
  sits();
  expect(littleOnes().all.every((l) => l.r.z < 300), 'before them').toBe(true);
  stand(320, 300, 400, 300); run(8);
  sits();
  expect(says.mock.calls.filter(([line]) => line === 'little.found')).toHaveLength(1);
  stand(400, 300, 500, 300); run(12);
  expect(littleOnes()).toEqual({ phase: 'none', all: [] });
  run(20);
  expect(littleOnes().phase, 'not again at once').toBe('none');
});
it('nor to one in the sea, in a cave or on a flying island', () => {
  forgetLittle();
  for (const [floor, top] of [[20, 20], [FLOOR, FLOOR + 14], [FLOOR, FLOOR - 40]]) {
    useGameStore.setState({ getMobFloor: () => floor, getMobGroundLevel: () => top });
    stand(300, 300, 300, 200);
    if (floor !== FLOOR) useGameStore.setState({ playerPosition: { x: 300, y: floor + 0.9 + EYE_HEIGHT_M, z: 300 } });
    run(20);
    expect(littleOnes().phase).toBe('none');
  }
});

it('nobody comes to one who has a creature, in a fight or by night; and night sends them off', () => {
  useGameStore.setState({ squad: [{ type: 'cow' }] } as never); run(8);
  expect(littleOnes().phase).toBe('none');
  useGameStore.setState({ squad: [], fightSize: 1 }); run(8);
  expect(littleOnes().phase).toBe('none');
  useGameStore.setState({ fightSize: 0 }); run(16);
  expect(littleOnes().phase).toBe('sit');
  useGameStore.setState({ isDay: false }); run(12);
  expect(littleOnes().phase).toBe('none');
  expect(ecs.entities.length).toBe(0);
});
