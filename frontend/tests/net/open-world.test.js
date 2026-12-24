// Strangers in a world a server leads (src/open/): what a page may say to it, and what it answers.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openWorld } from '../_support/openWorld.js';

let w;
beforeAll(async () => { w = await openWorld(['ann', 'bob']); }, 120_000);
afterAll(() => w?.end());

/** Ann alone with one monster she can be hurt by. */
async function faces(type, tag = {}) {
  const { ann, bob, server } = w;
  ann.go({ x: 60, z: 60 }); bob.go({ x: 95, z: 60 });
  await w.seconds(1);
  server.clear();
  const id = server.spawn(type, 62, 61, { isAggro: true, maxHealth: 400, health: 400, ...tag });
  await w.seconds(1.2);
  const hurt = [];
  ann.store.setState({ isPlayerInvincible: () => false, damagePlayer: (...a) => { hurt.push(a); } });
  expect(ann.mob(id), 'ann sees it').toBeTruthy();
  return { id, hurt };
}

it('a player goes by a name here that no friend was ever told', () => {
  const kept = w.ann.page.window.localStorage, { who } = JSON.parse(w.told(w.ann).heard[0]);
  expect(who).toMatch(/^[0-9a-f]{32}$/);
  expect([JSON.parse(kept.getItem('crafty.openSelf')).who, kept.getItem('crafty.friendWho')]).toEqual([who, null]);
});

describe('a monster and what is done to it', () => {
  it('is let go into the squad of whoever weakened it, and nobody meets it again', async () => {
    const { ann, bob, server } = w, { id, hurt } = await faces('zombie');
    ann.hit(id, 290);
    expect(ann.game.methods.GameMethods.captureMob(id), 'bound on her page').toBeTruthy(); // the blow is still on its way
    await w.seconds(1);
    hurt.length = 0;
    await w.seconds(4);
    expect({ server: server.mob(id), bob: bob.mob(id), blows: hurt.length, squad: ann.game.ecs.alliesQuery.entities.length }).toEqual({ server: undefined, bob: undefined, blows: 0, squad: 1 });
    for (const a of [...ann.game.ecs.alliesQuery.entities]) ann.game.ecs.ecs.remove(a);
  });

  it('breaks free, is seen and can be struck, when it is stronger than a snare takes', async () => {
    const { ann, server } = w, { id } = await faces('zombie');
    ann.page.notices.length = 0;
    ann.game.methods.GameMethods.captureMob(id);
    await w.seconds(1);
    expect({ squad: ann.game.ecs.alliesQuery.entities.length, seen: !!ann.mob(id), said: ann.page.notices }).toEqual({ squad: 0, seen: true, said: [['coop.brokeFree', 'info']] });
    const before = server.mob(id).health;
    ann.hit(id, 50);
    await w.seconds(0.5);
    expect(server.mob(id).health).toBeLessThan(before);
  });

  it('hangs in the air of a void and strikes nobody from there', async () => {
    const { ann, server } = w, { id, hurt } = await faces('zombie'), { lightUp } = ann.game.powers, { hanging } = ann.game.states;
    const mob = ann.mob(id), on = server.mob(id), ground = on.position.y;
    for (let i = 0; i < 3; i++) lightUp(mob, 'void', 'player', 4);
    hurt.length = 0;
    let high = 0;
    await w.seconds(2, () => { high = Math.max(high, on.position.y - ground); });
    expect({ hangs: hanging(mob, ann.game.clock.worldNow()), high: high > 1, blows: hurt.length }).toEqual({ hangs: true, high: true, blows: 0 });
    await w.seconds(3);
    expect(Math.abs(on.position.y - ground), 'and comes down').toBeLessThan(1.5);
  });
});

