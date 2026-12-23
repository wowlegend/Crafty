import { afterEach, describe, expect, it } from 'vitest';
import { makeMaps, REWARD } from './run.ts';
import { FRESH, type MapsStory } from './rules.ts';
import { mapsSite } from './where.ts';
import type { MissionDeps } from '../types.ts';
import { helm, setHelm, NOBODY } from '../../ship/crew.ts';
import { shipDoor } from '../../ship/ship.ts';
import { placesOf, type Flat } from './places.ts';
import { setFriends } from '../../net/players.ts';
import { clearPlayerPoint, setPlayerPoint } from '../../game/playerPoint.js';

const site = mapsSite();
const w = placesOf(site);
let clock = 1000, mobs: object[] = [];
/** What the mission reads of the game and asks of it. */
const s = {
  missions: {} as Record<string, unknown>, missionHere: null as string | null, isAlive: true, xp: 0, coins: 0, showSeaMap: false,
  grantXP: (n: number) => { s.xp += n; }, addCoins: (n: number) => { s.coins += n; }, setShowSeaMap: (v: boolean) => { s.showSeaMap = v; },
};
const run = makeMaps({
  getState: () => s, setState: (patch: object) => { Object.assign(s, patch); }, sites: () => ({ maps: site }), mobs: () => mobs, remove: () => {}, now: () => clock, methods: { ship: shipDoor },
} as unknown as MissionDeps<never>);
const load = (record: Partial<MapsStory>, here: boolean) => {
  Object.assign(s, { missions: { maps: { ...FRESH, heard: true, seen: true, ...record } }, missionHere: here ? 'maps' : null, xp: 0, coins: 0, showSeaMap: false });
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
