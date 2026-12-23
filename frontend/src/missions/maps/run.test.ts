import { afterEach, describe, expect, it } from 'vitest';
import { makeMaps, REWARD } from './run.ts';
import { FRESH, type MapsStory } from './rules.ts';
import { mapsSite } from './where.ts';
import type { MissionDeps } from '../types.ts';
import { clearPlayerPoint, setPlayerPoint } from '../../game/playerPoint.js';

const site = mapsSite();
let clock = 1000;
/** What the mission reads of the game and asks of it. */
const s = {
  missions: {} as Record<string, unknown>, missionHere: null as string | null, isAlive: true, xp: 0, coins: 0, showSeaMap: false,
  grantXP: (n: number) => { s.xp += n; }, addCoins: (n: number) => { s.coins += n; }, setShowSeaMap: (v: boolean) => { s.showSeaMap = v; },
};
const run = makeMaps({
  getState: () => s, setState: (patch: object) => { Object.assign(s, patch); }, sites: () => ({ maps: site }), mobs: () => [], remove: () => {}, now: () => clock, methods: {},
} as unknown as MissionDeps<never>);
const load = (record: Partial<MapsStory>, here: boolean) => {
  Object.assign(s, { missions: { maps: { ...FRESH, heard: true, seen: true, ...record } }, missionHere: here ? 'maps' : null, xp: 0, coins: 0, showSeaMap: false });
  run.reset();
};
afterEach(() => clearPlayerPoint());

describe('what a friend wins while the host is somewhere else', () => {
  it('is paid to the host too, for it is won once: each piece of the map, each secret chest', () => {
    setPlayerPoint({ x: 0, y: 51, z: 0 });
    load({ wreck: true, eyes: 3, ghost: 5 }, false);
    for (const piece of ['wreck', 'skull', 'reef']) run.ask('piece', piece);
    expect([s.xp, s.coins]).toEqual([3 * REWARD.piece.xp, 3 * REWARD.piece.coins]);
    for (let i = 0; i < 5; i++) run.ask('hoard', i);
    expect([s.xp, s.coins]).toEqual([3 * REWARD.piece.xp + 5 * REWARD.hoard.xp, 3 * REWARD.piece.coins + 5 * REWARD.hoard.coins]);
    clock += 60000;
    run.tick();
    expect(s.showSeaMap, 'with no map over what they are doing').toBe(false);
  });
});
