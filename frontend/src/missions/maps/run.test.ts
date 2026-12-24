import { afterEach, describe, expect, it } from 'vitest';
import { makeMaps, REWARD } from './run.ts';
import { FRESH, type MapsStory } from './rules.ts';
import { mapsSite } from './where.ts';
import { surveyOf } from './chart.ts';
import type { MissionDeps } from '../types.ts';
import { helm, setHelm, NOBODY } from '../../ship/crew.ts';
import { shipDoor } from '../../ship/ship.ts';
import { seaCalm } from '../../sea/seaCalm.ts';
import { SEA_LEVEL } from '../../world/oceanProfile.js';
import { surfaceBlockAt } from '../../world/climate.js';
import { placesOf, type Flat } from './places.ts';
import { setFriends } from '../../net/players.ts';
import { clearPlayerPoint, setPlayerPoint } from '../../game/playerPoint.js';

const site = mapsSite();
const w = placesOf(site);
let clock = 1000, mobs: object[] = [];
/** What the mission reads of the game and asks of it. */
const s = {
  missions: {} as Record<string, unknown>, missionHere: null as string | null, isAlive: true, xp: 0, coins: 0, showSeaMap: false, said: [] as string[],
  grantXP: (n: number) => { s.xp += n; }, addCoins: (n: number) => { s.coins += n; }, addNotification: (key: string) => { s.said.push(key); }, setShowSeaMap: (v: boolean) => { s.showSeaMap = v; },
};
const run = makeMaps({
  getState: () => s, setState: (patch: object) => { Object.assign(s, patch); }, sites: () => ({ maps: site }), mobs: () => mobs, remove: () => {}, now: () => clock, methods: { ship: shipDoor },
} as unknown as MissionDeps<never>);
const load = (record: Partial<MapsStory>, here: boolean) => {
  Object.assign(s, { missions: { maps: { ...FRESH, heard: true, seen: true, ...record } }, missionHere: here ? 'maps' : null, xp: 0, coins: 0, showSeaMap: false, said: [] });
  run.reset();
};
const stand = (p: Flat & { y?: number }) => setPlayerPoint({ x: p.x, y: (p.y ?? 28) + 0.9, z: p.z });
const seconds = (n: number) => { for (let i = 0; i < n * 4; i++) { clock += 250; run.tick(); } };
afterEach(() => { clearPlayerPoint(); setFriends([]); setHelm(NOBODY); mobs = []; });

describe('what a friend wins while the host is somewhere else', () => {
  it('is paid to the host too, for it is won once: each piece of the map, each secret chest', () => {
    setPlayerPoint({ x: 0, y: 51, z: 0 });
    load({ wreck: true, eyes: 3, ghost: 5 }, false);
    for (const piece of ['wreck', 'skull', 'reef']) run.ask('piece', piece);
    expect([s.xp, s.coins]).toEqual([3 * REWARD.piece.xp, 3 * REWARD.piece.coins]);
    for (let i = 0; i < 5; i++) run.ask('hoard', i);
    expect([s.xp, s.coins]).toEqual([3 * REWARD.piece.xp + 5 * REWARD.hoard.xp, 3 * REWARD.piece.coins + 5 * REWARD.hoard.coins]);
    seconds(20);
    expect(s.showSeaMap, 'with no map over what they are doing').toBe(false);
  });
});

