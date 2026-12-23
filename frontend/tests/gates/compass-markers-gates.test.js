import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { markersNow, CARDINALS, SIEGE_SLOTS } from '../../src/ui/compassMarkers.js';
import { HEARTH_BRAZIER } from '../../src/world/homeAnchor.js';
import { bearingTo } from '../../src/ui/compassLayout.js';
import { nearestShrine } from '../../src/world/shrines.js';
import { blightHeartSite } from '../../src/world/blightHeart.js';
import { ecs } from '../../src/ecs/world.js';
import { makeNpcEntity, HUB_NPCS } from '../../src/world/npcSpawn.js';
import { useGameStore } from '../../src/store/useGameStore.jsx';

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
const added = [];

beforeEach(() => useGameStore.setState({ locale: 'en' }));
afterEach(() => { while (added.length) ecs.remove(added.pop()); useGameStore.setState({ locale: 'en' }); });

describe('the compass markers', () => {
  it('the eight letters, HOME, the nearest shrine and the Blight Heart; only the followed shrine says how far', () => {
    const pp = { x: 30, y: 50, z: 40 };
    const list = markersNow({}, pp, NO_PROPS, fresh());
    const m = byId(list);
    expect(CARDINALS.every(([key]) => m[`cardinal:${key}`]), 'a cardinal is missing').toBe(true);
    expect(m['cardinal:compass.n'].text).toBe('N');
    expect(m.home.bearing).toBeCloseTo(bearingTo(0, 0, 30, 40), 9);
    const s = nearestShrine(pp.x, pp.z);
    expect(s, 'SETUP: no shrine near the test position').toBeTruthy();
    expect([m.shrine.followed, m.shrine.text]).toEqual([true, `${Math.round(Math.hypot(s.worldX - pp.x, s.worldZ - pp.z))}m`]);
    expect(list.filter((x) => x.kind !== 'cardinal' && x.text).map((x) => x.id), 'more than one place says how far').toEqual(['shrine']);
    expect(m.blight.bearing).toBeCloseTo(bearingTo(blightHeartSite().x, blightHeartSite().z, 30, 40), 9);
    expect(m.boss, 'a boss marker with no boss up').toBeUndefined();
  });

  it('a shrine once lit gives its marker to the next dark one, with no wait', () => {
    const pp = { x: 40, y: 50, z: -80 }, cache = fresh();
    const metres = (state) => byId(markersNow(state, pp, NO_PROPS, cache)).shrine.text;
    expect(metres({ litShrines: [] })).toBe('24m');
    expect(metres({ litShrines: ['2_-7'] })).toBe('64m');
  });

  it('with a shrine reached the road is the Blight Heart, and in zh-CN it reads in Chinese', () => {
    useGameStore.setState({ locale: 'zh-CN' });
    const pp = { x: 30, y: 50, z: 40 };
    const m = byId(markersNow({ reachedShrines: ['1_1'] }, pp, NO_PROPS, fresh()));
    const bh = blightHeartSite();
    expect([m.blight.followed, m.shrine.text]).toEqual([true, '']);
    expect(m.blight.text).toBe(`${Math.round(Math.hypot(bh.x - pp.x, bh.z - pp.z))}米`);
    expect(m['cardinal:compass.n'].text).toBe('北');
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
    const to = (role) => ({ questSpine: {}, spineViews: { open: () => true, target: () => ({ villager: role }) } });
    const at = (state) => markersNow(state, pp, NO_PROPS, fresh()).filter((x) => x.kind === 'npc').map((x) => x.text);
    expect(at({}), 'a villager is marked with no story sending anyone').toEqual([]);
    expect(at(to('smith'))).toEqual(['32m']);
    mara.health = 0;
    expect(at(to('smith')), 'a dead villager is marked').toEqual([]);
  });

  it('unopened chests within 80 m are marked; an opened or a far one is not', () => {
    const chests = [{ id: 'a', position: [0, 50, -20] }, { id: 'b', position: [0, 50, -30] }, { id: 'c', position: [0, 50, -300] }];
    const list = markersNow({}, { x: 0, y: 50, z: 0 }, { bossActive: false, chests, openedChestIds: new Set(['b']) }, fresh());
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
