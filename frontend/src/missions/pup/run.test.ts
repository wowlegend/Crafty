import { afterEach, describe, expect, it } from 'vitest';
import { makePup } from './run.ts';
import { FRESH, LAST, type PupStory } from './rules.ts';
import { pupSite } from './where.ts';
import { makeWorldNoise } from '../../world/worldNoise.js';
import { newPup } from '../../pets/pup.ts';
import { dismount, mount, riding } from '../../pets/ride.ts';
import { clearPlayerPoint, setPlayerPoint } from '../../game/playerPoint.js';
import { setFriends } from '../../net/players.ts';
import { useGameStore } from '../../store/useGameStore.jsx';
import { roadLine } from '../../world/roadLine.ts';

const Y = 40;
const site = pupSite(makeWorldNoise(12345).noise2D)!;
const HALF_WAY = { x: 150, z: 0 }, HEARTH = { x: 5, z: 5 };

/** What the mission reads of the game, on flat ground. */
let clock = 1000;
const s = {
  missions: {}, missionHere: null as string | null, pup: newPup(), isAlive: true,
  getMobFloor: () => Y, getMobGroundLevel: () => Y,
};
const run = makePup({
  getState: () => s, setState: (patch: object) => { Object.assign(s, patch); }, sites: () => ({ pup: site }), mobs: () => [], remove: () => {}, now: () => clock,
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

it('whoever comes on the pup before its mother is filmed the pup, and not her den far off for half a second first', () => {
  s.pup = null as never;
  load({ heard: true }, site.points[LAST]);
  s.missionHere = 'pup';
  const looks = new Set<number>();
  for (let i = 0; i < 90; i++) {
    if (i % 15 === 0) run.tick();
    clock += 1000 / 60;
    run.frame(1 / 60);
    const look = useGameStore.getState().missionShot?.cuts[0].look;
    if (look) looks.add(Math.round(Math.hypot(look.x - site.points[LAST].x, look.z - site.points[LAST].z)));
  }
  expect([...looks], 'metres from the player').toEqual([0]);
  s.pup = newPup();
  useGameStore.setState({ missionShot: null });
  clearPlayerPoint();
});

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

  it('a friend who was never on the trail does not end it by standing at the Hearth', () => {
    setFriends([{ id: 2, self: false, x: 400, y: Y, z: 0, alive: true }]);
    load({ pet: true }, HEARTH);
    quarter(); quarter();
    expect(run.holds()).toBe(false);
    expect(run.record().done).toBe(false);
  });

  it('the road says so too, wherever the player is, and not to look for who howls', () => {
    const done = { heard: true, done: true }, ring = { ring: { bell: true, mirror: true } };
    const line = (pup: object) => roadLine({ questSpine: { index: 3 }, hearthLit: true, isDay: true, missions: { bell: done, mirror: done, mend: ring, pup } } as never);
    expect([line({ seen: true }), line({ seen: true, pet: true })]).toEqual(['road.pup', 'road.pup.home']);
  });

  it('its name is asked once the page that is open has closed, since the mission runs on behind one when friends are in', () => {
    const asked: boolean[] = [], page = s as typeof s & { showInventory?: boolean; setShowPupName?(up: boolean): void };
    Object.assign(page, { pup: null, showInventory: true, setShowPupName: (up: boolean) => { asked.push(up); } });
    load({ pet: true }, HALF_WAY);
    quarter();
    clock += 10000;
    quarter();
    expect(asked).toEqual([]);
    page.showInventory = false;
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
