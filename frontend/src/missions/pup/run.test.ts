import { afterEach, describe, expect, it } from 'vitest';
import { makePup } from './run.ts';
import { FRESH, type PupStory } from './rules.ts';
import { pupSite } from './where.ts';
import { makeWorldNoise } from '../../world/worldNoise.js';
import { newPup } from '../../pets/pup.ts';
import { dismount, mount, riding } from '../../pets/ride.ts';
import { clearPlayerPoint, setPlayerPoint } from '../../game/playerPoint.js';
import { setFriends } from '../../net/players.ts';
import { useGameStore } from '../../store/useGameStore.jsx';
import { SEA_LEVEL } from '../../world/oceanProfile.ts';

const Y = 40;
const site = pupSite(makeWorldNoise(12345).noise2D)!;
const HALF_WAY = { x: 150, z: 0 }, HEARTH = { x: 5, z: 5 };

/** What the mission reads of the game, on flat ground. */
let clock = 1000;
let mobs: object[] = [];
const s = {
  missions: {}, missionHere: null as string | null, pup: newPup(), isAlive: true,
  getMobFloor: () => Y, getMobGroundLevel: () => Y,
};
const run = makePup({
  getState: () => s, setState: (patch: object) => { Object.assign(s, patch); }, sites: () => ({ pup: site }), mobs: () => mobs, remove: () => {}, now: () => clock,
} as unknown as Parameters<typeof makePup>[0]);
const stand = (p: { x: number; z: number }) => setPlayerPoint({ x: p.x, y: Y + 0.9, z: p.z });
/** A world loaded with this record, its player at `at`. */
const load = (record: Partial<PupStory>, at: { x: number; z: number }) => {
  Object.assign(s, { missions: { pup: { ...FRESH, ...record } }, missionHere: null });
  stand(at);
  run.reset();
};
/** A quarter of a second, as missions.js drives it. */
const quarter = () => { clock += 250; s.missionHere = run.holds() ? 'pup' : null; run.tick(); for (let i = 0; i < 15; i++) run.frame(1 / 60); };

describe('the way home', () => {
  afterEach(() => { dismount(); clearPlayerPoint(); setFriends([]); useGameStore.setState({ isAlive: true }); });

  it('a player who loads half way home finds the mother beside them, and her story with them', () => {
    load({ pet: true }, HALF_WAY);
    quarter(); quarter();
    expect(run.holds()).toBe(true);
    expect(run.mother.placed).toBe(true);
    expect(Math.hypot(run.mother.x - HALF_WAY.x, run.mother.z - HALF_WAY.z)).toBeLessThan(10);
    expect(run.record().done).toBe(false);
    stand(HEARTH);
    quarter();
    expect(run.record().done).toBe(true);
  });

  it('a fall on it rises on dry land further back, and does not bring the pup home', () => {
    load({ pet: true }, HALF_WAY);
    quarter();
    for (const fell of [HALF_WAY, { x: 30, z: 3 }, { x: -40, z: 20 }]) {
      const at = run.riseLate(fell)!, rest = site.points.at(-1)!;
      expect(at.y).toBeGreaterThan(SEA_LEVEL + 1);
      expect(Math.hypot(at.x - rest.x, at.z - rest.z)).toBeLessThan(Math.hypot(fell.x - rest.x, fell.z - rest.z) - 20);
      stand(at);
      quarter();
      expect(run.record().done).toBe(false);
    }
  });

  it('a friend who was never on the trail does not end it by standing at the Hearth', () => {
    setFriends([{ id: 2, self: false, x: 400, y: Y, z: 0, alive: true }]);
    load({ pet: true }, HEARTH);
    quarter(); quarter();
    expect(run.holds()).toBe(false);
    expect(run.record().done).toBe(false);
  });

  it('its name is asked once the page that is open has closed and the fight is over, since the mission runs on behind both when friends are in', () => {
    useGameStore.setState({ gameStarted: true });
    const asked: boolean[] = [], page = s as typeof s & { showInventory?: boolean; setShowPupName?(up: boolean): void };
    Object.assign(page, { pup: null, showInventory: true, setShowPupName: (up: boolean) => { asked.push(up); } });
    load({ pet: true }, HALF_WAY);
    quarter();
    clock += 10000;
    quarter();
    expect(asked).toEqual([]);
    page.showInventory = false;
    mobs = [{ isMob: true, type: 'zombie', health: 50, position: { x: HALF_WAY.x + 6, y: Y, z: HALF_WAY.z } }];
    quarter(); quarter();
    expect(asked, 'with a husk six metres off').toEqual([]);
    mobs = [];
    clock += 7000;
    quarter(); quarter();
    expect(asked).toEqual([true]);
    delete page.setShowPupName;
  });

  it('the first one home does not throw the others off her back', () => {
    load({ pet: true }, HALF_WAY);
    quarter();
    mount('mother', 0);
    run.ask('home'); // a friend is there
    expect(run.record().done).toBe(true);
    expect(riding()).toBe('mother');
    dismount();
    load({ pet: true }, HALF_WAY);
    quarter();
    mount('mother', 0);
    stand(HEARTH);
    quarter();
    expect(run.record().done).toBe(true);
    expect(riding()).toBe(null);
  });
});
