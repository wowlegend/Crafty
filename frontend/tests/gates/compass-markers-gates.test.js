import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { markersNow, CARDINALS, SIEGE_SLOTS } from '../../src/ui/compassMarkers.js';
import { HEARTH_BRAZIER } from '../../src/world/homeAnchor.js';
import { bearingTo } from '../../src/ui/compassLayout.js';
import { GameMethods } from '../../src/GameMethods.ts';
import { blightHeartSite } from '../../src/world/blightHeart.js';
import { ecs } from '../../src/ecs/world.js';
import { makeNpcEntity, HUB_NPCS } from '../../src/world/npcSpawn.js';
import { PIECES } from '../../src/game/story.ts';
import { TOLD } from '../_support/told.ts';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { setFriends } from '../../src/net/players.ts';
import { COLOURS } from '../../src/net/names.ts';

/**
 * What the compass shows, driven through the real marker builder (src/ui/compassMarkers.js) against the real ECS, the
 * real landmark and Blight Heart sites and the real dictionaries: a place is its icon, and only the one followed
 * (src/ui/following.js) says how far.
 *
 * NOT CHECKED HERE: where a marker lands on the strip (src/ui/compassLayout.test.js).
 */
const byId = (list) => Object.fromEntries(list.map((m) => [m.id, m]));
const fresh = () => ({});
const NO_PROPS = { bossActive: false, chests: [], openedChestIds: new Set() };
const done = Object.fromEntries(PIECES.map((id) => [id, { done: true }])), ring = Object.fromEntries(PIECES.map((id) => [id, true]));
/** Five pieces mended and the dragon next; and everything done. */
const TO_DRAGON = { questSpine: { index: 3 }, missions: { ...done, giant: {}, mend: { ring } } };
const added = [];

beforeEach(() => useGameStore.setState({ locale: 'en' }));
afterEach(() => { while (added.length) ecs.remove(added.pop()); useGameStore.setState({ locale: 'en' }); });

