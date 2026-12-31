// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SITES, twoFriends } from '../_support/friendsInMissions.js';
import { SHAFT } from '../../src/missions/mirror/plan.js';
import { ROOMS } from '../../src/missions/tower/plan.ts';
import { payOf, waveOf } from '../../src/missions/rift/rules.ts';
import { homeSave, joinedSave, readWorldPart, worldPart } from '../../src/net/guestSave.ts';
import { buildSaveData } from '../../src/game/saveSchema.ts';

/** A friend in a mission of a world whose own player is somewhere else, or beside them. */
const TOLLED = { bell: { tide: 0, heard: true, seen: true, low: true, power: true, tolled: true } };
const COURT = { mirror: { heard: true, seen: true, first: true, hand: true, power: true, court: true } };
const HALL = [SITES.bell.x, SITES.bell.floor + 1.6, -20];
const YARD = [SITES.mirror.x + 3, SITES.mirror.floor + 1.6, -18];

let g;
beforeEach(async () => { g = await twoFriends(); }, 60000);
afterEach(() => g.stop());

describe('a guardian with the host at home', () => {
  it.each([['bell', TOLLED, HALL], ['mirror', COURT, YARD]])('the %s wakes one, and only one', (id, story, at) => {
    g.host.store.setState({ missions: story });
    g.guest.stand(...at);
    g.run(20000);
    expect(g.guest.living(id)).toHaveLength(1);
    expect(g.host.living(id)).toHaveLength(1);
    expect(g.guest.living(id)[0].remote).toBeUndefined();
  });

  it('the friend\'s Toll cracks the Warden, and their kill opens the gate and pays them both', () => {
    g.host.store.setState({ missions: TOLLED });
    g.guest.stand(...HALL);
    g.run(9000); // the water leaves first
    const [e] = g.guest.living('bell');
    expect(e.crusted).toBe(true);
    g.guest.stand(e.position.x + 3, e.position.y + 1, e.position.z);
    g.run(300);
    g.guest.run('bell').toll(g.guest.camera.position);
    g.run(600);
    expect(e.crusted).toBe(false);
    expect(e.staggerUntil).toBeGreaterThan(g.guest.now());
    for (let dealt = 0; dealt < e.maxHealth; dealt += 5000) g.guest.GameMethods.damageMob(e.id, 5000, 'physical', 'player');
    g.run(600);
    for (const b of [g.host, g.guest]) expect(b.store.getState().missions.bell.warden).toBe(true);
    expect(g.guest.got.xp).toBeGreaterThan(0);
    expect(g.host.got.xp).toBe(g.guest.got.xp);
    expect(g.host.said).toContain('mission.byFriend');
    expect(g.guest.said).not.toContain('mission.byFriend');
  });

  it('the friend\'s light tears the Gloam\'s dark, and it closes again', () => {
    g.host.store.setState({ missions: COURT });
    g.guest.stand(...YARD);
    g.run(6000);
    expect(g.guest.store.getState().missionShot, 'its waking is still being filmed').toBeNull();
    const [e] = g.guest.living('mirror');
    expect(e).toMatchObject({ keeper: true, crusted: true, nameKey: 'rematch.mirror' });
    const shrine = g.guest.run('mirror'), eye = shrine.world({ x: SHAFT.at.x, h: 1.6, z: SHAFT.at.z });
    g.guest.stand(eye.x, eye.y, eye.z);
    const dx = e.position.x - eye.x, dy = e.position.y + 0.6 - eye.y, dz = e.position.z - eye.z, d = Math.hypot(dx, dy, dz);
    g.run(1100, () => shrine.frame(0.016, null, { x: dx / d, y: dy / d, z: dz / d }));
    expect(e.crusted).toBe(false);
    g.run(6000);
    expect(e.crusted).toBe(true);
  });
});

describe('the kneeling knight, with the host at home', () => {
  it('gets up for a friend who bows, and gives a rune to whoever beat him', async () => {
    const { statuesNear } = await import('../../src/missions/secrets/statues.ts'), { fromStatue } = await import('../../src/missions/secrets/kind.ts');
    const s = statuesNear({ x: 0, z: 0 }, 900, ['guardian'])[0], at = fromStatue(s, { x: 0, z: 11 }), { secrets } = g.guest.GameMethods.mission;
    g.host.store.setState({ getMobGroundLevel: () => null });
    g.guest.stand(at.x, s.y + 1.6, at.z);
    g.run(1500);
    expect(secrets.use()).toBe(true);
    g.run(1000);
    const e = secrets.knight.foe(s);
    expect(e).toMatchObject({ type: 'sworn', nameKey: 'mission.knight.name' });
    expect(g.host.living('knight')).toHaveLength(1);
    g.guest.GameMethods.damageMob(e.id, 5000, 'physical', 'player');
    g.run(9000);
    expect(g.host.store.getState().missions.secrets[s.key]).toBe(4);
    expect(g.guest.store.getState().runeBook.owed).toHaveLength(1);
  });
});

