import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makePup, REWARD } from './run.ts';
import { FRESH, LAST, LEGS, type PupStory } from './rules.ts';
import { pupSite } from './where.ts';
import { makeWorldNoise } from '../../world/worldNoise.js';
import { newPup } from '../../pets/pup.ts';
import { dismount, mount, riding } from '../../pets/ride.ts';
import { clearPlayerPoint, setPlayerPoint } from '../../game/playerPoint.js';
import { setFriends } from '../../net/players.ts';
import { setNetRole } from '../../net/role.ts';
import { useGameStore } from '../../store/useGameStore.jsx';
import { SEA_LEVEL } from '../../world/oceanProfile.ts';
import { roadLine } from '../../world/roadLine.ts';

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
const stand = (p: { x: number; z: number }, y = Y + 0.9) => setPlayerPoint({ x: p.x, y, z: p.z });
/** A world loaded with this record, its player at `at`. */
const load = (record: Partial<PupStory>, at: { x: number; z: number }) => {
  Object.assign(s, { missions: { pup: { ...FRESH, ...record } }, missionHere: null });
  stand(at);
  run.reset();
};
/** A quarter of a second, as missions.ts drives it. */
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

it('a rider of the Isleback finds nothing of the trail far under them, and its wind leaves them on their feet', () => {
  const placed: string[] = [], pushed: unknown[] = [], UP = 170;
  const game = Object.assign(s, { pup: null, spawnMob: (_x: number, _z: number, type: string) => { placed.push(type); return 1; }, playerRigidBodyRef: { current: { applyImpulse: (v: unknown) => { pushed.push(v); } } } });
  load({ heard: true }, HEARTH);
  for (const p of [site, ...site.points.slice(1)]) { stand(p, UP); quarter(); quarter(); }
  expect([run.record().seen, run.record().found, run.record().way, placed]).toEqual([false, false, 0, []]);
  const windy = (y: number) => {
    pushed.length = 0;
    const n = LEGS.indexOf('wind'), [a, b] = [site.points[n - 1]!, site.points[n]!];
    load({ heard: true, seen: true, way: n - 1 }, HEARTH);
    stand({ x: a.x + (b.x - a.x) * 0.42, z: a.z + (b.z - a.z) * 0.42 }, y);
    for (let i = 0; i < 30; i++) quarter();
    return pushed.length > 0;
  };
  expect([windy(Y + 0.9), windy(UP)]).toEqual([true, false]);
  Object.assign(game, { spawnMob: undefined, playerRigidBodyRef: undefined, pup: newPup() });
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

  // One at the Hearth, and one who is not.
  const HOST = { id: 0, self: false, x: 3, y: Y, z: 6, alive: true }, OUT = { id: 1, self: false, x: 210, y: Y, z: 40, alive: true };
  const minutes = (m: number) => { for (let i = 0; i < m * 240; i++) quarter(); };

  it('a host at the Hearth does not end it in the moments the winner\'s page takes to come back, and does once they have gone', () => {
    setFriends([OUT]);
    load({ pet: true }, HEARTH);
    minutes(0.1);
    setFriends([]);
    minutes(0.75);
    setFriends([OUT]);
    minutes(5);
    expect(run.record().done, 'the winner is still out there with the pup').toBe(false);
    setFriends([]);
    minutes(2);
    expect(run.record().done).toBe(true);
  });

  it('with the winner gone for the day, it ends for the others once all of them have been home for a while', () => {
    setFriends([HOST]);
    load({ pet: true }, HEARTH);
    minutes(0.75);
    setFriends([OUT]); quarter(); // one of them goes to look for the winner
    setFriends([HOST]);
    minutes(1);
    expect(run.record().done).toBe(false);
    minutes(1);
    expect(run.record().done).toBe(true);
  });

  describe('for a friend in another\'s world', () => {
    const kept = new Map<string, string>(), asked: string[] = [];
    let xp = 0;
    beforeEach(() => {
      vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); } });
      kept.clear(); asked.length = 0; xp = 0;
      setNetRole('guest', (_name, args) => { asked.push((args as { event: string }).event); return true; });
      setFriends([HOST, { ...HOST, id: 2, x: 9 }], 1);
      Object.assign(s, { grantXP: (n: number) => { xp += n; } });
    });
    afterEach(() => { setNetRole('solo'); vi.unstubAllGlobals(); });
    /** The leader has answered: the record as every friend's page has it. */
    const answered = (record: Partial<PupStory>) => { s.missions = { pup: { ...FRESH, ...record } }; run.changed(); };

    it('who won the pup and is stood by the Hearth again by a new page, it is theirs to end, and pays them', () => {
      load({ pet: true }, site.points[LAST]);
      quarter();
      load({ pet: true }, HEARTH); // the page anew: a friend arrives beside the host
      quarter();
      expect(asked).toContain('home');
      answered({ pet: true, done: true });
      minutes(0.2);
      expect(xp).toBe(REWARD.home.xp);
    });

    it('who won the pup and comes back once it has ended is paid then, once; who had no part in it is not', () => {
      load({ pet: true, done: true }, HEARTH);
      quarter();
      expect(xp).toBe(0);
      load({ pet: true }, site.points[LAST]);
      quarter();
      for (let page = 0; page < 2; page++) { load({ pet: true, done: true }, HEARTH); quarter(); quarter(); }
      expect(xp).toBe(REWARD.home.xp);
    });
  });

  it('the road says so too, wherever the player is, and not to look for who howls', () => {
    const done = { heard: true, done: true }, ring = { ring: { bell: true, mirror: true } };
    const line = (pup: object) => roadLine({ questSpine: { index: 3 }, hearthLit: true, isDay: true, missions: { bell: done, mirror: done, mend: ring, pup } } as never);
    expect([line({ seen: true }), line({ seen: true, pet: true })]).toEqual(['road.pup', 'road.pup.home']);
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