describe('the compass markers', () => {
  it('the eight letters, HOME, the nearest shrine and the Blight Heart; only the place followed says how far', () => {
    const pp = { x: 30, y: 50, z: 40 }, bh = blightHeartSite(), far = Math.round(Math.hypot(bh.x - pp.x, bh.z - pp.z));
    const list = markersNow(TO_DRAGON, pp, NO_PROPS, fresh());
    const m = byId(list);
    expect(CARDINALS.every(([key]) => m[`cardinal:${key}`]), 'a cardinal is missing').toBe(true);
    expect(m['cardinal:compass.n'].text).toBe('N');
    expect(m.home.bearing).toBeCloseTo(bearingTo(0, 0, 30, 40), 9);
    expect([m.blight.followed, m.blight.text]).toEqual([true, `${far}m`]);
    expect(m.blight.bearing).toBeCloseTo(bearingTo(bh.x, bh.z, 30, 40), 9);
    expect(m.shrine, 'a shrine near, and no mark for it').toBeTruthy();
    expect(list.filter((x) => x.kind !== 'cardinal' && x.text).map((x) => x.id), 'more than one place says how far').toEqual(['blight']);
    expect(m.boss, 'a boss marker with no boss up').toBeUndefined();
    useGameStore.setState({ locale: 'zh-CN' });
    const zh = byId(markersNow(TO_DRAGON, pp, NO_PROPS, fresh()));
    expect([zh.blight.text, zh['cardinal:compass.n'].text]).toEqual([`${far}米`, '北']);
  });

  it('friends further off than a few steps, by name, colour and distance, the nearest first; none that is out of the player\'s sight by choice', () => {
    const pp = { x: 30, y: 50, z: 40 }, f = (id, x, z, more = {}) => ({ id, self: false, alive: true, y: 50, x: pp.x + x, z: pp.z + z, colour: id, name: [0, id], ...more });
    setFriends([f(1, 0, 90), f(2, 3, 4), f(3, -40, 0), f(4, 20, 0, { hidden: true })]);
    const mates = markersNow({ ...TO_DRAGON, locale: 'en' }, pp, NO_PROPS, fresh()).filter((m) => m.kind === 'mate');
    expect(mates.map((m) => [m.id, m.text, m.who])).toEqual([['mate:0', 'Hare 40m', COLOURS[3]], ['mate:1', 'Otter 90m', COLOURS[1]]]);
    expect(mates[1].bearing, 'behind one who looks north').toBeCloseTo(Math.PI, 6);
    setFriends([]);
    expect(markersNow(TO_DRAGON, pp, NO_PROPS, fresh()).some((m) => m.kind === 'mate')).toBe(false);
  });

  it('a star that fell tonight, and how far off it lies, until the player stands by it', () => {
    const was = GameMethods.mission, star = { x: 30, z: 240 };
    GameMethods.mission = { mark: () => null, caves: { mouth: () => null }, secrets: { stars: { lying: () => star } } };
    try {
      const m = byId(markersNow(TO_DRAGON, { x: 30, y: 50, z: 40 }, NO_PROPS, fresh())).star;
      expect([m.text, m.followed]).toEqual(['200m', false]);
      expect(byId(markersNow(TO_DRAGON, { x: 30, y: 50, z: 238 }, NO_PROPS, fresh())).star).toBeUndefined();
    } finally { GameMethods.mission = was; }
  });

  it('with the story told, a shrine once lit gives its marker to the next dark one, with no wait', () => {
    const pp = { x: 40, y: 50, z: -80 }, cache = fresh();
    const metres = (litShrines) => byId(markersNow({ ...TOLD, litShrines }, pp, NO_PROPS, cache)).shrine.text;
    expect(metres([])).toBe('24m');
    expect(metres(['2_-7'])).toBe('64m');
  });

  it('before the first night is behind them a new player is shown the road and nothing beside it', () => {
    const chests = [{ id: 'a', position: [0, 50, -20] }];
    const m = markersNow({ questSpine: { index: 2 }, hearthLit: true }, { x: 30, y: 50, z: 0 }, { ...NO_PROPS, chests }, fresh()).filter((x) => x.kind !== 'cardinal');
    expect(m.map((x) => [x.id, x.followed])).toEqual([['home', true]]);
  });

  it('standing on the Hearth hides HOME; a live boss is marked', () => {
    const m = byId(markersNow({ getBossPosition: () => [100, 60, 0] }, { x: 2, y: 50, z: 2 }, { ...NO_PROPS, bossActive: true }, fresh()));
    expect(m.home, 'HOME shown while standing on it').toBeUndefined();
    expect(m.boss.bearing).toBeCloseTo(bearingTo(100, 0, 2, 2), 9);
  });

  it('a villager is marked only while the story sends the player to them, and only alive', () => {
    const mara = makeNpcEntity(HUB_NPCS.find((n) => n.role === 'smith'), 99101, 50);
    mara.position.set(10, 50, 0);
    added.push(ecs.add(mara));
    const pp = { x: 0, y: 50, z: 30 };
    const at = (state) => markersNow(state, pp, NO_PROPS, fresh()).filter((x) => x.kind === 'npc').map((x) => x.text);
    expect(at({ questSpine: { index: 2 } }), 'a villager is marked with no story sending anyone').toEqual([]);
    expect(at({ questSpine: { index: 1 } })).toEqual(['32m']);
    mara.health = 0;
    expect(at({ questSpine: { index: 1 } }), 'a dead villager is marked').toEqual([]);
  });

  it('unopened chests within 80 m are marked; an opened or a far one is not', () => {
    const chests = [{ id: 'a', position: [0, 50, -20] }, { id: 'b', position: [0, 50, -30] }, { id: 'c', position: [0, 50, -300] }];
    const list = markersNow(TO_DRAGON, { x: 0, y: 50, z: 0 }, { bossActive: false, chests, openedChestIds: new Set(['b']) }, fresh());
    expect(list.filter((x) => x.kind === 'chest').map((x) => x.bearing)).toEqual([bearingTo(0, -20, 0, 0)]);
  });

  it("the siege: one marker on each of the store's bearings, read as directions; none without a siege", () => {
    const pp = { x: 40, y: 50, z: -10 };
    const siege = { night: 1, bearings: [0, Math.PI / 2] };
    const list = markersNow({ siege, hearthLit: true }, pp, NO_PROPS, fresh()).filter((x) => x.kind === 'siege');
    expect(list.map((x) => [x.id, x.bearing])).toEqual([['siege:0', 0], ['siege:1', Math.PI / 2]]);
    expect(markersNow({ siege: null }, pp, NO_PROPS, fresh()).some((x) => x.kind === 'siege'), 'a siege marker with no siege').toBe(false);
    const many = { bearings: Array.from({ length: SIEGE_SLOTS + 2 }, (_, i) => i) };
    expect(markersNow({ siege: many }, pp, NO_PROPS, fresh()).filter((x) => x.kind === 'siege')).toHaveLength(SIEGE_SLOTS);
  });

  it('a cold Hearth is marked at its brazier in place of HOME; a lit one is not', () => {
    const pp = { x: 30, y: 50, z: 40 };
    const cold = byId(markersNow({ hearthLit: false }, pp, NO_PROPS, fresh()));
    expect(cold.home, 'HOME shown beside the cold Hearth').toBeUndefined();
    expect(cold.hearth.bearing).toBeCloseTo(bearingTo(HEARTH_BRAZIER.x, HEARTH_BRAZIER.z, 30, 40), 9);
    const lit = byId(markersNow({ hearthLit: true }, pp, NO_PROPS, fresh()));
    expect(lit.hearth, 'a lit Hearth is marked').toBeUndefined();
    expect(lit.home).toBeTruthy();
  });
});