describe('a cave, with the host at home', () => {
  it('has one sleeper for both, who wakes at a friend\'s feet, and pays whoever was there', async () => {
    const { cavesNear } = await import('../../src/world/caves/where.ts'), { GUARD, postOf, prizeOf } = await import('../../src/missions/caves/caves.ts'), { WON } = await import('../../src/missions/caves/record.ts'), { climateNoise } = await import('../../src/world/climate.ts');
    const c = cavesNear(climateNoise(), 0, 0, 400).find((k) => k.id === 'home0'), post = postOf(c), way = c.nodes[c.hall - 2], ore = c.veins.find((v) => v.heart).ore;
    g.guest.stand(way.x, way.y + 1.6, way.z);
    g.run(2000);
    expect(g.host.living('caves')).toHaveLength(1);
    const [e] = g.guest.living('caves');
    expect(e).toMatchObject({ type: 'oreheart', missionSleeps: true, passive: true, nameKey: `mission.cave.${ore}` });
    expect(Math.hypot(e.position.x - post.x, e.position.z - post.z)).toBeLessThan(0.6);
    g.guest.stand(post.x + 3.5, post.y + 1.6, post.z);
    g.run(1000);
    expect(e).toMatchObject({ missionSleeps: false, passive: false });
    expect(e.staggerUntil - g.guest.now(), 'it strikes before it stands').toBeGreaterThan(GUARD.wakeMs - 1600);
    expect(g.host.living('caves')[0].missionSleeps).toBe(false);
    g.guest.GameMethods.damageMob(e.id, 50000, 'physical', 'player');
    g.run(1500);
    for (const b of [g.host, g.guest]) expect(b.store.getState().missions.caves[c.id]).toBe(WON);
    const prize = prizeOf(c.tier, ore);
    expect(g.guest.got.coins).toBe(prize.coins);
    expect(g.host.got.coins ?? 0, 'the host was at home').toBe(0);
    g.run(4000);
    expect(g.guest.living('caves'), 'another came in its place').toHaveLength(0);
  });
});

describe('the stands at home, with the host away', () => {
  it('bring a statue home for a friend who is there, once, for both', async () => {
    const { statuesNear } = await import('../../src/missions/secrets/statues.ts'), { HOME_RING } = await import('../../src/world/hubLayout.ts');
    const owl = statuesNear({ x: 0, z: 0 }, 1500, ['owl'])[0], { stands } = g.guest.GameMethods.mission.secrets;
    g.host.stand(400, 60, 400);
    g.guest.stand(HOME_RING.x, HOME_RING.y + 1, HOME_RING.z + 8);
    g.host.store.setState({ missions: { secrets: { [owl.key]: 4 } } });
    g.run(4000);
    expect(g.host.store.getState().missions.stands).toEqual({ owl: true });
    expect([stands.up('owl'), stands.age('owl') < 1e6, stands.age('king')]).toEqual([true, true, -1]);
  });
});

describe('a mission\'s story', () => {
  it('is the host\'s too when a friend ends it without them: paid once, wherever they are', () => {
    const won = { bell: { ...TOLLED.bell, warden: true } };
    g.host.store.setState({ missions: won });
    g.guest.stand(...HALL);
    g.run(600);
    g.guest.run('bell').ask('treasure');
    g.run(600);
    for (const b of [g.host, g.guest]) {
      expect(b.store.getState().missions.bell.done).toBe(true);
      expect(b.got).toMatchObject({ coins: 150, items: ['Iron Sword'] });
    }
    g.host.stand(...HALL);
    g.run(1000);
    expect(g.host.got.coins).toBe(150);
  });

  it('pays nobody for a world that is loaded with it done', () => {
    g.host.store.setState({ missions: { bell: { done: true } } });
    g.run(600);
    expect([g.host.got.coins, g.guest.got.coins]).toEqual([0, 0]);
  });

  it('that a friend goes through with a power from home gives the host all it proves', () => {
    g.guest.stand(...YARD);
    g.run(600);
    g.guest.run('mirror').ask('lit', 'court');
    g.run(300);
    expect(g.host.store.getState().missions.mirror).toMatchObject({ court: true, power: true });
    expect(g.host.hasPower('mirror')).toBe(true);
  });

  it('is moved by a friend who is there, and by no word from one who is not or of what only the leader sees', () => {
    const ask = (id, event, arg = null) => { g.guest.role.act(`missions.${id}`, { event, arg }); g.run(200); };
    const story = (id) => g.host.store.getState().missions?.[id] ?? {};
    for (const [event, arg] of [['ring', 'low'], ['power'], ['toll'], ['warden'], ['treasure']]) ask('bell', event, arg);
    for (const event of ['lit', 'power', 'keeper', 'treasure']) ask('mirror', event, 'first');
    expect([story('bell'), story('mirror')]).toEqual([{}, {}]);
    g.guest.stand(...HALL);
    g.run(600);
    ask('bell', 'power');
    ask('bell', 'toll');
    ask('bell', 'warden');
    expect(story('bell')).toMatchObject({ power: true, tolled: true, warden: false });
  });
});