it('forty monsters alight under a stream of blows is no more than a page may say', async () => {
  const { ann, server } = w, { smoulder } = ann.game.states, { lightUp, world } = ann.game.powers, now = () => ann.game.clock.worldNow();
  ann.go({ x: 70, z: 70 });
  await w.seconds(1);
  server.clear();
  for (let i = 0; i < 40; i++) server.spawn('zombie', 70 + Math.cos(i) * (5 + i % 6), 70 + Math.sin(i) * (5 + i % 6), { isAggro: true, maxHealth: 5000, health: 5000 });
  await w.seconds(1.2);
  const { mobsQuery } = ann.game.ecs, alight = () => mobsQuery.entities.filter((e) => (e.burnUntil ?? 0) > now());
  // Her spells are told as often as they ever are.
  ann.game.methods.GameMethods.powers = { body: () => null, tells: () => ({ o: [70, 20, 70], a: [[1, 2, 3]] }), tellAgain() {}, shows() {}, forget() {}, bears: (n) => n };
  const said = w.told(ann), from = server.mobs().reduce((n, e) => n + e.health, 0);
  said.most = 0;

  let tick = 0, stream = 0;
  await w.seconds(4, () => {
    tick += 1 / 30; stream += 1 / 30;
    if (stream >= 0.11) { stream = 0; for (const e of ann.mobs()) { lightUp(e, 'fire', 'player', 3); ann.game.methods.GameMethods.damageMob(e.id, 5, 'fireball', 'player'); } }
    if (tick >= 0.2) { tick -= 0.2; for (const e of alight()) smoulder(e, world, 0.2); }
  });
  delete ann.game.methods.GameMethods.powers;
  expect({ alight: alight().length > 35, burnt: server.mobs().reduce((n, e) => n + e.health, 0) < from - 2000, status: ann.coop().status }).toEqual({ alight: true, burnt: true, status: 'playing' });
  expect(said.most).toBeLessThanOrEqual(40);
});

it('strangers come and go with no word of each', async () => {
  const { ann } = w, news = [], names = () => ann.friends().map((f) => f.id).length, before = names();
  const off = ann.game.session.useCoop.subscribe((s, was) => { if (s.news !== was.news) news.push(s.news.kind); });
  const cat = await w.newcomer('cat');
  expect(names(), 'she came').toBe(before + 1);
  cat.page.close();
  await w.seconds(2);
  off();
  expect([names(), news]).toEqual([before, []]);
});

it('three picks in vain at a wall that another built round them, and the way out is offered', async () => {
  const { ann, bob } = w, { useShutIn } = await ann.page.load('/src/net/shutIn.ts'), at = (p, k) => p.S().worldBlocks.get(k);
  ann.go({ x: 120, z: 120 }); bob.go({ x: 126, z: 120 });
  await w.seconds(1);
  const wall = `123_${Math.round(ann.at().y)}_120`, put = (p, v) => p.S().setWorldBlocks(new Map([...p.S().worldBlocks, [wall, v]]));
  put(bob, 3);
  await w.seconds(1);
  expect(at(ann, wall), 'SETUP: she sees it').toBe(3);
  for (let i = 0; i < 3; i++) { expect(useShutIn.getState().asks).toBe(false); put(ann, 0); await w.seconds(0.5); expect(at(ann, wall)).toBe(3); }
  expect(useShutIn.getState().asks).toBe(true);
});

describe('what this world has no answer for', () => {
  it('is neither offered nor pointed at', async () => {
    const { ann } = w, { nearestShrine } = await ann.page.load('/src/world/shrines.ts'), { actNear } = await ann.page.load('/src/input/talk.ts');
    const { followed } = await ann.page.load('/src/ui/following.ts'), { roadLine } = await ann.page.load('/src/world/roadLine.ts'), { LED_ACTS } = await ann.page.load('/src/net/shared.ts');
    const at = nearestShrine(80, 80, 40, () => false);
    ann.go({ x: at.worldX + 1, z: at.worldZ });
    ann.store.setState({ questSpine: { index: 3 }, coach: null });
    await w.seconds(0.5);
    const says = () => ({ press: actNear(ann.S())?.act ?? null, road: roadLine(ann.S()), to: followed(ann.S(), ann.at(), {})?.kind ?? null, asked: ann.act('night.holdShrine') });
    expect(says()).toEqual({ press: null, road: null, to: null, asked: false });
    ann.game.role.setNetRole('guest', () => true); // a friend's world answers
    expect(says()).toMatchObject({ press: 'hold', road: 'road.ring', asked: true });
    ann.game.role.setNetRole('guest', () => true, LED_ACTS);
  });

  it('is rising at a lantern, which may be a stranger\'s in a pit: home it is', async () => {
    const { ann } = w, { risesAt } = await ann.page.load('/src/player/place.ts'), { net } = ann.game.role, { common } = net, { lanterns } = ann.S();
    ann.store.setState({ lanterns: [{ x: 60, y: 55, z: 4 }] });
    const rises = () => [risesAt({ x: 55, y: 52, z: 4 })?.kind ?? 'home', ann.act('night.risen', { x: 60.5, z: 4.5 })];
    expect(rises()).toEqual(['home', false]);
    net.common = null; // in a friend's world
    expect(rises()[0]).toBe('lantern');
    net.common = common;
    ann.store.setState({ lanterns });
  });

  it('is told of once at the first of the old places', async () => {
    const { ann } = w, { sitesHere } = await ann.page.load('/src/missions/ward.ts'), { bell, mirror } = sitesHere();
    ann.page.notices.length = 0;
    for (const { x, z } of [bell, mirror]) { ann.go({ x, z }); await w.seconds(1); expect(ann.S().missionHere).toBeTruthy(); }
    expect(ann.page.notices.filter(([k]) => k === 'mission.sleeps')).toHaveLength(1);
    expect(ann.game.methods.GameMethods.mission.offer()).toBe(null);
  });
});

