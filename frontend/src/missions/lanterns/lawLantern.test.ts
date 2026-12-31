import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { story } from '../../game/road.ts';
import type { GameState } from '../../store/gameState.ts';
import { useGameStore } from '../../store/useGameStore.tsx';
import { LANDS } from '../../world/law.ts';
import { LAW_POST, makeLawLantern, RIDE_MS } from './lawLantern.ts';

const went = vi.hoisted(() => ({ to: [] as unknown[], says: null as string | null, room: true, friends: false, at: { x: 0, y: 11, z: 0 } }));
vi.mock('../../game/worldSwitch.ts', () => ({ goToWorld: (note: unknown) => { went.to.push(note); return went.says; } }));
vi.mock('../../night/landVisit.ts', () => ({ roomFor: () => went.room }));
vi.mock('../../net/players.ts', () => ({ me: () => went.at }));
vi.mock('../../net/role.ts', () => ({ inSession: () => went.friends, net: { home: () => 'home' } }));
vi.mock('../../pets/ride.ts', () => ({ dismount() {}, riding: () => false }));

vi.mock('../../utils/turns.ts', () => ({ landLaid: () => true }));
vi.mock('../../world/beyondTrees.ts', () => ({ farWoods: { stand: true } }));
const up = vi.hoisted(() => ({ now: true }));
vi.mock('../../input/inputLive.js', () => ({ gameIsUp: () => up.now, blockingSurfaceUp: () => false }));
let now = 0, s: Record<string, unknown>;
const lantern = () => makeLawLantern({ now: () => now, getState: () => s as unknown as GameState, setState: (o) => { Object.assign(s, o); } } as Parameters<typeof makeLawLantern>[0]);
const flies = (l: ReturnType<typeof lantern>, ms: number) => { for (let t = 0; t < ms; t += 250) { now += 250; l.carry({ x: 0, y: 50 - t / 200, z: 0 }); l.tick(); } };

beforeEach(() => {
  now = 0; Object.assign(went, { to: [], says: null, room: true, friends: false, at: { x: LAW_POST.x, y: 11, z: LAW_POST.z + 1 } });
  s = { _sessionWorldId: 'home', questSpine: { index: 3 }, isAlive: true, travelGear: {}, coins: 0, level: 5, runeBook: { runes: {}, owed: [] }, worldSeed: 5, getMobFloor: () => 10, addNotification: vi.fn(), playSpatialSound() {}, grantXP() {}, addCoins(n: number) { s.coins = Number(s.coins) + n; } };
});
afterEach(() => { story.away = null; story.flown = false; });

describe('the pale lantern', () => {
  it('goes once, however long the page takes to go', () => {
    const l = lantern(), law = l.next();
    expect([l.offer(), l.use()]).toEqual([`act.law.${law}`, true]);
    flies(l, RIDE_MS + 5000);
    expect(went.to).toEqual([{ world: 'home', on: true, law }]);
  });
  it('is turned by a blow to each land in its turn, and shows one they have not seen first', () => {
    const l = lantern(), first = l.next(), saw = LANDS.map(() => { const n = l.next(); l.swing({ x: LAW_POST.x, y: 11, z: LAW_POST.z + 1.5 }, { x: 0, y: 0, z: -1 }); return n; });
    expect(new Set(saw).size).toBe(LANDS.length);
    s.travelGear = { lands: [first] };
    expect(lantern().next()).not.toBe(first);
  });
  it('flies home from a land, and struck there, on to each of the others', () => {
    story.away = 'winter';
    const l = lantern(), saw = LANDS.map(() => { const n = l.next(); l.swing({ x: LAW_POST.x, y: 11, z: LAW_POST.z + 1.5 }, { x: 0, y: 0, z: -1 }); return n; });
    expect([saw[0], new Set(saw).size, saw.includes('winter'), l.next()]).toEqual([null, LANDS.length, false, null]);
  });
  it('lets them down again, and says why, with no room for the land or friends come meanwhile', () => {
    for (const [what, says] of [['room', 'save.failed'], ['friends', 'lawland.friends']] as const) {
      const l = lantern();
      l.use(); went[what] = what === 'friends';
      flies(l, RIDE_MS + 600);
      expect([went.to.length, l.ride()?.up, (s.addNotification as ReturnType<typeof vi.fn>).mock.lastCall?.[0]]).toEqual([0, false, says]);
      went.room = true; went.friends = false;
    }
  });
  it('is not there for whoever is in a fight for the fire, a first night or a world of others', () => {
    for (const no of [{ questSpine: { index: 0 } }, { siege: {} }, { coach: 'x' }, { _sessionWorldId: null }]) { const was = s; s = { ...s, ...no }; expect(lantern().offer()).toBeNull(); s = was; }
    went.friends = true; expect(lantern().offer()).toBeNull();
  });
  it('pays for a land once, when they stand in it, and a rune for the twelfth', () => {
    story.away = 'winter';
    const l = lantern(); l.tick(); l.tick();
    expect([s.coins, s.travelGear, (s.missionCard as { text: string }).text]).toEqual([150, { lands: ['winter'] }, 'lawland.first']);
    lantern().tick();
    expect([s.coins, (s.missionCard as { text: string }).text]).toEqual([150, 'lawland.again']);
    s.travelGear = { lands: LANDS.filter((x) => x !== 'winter') };
    lantern().tick();
    expect([s.coins, (s.missionCard as { text: string }).text]).toEqual([300, 'lawland.all']);
    expect(l.offer()).toBe('act.lanterns.home');
  });
  it('shows a land from high up the first time they come down into it, once they look at the game', () => {
    const body = { translation: () => ({ x: LAW_POST.x, y: 11, z: LAW_POST.z }), setTranslation: vi.fn(), setLinvel: vi.fn(), setNextKinematicTranslation: vi.fn() }, shot = () => useGameStore.getState().missionShot;
    for (const [seen, films] of [[[], true], [['winter'], false]] as const) {
      story.away = 'winter'; story.flown = true; Object.assign(s, { playerRigidBodyRef: { current: body }, isSpawnChunkLoaded: true, gameStarted: true, travelGear: { lands: seen } });
      const l = lantern(); up.now = false;
      l.frame(); l.tick(); expect(shot()).toBeNull();
      up.now = true; l.tick(); expect([!!shot(), l.closed()], 'the light is about them until the land is there').toEqual([false, films ? 1 : 0]);
      expect(l.carry({ x: 0, y: 43, z: 0 })!.y).toBe(films ? 0 : -5.5);
      now += 1000; l.tick(); expect(!!shot()).toBe(films);
      l.tick(); useGameStore.setState({ missionShot: null });
    }
  });
});