describe('a friend\'s powers, far from the host', () => {
  it('the Toll and the sunstone strike what stands round the friend, as the friend\'s own blows', () => {
    g.host.mob('zombie', 7, 3, 0);
    g.guest.stand(250, 31, 250);
    const near = g.guest.mob('zombie', 1000007, 252, 250);
    g.run(1000);
    g.guest.run('bell').toll(g.guest.camera.position);
    expect(near.health).toBeLessThan(near.maxHealth);
    expect(near.staggerUntil).toBeGreaterThan(g.guest.now());
    expect(g.guest.struck).toMatchObject([{ id: near.id, source: 'player' }]);
    g.run(600);
    expect(g.host.struck).toEqual([]);
  });

  it('beside the host, a friend\'s Toll is the friend\'s blow on the host\'s mob, and no blow of the host\'s', () => {
    const e = g.host.mob('zombie', 8, 3, 0);
    g.guest.stand(4, 31, 0);
    g.run(1000);
    g.guest.run('bell').toll(g.guest.camera.position);
    g.run(400);
    expect(g.host.struck).toMatchObject([{ id: 8, source: 'friend' }]);
    expect(e.health).toBe(e.maxHealth - g.host.struck[0].d);
    expect(e.staggerUntil).toBeGreaterThan(g.host.now());
  });
});

describe('a power', () => {
  const save = (b) => JSON.parse(JSON.stringify(buildSaveData(b.store.getState(), { position: { x: 0, y: 40, z: 0 } })));
  const load = (b, data) => b.store.getState().loadWorldData(data);

  it('won in a friend\'s world goes home with whoever won it', () => {
    const home = save(g.guest);
    g.host.store.setState({ missions: { mirror: { ...COURT.mirror, keeper: true } } });
    g.guest.stand(...YARD);
    g.run(600);
    expect(g.guest.hasPower('glider')).toBe(false);
    g.guest.run('mirror').ask('treasure');
    g.run(600);
    load(g.guest, homeSave(home, save(g.guest)));
    expect(g.guest.store.getState().missions).toEqual({});
    expect(['glider', 'sunstone', 'toll'].map((name) => g.guest.hasPower(name))).toEqual([true, true, false]);
  });

  it('won at home is there in a friend\'s world, from a save of before powers had a record too', () => {
    const home = save(g.guest);
    home.game_state.missions = { bell: { power: true, tolled: true, warden: true, done: true }, mirror: { power: true } };
    const world = readWorldPart(worldPart(save(g.host)), ['missions']);
    load(g.guest, joinedSave(home, world, { x: 0, y: 40, z: 0 }));
    expect(g.guest.store.getState().missions).toEqual({});
    expect(['toll', 'mirror', 'glider'].map((name) => g.guest.hasPower(name))).toEqual([true, true, false]);
  });
});

describe('the Upside-Down Tower with the host at home', () => {
  it('its turn throws the tortoise over on the friend\'s screen, awake and open', () => {
    const story = { heard: true, seen: true, turned: true, library: true, works: true, hall: true, stone: { ix: 3, iz: 3 }, turns: 0, from: 'up' };
    g.host.store.setState({ missions: { tower: story } });
    const tower = g.guest.run('tower');
    const stand = (copy, x, z) => { const w = tower.place(copy, { x, z, n: (ROOMS.hall.n[0] + ROOMS.hall.n[1]) / 2 }); g.guest.stand(w.x, w.y, w.z); };
    stand('down', 2, 3);
    g.run(4000);
    const [e] = g.guest.living('tower');
    expect(e).toMatchObject({ keeper: true, crusted: true });
    expect(e.remote).toBeUndefined();
    const before = tower.world({ x: 0, h: 0, z: 0 }).y, was = e.position.y - before;
    g.guest.role.act('missions.tower.turn', { from: 'down' });
    stand('up', 2, 3);
    g.run(1200);
    expect(Math.abs(e.position.y - before - was)).toBeGreaterThan(5);
    expect(e).toMatchObject({ crusted: false, missionAsleep: false });
    expect(e.staggerUntil).toBeGreaterThan(g.guest.now());
    // It is as hurt when they come back to it as it was when they left.
    g.guest.GameMethods.damageMob(e.id, 200, 'physical', 'player');
    const { health } = e;
    g.run(600);
    g.guest.stand(tower.site().x, tower.site().y + 1.6, tower.site().z + 60);
    g.run(1500);
    expect(g.host.living('tower')).toHaveLength(0);
    stand('up', 2, 3);
    g.run(1500);
    expect(g.guest.living('tower').map((k) => k.health)).toEqual([health]);
  });
});