it('two of whom one hid the other and let them be seen again each see what the other holds in their hand', async () => {
  const { ann, bob } = w, mirrors = new Map();
  for (const p of [ann, bob]) {
    const m = await p.page.load('/src/powers/mirror.ts'), { held } = await p.page.load('/src/powers/spells.ts');
    mirrors.set(p, m);
    p.game.methods.GameMethods.powers = { body: () => null, tells: m.tells, tellAgain: m.tellAgain, shows: m.shows, forget: m.forget, bears: (n) => n, releaseAll() {} };
    held.el = 'storm';
  }
  ann.go({ x: 60, z: 60 }); bob.go({ x: 63, z: 60 });
  await w.seconds(1);
  const holds = () => [ann, bob].map((p) => mirrors.get(p).theirs.get((p === ann ? bob : ann).at().id)?.held?.el), { about } = ann.game.session.currentPlay();
  expect(holds(), 'SETUP: before that').toEqual(['storm', 'storm']);
  about(bob.at().id, 'hide');
  await w.seconds(1);
  expect(holds()).toEqual([undefined, undefined]);
  about(bob.at().id, 'show');
  await w.seconds(6);
  expect(holds()).toEqual(['storm', 'storm']);
  for (const p of [ann, bob]) delete p.game.methods.GameMethods.powers;
});

describe('one page that says what it likes', () => {
  it('fells no wave at a word', async () => {
    const { ann, bob, server } = w;
    ann.go({ x: 60, z: 60 }); bob.go({ x: 60, z: 66 });
    await w.seconds(1);
    server.clear();
    const ids = Array.from({ length: 12 }, (_, i) => server.spawn('zombie', 66 + (i % 4) * 2, 62 + (i >> 2) * 2, { maxHealth: 1600, health: 1600 })), far = server.spawn('zombie', 130, 60, { maxHealth: 100, health: 100 });
    await w.seconds(1);
    for (let t = 0; t < 10; t++) { for (const id of [...ids, far]) ann.hit(id, 4000); await w.seconds(0.1); }
    await w.seconds(0.5);
    expect(ids.filter((id) => server.mob(id)).length, 'still up').toBeGreaterThan(8);
    expect(server.mob(far)?.health, 'seventy metres away').toBe(100);
  });
});

it('the nights go round, and a night here pays no newcomer more than an early one at home', async () => {
  const { ann, server } = w, S = server.S;
  S().setGameTime(0);
  ann.store.setState({ lastRewardedNight: 3 });
  const xp = ann.store.getState().grantDawnReward(12, true), again = ann.store.getState().grantDawnReward(12, true), first = ann.store.getState().grantDawnReward(1, true);
  expect([xp.xp, again, first.xp]).toEqual([250, null, 50]);
});

it('all there count the nights in a row that their fire lived through', async () => {
  const { ann, server } = w, S = server.S, { HALF_CYCLE_UNITS: half } = await ann.page.load('/src/game/dayNight.ts');
  const night = async (flame) => { S().setGameTime(half * 1.5); await w.seconds(1); server.clear(); server.store.setState({ siege: null, hearthFlame: flame }); S().setGameTime(half * 2.02); await w.seconds(1.5); };
  await night(1); await night(1);
  expect(ann.S().nightsHeld).toBe(2);
  expect(server.world.changes().state.held).toBe(2);
  await night(0);
  expect(ann.S().nightsHeld).toBe(0);
  server.store.setState({ hearthFlame: 1 });
});

it('who is new here is spared at night, told what to do and pointed to the fire', async () => {
  const { ann } = w, company = await ann.page.load('/src/game/newcomer.ts'), { roadLine } = await ann.page.load('/src/world/roadLine.ts'), { followed } = await ann.page.load('/src/ui/following.ts');
  expect([1, 8, 30].map(company.spares)).toEqual([0.3, 1, 1]);
  expect(company.safeMs()).toBeGreaterThan(10_000);
  const night = { ...ann.S(), isDay: false, hearthLit: true, hearthFlame: 1, coach: null, questSpine: { index: 0 } };
  expect([roadLine(night), followed(night, { x: 50, z: 50 }, {})?.kind]).toEqual(['road.night.dark', 'home']);
});