describe('the map that comes up by itself when a piece is won', () => {
  it('has its sea sounded beforehand, so opening it does not stop the game', () => {
    load({}, false);
    seconds(140); // no fewer than 24 soundings a tick
    const { done, up } = surveyOf(site);
    expect(done).toBe(up.length);
  });

  const friend = { id: 1, self: false, x: 0, y: 30, z: 0, alive: true };
  const bones = () => ({ id: 7, type: 'skeleton', health: 50, position: { x: w.wreckBox.x + 6, y: w.wreckBox.y, z: w.wreckBox.z } });

  it('is for whoever stood at the box, and for nobody at another island', () => {
    setFriends([friend]);
    for (const [at, shown] of [[w.wreckBox, true], [w.caveMiddle, false]] as const) {
      stand(at);
      load({ wreck: true }, true);
      run.ask('piece', 'wreck');
      seconds(5);
      expect(s.showSeaMap).toBe(shown);
    }
  });

  it('waits out a fight that would go on behind it, as it does with friends in', () => {
    stand(w.wreckBox);
    setFriends([friend]);
    load({ wreck: true }, true);
    mobs = [bones()];
    run.ask('piece', 'wreck');
    seconds(6);
    expect(s.showSeaMap).toBe(false);
    mobs = [];
    seconds(1);
    expect(s.showSeaMap).toBe(true);
  });
});

it('whistled for from the foggy island the ship stays at its beach; steered in, she is turned about', () => {
  const { land } = w.isle('sleeper'), hull = shipDoor.hull();
  load({}, true);
  stand(land.shore);
  shipDoor.moor(land);
  const fog = () => { for (let i = 0; i < 60; i++) { clock += 16; run.frame(1 / 60); } return Math.hypot(hull.vx, hull.vz); };
  expect(fog()).toBe(0);
  setHelm(0);
  expect(helm(), 'SETUP: somebody has the wheel').toBe(0);
  expect(fog()).toBeGreaterThan(3);
});

it('a fall on the world\'s own land by the coast is the nearest light\'s; one at sea, or on her deck by the shore, washes up', () => {
  load({}, true);
  shipDoor.moor(site.cove.berth);
  const coast: Flat[] = [];
  for (let r = 460; r < 520; r += 10) for (let a = 0; a < 6.28; a += 0.05) {
    const p = { x: site.x + Math.sin(a) * r, z: site.z + Math.cos(a) * r };
    if ((surfaceBlockAt(p.x, p.z).groundY as number) > SEA_LEVEL + 3 && !seaCalm(p.x, p.z)) coast.push(p);
  }
  expect(coast.length, 'SETUP: no mainland near the sea').toBeGreaterThan(20);
  const fall = (p: Flat) => run.riseAt({ ...p, y: 34 });
  expect(coast.filter(fall)).toEqual([]);
  const reef = w.isle('reef');
  expect(fall({ x: reef.x + 60, z: reef.z })).toMatchObject({ x: reef.land.shore.x, z: reef.land.shore.z });
  expect(fall(reef)).toMatchObject({ x: reef.land.shore.x, z: reef.land.shore.z });
  shipDoor.moor({ ...coast[0], yaw: 0 });
  expect(fall(coast[0])).not.toBeNull();
});

it('a whistle never takes her from under a friend on her deck, and says so, unless that friend is looking at something else', () => {
  const { land } = w.isle('wreck'), hull = shipDoor.hull(), friend = { id: 1, self: false, x: 0, y: 0, z: 0, alive: true, away: false };
  load({ m1: true }, true);
  stand(land.shore);
  const away = w.isle('reef').land;
  shipDoor.moor(away);
  const whistle = () => { s.said.length = 0; expect(run.use()).toBe(true); return [s.said[0], Math.hypot(hull.x - land.x, hull.z - land.z) < 1]; };
  setFriends([Object.assign(friend, { x: hull.x, y: hull.y + 3, z: hull.z })]);
  expect(whistle()).toEqual(['mission.maps.said.taken', false]);
  friend.away = true;
  expect(whistle()).toEqual(['mission.maps.said.whistle', true]);
  friend.away = false;
  shipDoor.moor(away);
  Object.assign(friend, { x: away.shore.x, y: away.shore.y + 1.6, z: away.shore.z });
  expect(whistle()).toEqual(['mission.maps.said.whistle', true]);
});