describe('the Ember Rift with the host at home', () => {
  it('sends a friend its waves one at a time, pays the friend for each, and calls nobody up there who is not', () => {
    const run = () => g.host.store.getState().missions?.rift?.run ?? null;
    g.guest.role.act('missions.rift.wake');
    g.run(300);
    expect(run()).toBe(null);
    const rift = g.guest.run('rift');
    g.guest.stand(SITES.rift.x, SITES.rift.floor + 1.6, 12);
    g.run(1000);
    expect(rift.use()).toBe(true);
    g.run(15000);
    expect(run()).toMatchObject({ wave: 1, phase: 'fight' });
    const wave = g.guest.living('rift');
    expect(wave.length).toBe(waveOf(1).foes.length);
    expect(g.host.living('rift')).toHaveLength(wave.length);
    for (const e of wave) g.guest.GameMethods.damageMob(e.id, 5000, 'physical', 'player');
    g.run(1000);
    expect(run()).toMatchObject({ wave: 1, phase: 'rest' });
    expect(g.guest.got.coins).toBe(payOf(1, true).coins);
    expect(g.host.got.coins).toBe(0);
    const [stone] = rift.offers();
    g.guest.stand(stone.x, SITES.rift.floor + 1.6, stone.z);
    g.run(200);
    expect(rift.use()).toBe(true);
    g.run(15000);
    expect(run()).toMatchObject({ wave: 2, phase: 'fight' });
    expect(g.guest.living('rift')).toHaveLength(waveOf(2).foes.length);
  });

  it('counts the same number left on both their screens, those still to come among them', () => {
    for (const [b, z] of [[g.host, 8], [g.guest, 12]]) b.stand(SITES.rift.x, SITES.rift.floor + 1.6, z);
    g.run(1000);
    expect(g.guest.run('rift').use()).toBe(true);
    g.run(1000);
    g.host.store.setState({ missions: { rift: { heard: true, seen: true, best: 5, run: { id: 7, wave: 6, phase: 'fight' } } } });
    g.run(400);
    const left = () => [g.host, g.guest].map((b) => b.run('rift').view()?.left), all = waveOf(6, 2).foes.length;
    const seen = [left()];
    for (let i = 0; i < 6; i++) { g.run(1500); seen.push(left()); }
    expect(seen).toEqual(seen.map(() => [all, all]));
    expect(g.guest.living('rift').length).toBeLessThan(all);
    for (const e of g.host.living('rift').slice(0, 3)) g.host.GameMethods.damageMob(e.id, 1e6, 'physical', 'player');
    g.run(1500);
    expect(left()).toEqual([all - 3, all - 3]);
  });

  it('leaves the compass and the sun alone for whoever only walks under it, once they have been up', () => {
    g.guest.stand(SITES.rift.x, SITES.rift.floor + 1.6, 12);
    g.host.store.setState({ isDay: true, missions: { bell: { heard: true }, rift: { heard: true, seen: true } } });
    const asked = () => { g.run(500); const { mission } = g.host.GameMethods, s = g.host.store.getState(); return [s.missionHere, mission.mark()?.key ?? null, mission.holdsDay()]; };
    g.host.stand(SITES.rift.x, SITES.rift.floor + 1.6, 0);
    expect(asked()).toEqual(['rift', null, true]);
    g.host.stand(SITES.rift.x, 40, 0);
    expect(asked()).toEqual(['rift', 'compass.bell', false]);
  });

  it('gives them both a weapon the world has once, when the friend wins it', () => {
    const fight = { heard: true, seen: true, best: 14, run: { id: 5, wave: 15, phase: 'fight' } };
    g.guest.stand(SITES.rift.x, SITES.rift.floor + 1.6, 12);
    g.run(1000);
    g.host.store.setState({ missions: { rift: fight } });
    g.run(500);
    g.host.store.setState({ missions: { rift: { ...fight, best: 15, run: { ...fight.run, phase: 'rest' } } } });
    g.run(500);
    for (const b of [g.host, g.guest]) expect([b.store.getState().crates.owed, b.got.items]).toEqual([['legendary'], ['Weapon Crate']]);
    expect([g.host.said.includes('mission.byFriend'), g.guest.said.includes('mission.byFriend')]).toEqual([true, false]);
  });
});