it('a crew that has fallen is not back after a walk to the ship or a load; one only run from is', () => {
  Object.assign(s, { spawnMob: (x: number, z: number, type: string, y: number, { tag }: { tag: object }) => mobs.push({ id: mobs.length, type, health: 50, position: { x, y, z }, ...tag }) });
  const back = () => { stand(site.cove.berth); seconds(1); stand(w.wreck); seconds(1); return mobs.length; };
  load({ wreck: true }, true);
  expect(back()).toBe(5);
  mobs = []; // the sweep's own work is the game's: here the five are put away as they are when nobody is near
  run.reset();
  expect(back(), 'run from, or loaded in the middle of the fight').toBe(5);
  mobs = [];
  seconds(1);
  expect(s.said).toEqual(['mission.maps.said.wreckClear']);
  expect([run.barred('wreck'), back()]).toEqual([false, 0]);
  s.missions = JSON.parse(JSON.stringify(s.missions));
  run.reset();
  expect(back()).toBe(0);
});

it('a fall elsewhere leaves her at the beach of a friend who is ashore there; one from whom she is whistled away is told how to get her back', () => {
  const hull = shipDoor.hull(), mine = w.isle('wreck').land, theirs = w.isle('reef').land, lies = (at: Flat) => Math.hypot(hull.x - at.x, hull.z - at.z) < 1;
  const friend = { id: 1, self: false, x: theirs.shore.x, y: theirs.shore.y + 1.6, z: theirs.shore.z, alive: true };
  load({ m1: true }, true);
  stand(mine.shore);
  shipDoor.moor(theirs);
  setFriends([friend]);
  const fell = { x: w.isle('wreck').x, y: 34, z: w.isle('wreck').z };
  expect(run.riseAt(fell)).toMatchObject({ x: mine.shore.x });
  run.rose(fell);
  expect(lies(theirs), 'a friend is ashore there').toBe(true);
  setFriends([{ ...friend, x: 0, z: 0 }]);
  run.riseAt(fell);
  expect(lies(theirs), 'where they would rise is only asked').toBe(true);
  run.rose(fell);
  expect(lies(mine), 'nobody else needs her').toBe(true);

  // The other way about: she lies by this player, and goes.
  seconds(1);
  s.said.length = 0;
  shipDoor.moor(theirs);
  seconds(1);
  expect(s.said).toEqual(['mission.maps.said.gone']);
});

it('the crew of the wreck wakes for whoever steps ashore, and for nobody who sails by', () => {
  const hull = shipDoor.hull(), placed: string[] = [], friend = { id: 1, self: false, x: 0, y: 0, z: 0, alive: true };
  Object.assign(s, { spawnMob: (_x: number, _z: number, type: string) => { placed.push(type); return placed.length; } });
  load({ wreck: true }, true);
  stand({ x: w.wreck.x + 200, z: w.wreck.z });
  shipDoor.moor({ x: w.wreck.x + 12, z: w.wreck.z, yaw: 0 });
  setFriends([Object.assign(friend, { x: hull.x, y: hull.y + 4, z: hull.z })]);
  seconds(3);
  expect(placed).toEqual([]);
  Object.assign(friend, { x: w.wreck.x + 3, y: w.wreck.y + 1.6 });
  shipDoor.moor(site.cove.berth);
  seconds(1);
  expect(placed.length).toBeGreaterThan(0);
  delete (s as { spawnMob?: unknown }).spawnMob;
});

it('the powder throws whoever stands by it to the edge of the blast, whatever set it off, and nobody further away', () => {
  const thrown: { x: number; z: number }[] = [];
  Object.assign(s, { playerRigidBodyRef: { current: { applyImpulse: (v: { x: number; z: number }) => thrown.push(v) } } });
  for (const d of [3, 20]) { load({}, true); stand({ x: w.kegs.x + d, z: w.kegs.z }); run.struckBySpell(w.kegs); }
  // An eighth of a shove is how far it carries (player/stride.ts).
  expect(thrown.map((v) => [3 + v.x / 8, v.z])).toEqual([[8, 0]]);
  delete (s as { playerRigidBodyRef?: unknown }).playerRigidBodyRef;
});
