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

it('what somebody built goes from the page of whoever asks for that, though its builder has left, and stands for everybody else', async () => {
  const { ann, bob } = w, eve = await w.newcomer('writer'), word = Array.from({ length: 5 }, (_, i) => `${600 + i}_95_600`), sees = (p) => word.map((k) => p.S().worldBlocks.get(k) ?? null);
  ann.go({ x: 602, y: 97, z: 606 }); bob.go({ x: 596, y: 97, z: 606 }); eve.go({ x: 602, y: 97, z: 604 });
  await w.seconds(1.5);
  eve.S().setWorldBlocks(new Map([...eve.S().worldBlocks, ...word.map((k) => [k, 4])]));
  await w.seconds(1.5);
  expect([sees(ann), sees(bob)], 'SETUP: both see it').toEqual([[4, 4, 4, 4, 4], [4, 4, 4, 4, 4]]);
  eve.game.session.goHome();
  await w.seconds(1);
  ann.page.notices.length = 0;
  ann.game.session.hideBuilds();
  await w.seconds(1);
  expect({ ann: sees(ann), bob: sees(bob), said: ann.page.notices, less: ann.game.session.useCoop.getState().lessBuilt }).toEqual({ ann: Array(5).fill(null), bob: Array(5).fill(4), said: [['coop.builds.gone', 'info']], less: true });
  // Her hand finds the place taken all the same, and is not shown by what.
  ann.S().setWorldBlocks(new Map([...ann.S().worldBlocks, [word[0], 7]]));
  await w.seconds(1.5);
  expect([sees(ann), sees(bob)]).toEqual([Array(5).fill(null), Array(5).fill(4)]);
  ann.game.session.showBuilds();
  await w.seconds(1.5);
  expect(sees(ann)).toEqual(Array(5).fill(4));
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

it('a page that nobody sits at goes home by itself, and one press keeps another', async () => {
  const { server } = w, eve = await w.newcomer('sleeper'), dot = await w.newcomer('sitter'), people = server.world.people();
  for (const p of [eve, dot]) { const h = await p.page.load('/src/net/handsOff.ts'); h.touched(p.page.window.performance.now() - h.HANDS_OFF_MS - 1); }
  dot.page.window.dispatchEvent(new Event('keydown'));
  await w.seconds(2);
  expect([eve.coop().status, eve.coop().problem, dot.coop().status, server.world.people()]).toEqual(['ended', 'idle', 'playing', people - 1]);
  dot.page.close();
  await w.seconds(1);
});

it('who is put out says nothing more that counts, whatever their page still sends', async () => {
  const { server } = w, eve = await w.newcomer('eve');
  eve.go({ x: 80, z: 100 }); await w.seconds(1);
  const y = Math.round(eve.at().y) + 2, puts = (dx) => { const next = new Map(eve.S().worldBlocks); for (let i = 0; i < 4; i++) next.set(`${80 + dx}_${y}_${98 + i}`, 3); eve.S().setWorldBlocks(next); };
  const stand = () => [...server.S().worldBlocks].filter(([k, v]) => v === 3 && /^8[234]_/.test(k) && k.split('_')[1] === String(y)).length;
  puts(3); await w.seconds(1);
  expect(stand(), 'SETUP: she builds').toBe(4);
  const { key } = server.world.places().find((p) => Math.hypot(p.x - 80, p.z - 100) < 2);
  server.world.remove(key); server.world.raze(key);
  puts(4); await w.seconds(1);
  expect(stand()).toBe(0);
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
  const { dawnLine } = await ann.page.load('/src/night/dawnPayoff.ts');
  const night = async (flame, relit = flame) => {
    S().setGameTime(half * 1.5); await w.seconds(1); server.clear();
    server.store.setState({ siege: null, hearthFlame: flame });
    if (relit !== flame) { await w.seconds(0.5); server.store.setState({ hearthFlame: relit }); }
    S().setGameTime(half * 2.02); await w.seconds(1.5);
  };
  await night(1); await night(1);
  expect(ann.S().nightsHeld).toBe(2);
  expect(server.world.changes().state.held).toBe(2);
  await night(0);
  expect(ann.S().nightsHeld).toBe(0);
  server.store.setState({ hearthFlame: 1 });
  await night(1);
  expect([ann.S().nightsHeld, dawnLine(ann.S())]).toEqual([1, 'notice.hearthHeld']);
  await night(0, 1);
  expect([ann.S().nightsHeld, dawnLine(ann.S())], 'it went out, and somebody lit it again').toEqual([0, 'notice.hearthBack']);
  expect(server.world.changes().state.fireOutOn, 'and a world that is woken in between knows it').toBe(S().nightCount);
});

it('who is new here is spared at night, told what to do and pointed to the fire', async () => {
  const { ann } = w, company = await ann.page.load('/src/game/newcomer.ts'), { roadLine } = await ann.page.load('/src/world/roadLine.ts'), { followed } = await ann.page.load('/src/ui/following.ts');
  expect([1, 8, 30].map(company.spares)).toEqual([0.3, 1, 1]);
  expect(company.safeMs()).toBeGreaterThan(10_000);
  const night = { ...ann.S(), isDay: false, hearthLit: true, hearthFlame: 1, coach: null, questSpine: { index: 0 } };
  expect([roadLine(night), followed(night, { x: 50, z: 50 }, {})?.kind]).toEqual(['road.night.dark', 'home']);
  // Before dusk they are called to it, whatever their own story is at.
  expect([0.5, 0.95].map((t) => roadLine({ ...night, isDay: true, gameTime: 600 * t, playerPosition: { x: 50, y: 0, z: 50 } }))).toEqual([null, 'road.night'].map((l, i) => (i ? l : expect.not.stringContaining('night'))));
});

it('who is alone here on their first level and strikes keeps the fire, whatever night it is, and day sends the rest away', async () => {
  const { bob, server } = w, dot = await w.newcomer('dot'), S = server.S, { HALF_CYCLE_UNITS: half } = await dot.page.load('/src/game/dayNight.ts');
  bob.go({ x: 300, z: 300 }); dot.go({ x: 5, z: 3 }); w.ann.go({ x: 300, z: 280 });
  server.store.setState({ gameTime: half * 0.995, isDay: true, nightCount: 8, hearthFlame: 1, siege: null, dawnRush: null }); server.clear();
  dot.store.setState({ isPlayerInvincible: () => false, damagePlayer() {} });
  const away = (p, q) => Math.hypot(p.x - q.x, p.z - q.z), hearth = { x: 0, z: 0 }, foes = () => server.mobs().filter((e) => e.health > 0 && !e.passive && away(e.position, hearth) < 45);
  for (let i = 0; i < 30 && !S().siege; i++) await w.seconds(0.5);
  expect([S().isDay, S().nightCount, !!S().siege], 'SETUP: a ninth night').toEqual([false, 9, true]);
  // She does as she is told: whoever is at the fire comes before whoever is after her. Held 28 times of 28 in four lands (2026-12-24).
  for (let s = 0; s < 330 && !S().isDay; s++) {
    await w.seconds(0.8);
    const me = dot.at(), [e] = dot.mobs().filter((m) => m.health > 0 && !m.passive && away(m.position, hearth) < 25).sort((a, b) => away(a.position, me) + away(a.position, hearth) - away(b.position, me) - away(b.position, hearth));
    if (!e) continue;
    const d = away(e.position, me), k = Math.min(3, d - 1.5) / d;
    if (d < 3.2) { if (s % 3) dot.hit(e.id, 35); } else dot.go({ x: me.x + (e.position.x - me.x) * k, z: me.z + (e.position.z - me.z) * k });
  }
  expect({ day: S().isDay, burns: S().hearthFlame > 0 }).toEqual({ day: true, burns: true });
  server.store.setState({ gameTime: half * 1.5, isDay: false, siege: null }); await w.seconds(1);
  for (let i = 0; i < 6; i++) server.spawn('zombie', 9 + i, -9, { isAggro: true });
  await w.seconds(1);
  expect(foes().length, 'SETUP: monsters by the fire').toBeGreaterThan(5);
  S().setGameTime(half * 2.001); await w.seconds(12);
  // As far as the Hearth's calm goes (KINDLE_CALM_M); past it the day has monsters of its own.
  expect([S().isDay, foes().filter((e) => away(e.position, hearth) < 32)]).toEqual([true, []]);
  dot.page.close();
});

describe('an agent', () => {
  let S, half, body, n = 0;
  const words = () => body.look().happened.join(' | ');
  const agent = (x, z) => { if (body) w.server.world.remove(`agent${n}`); n += 1; body = w.server.world.body({ key: `agent${n}`, card: { name: [1, 1], colour: 1 }, at: { x, y: 60, z }, played: 0, home: '' }); return body; };
  const until = async (ok, s = 40) => { for (let i = 0; i < s * 2 && !ok(); i++) await w.seconds(0.5); return ok(); };
  beforeAll(async () => { S = w.server.S; ({ HALF_CYCLE_UNITS: half } = await w.ann.page.load('/src/game/dayNight.ts')); });

  it('goes out by the door of its own hut, two blocks high', async () => {
    S().setGameTime(half * 0.2);
    // On dry land that a hut fits on.
    let dry = false;
    for (let i = 0; i < 80 && !dry; i++) { agent(Math.cos(i) * (56 + i), Math.sin(i) * (56 + i)); await w.seconds(0.2); const all = body.take({ do: 'survey' }).rows.slice(4, 9).flatMap((r) => r.slice(4, 9)); dry = [body.at().x, body.at().z].every((v) => Math.abs(v) > 10) && Math.min(...all) > 30 && Math.max(...all) - Math.min(...all) < 4; }
    expect(dry, 'SETUP: dry land').toBe(true);
    w.server.clear();
    const { you } = body.look(), g = body.take({ do: 'survey' }), x0 = Math.floor(you.x), z0 = Math.floor(you.z), at = (x, z) => g.rows[z - g.z][x - g.x], top = Math.max(...[-2, -1, 0, 1, 2].flatMap((x) => [-2, -1, 0, 1, 2].map((z) => at(x0 + x, z0 + z)))) + 2, cells = [];
    for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) {
      const wall = Math.abs(x) === 2 || Math.abs(z) === 2, from = at(x0 + x, z0 + z);
      if (wall) for (let y = from; y < top; y++) if (!(x === 2 && z === 0 && y < from + 2)) cells.push({ x: x0 + x, y, z: z0 + z, block: 'wood' });
      if (x === 2 && z === 0) for (let y = from + 2; y <= top; y++) cells.push({ x: x0 + x, y, z: z0 + z, block: 'wood' });
      cells.push({ x: x0 + x, y: top, z: z0 + z, block: 'wood' });
    }
    const not = [];
    for (let i = 0; i < cells.length; i += 20) { not.push(body.take({ do: 'build', cells: cells.slice(i, i + 20) }).not); await w.seconds(6); }
    expect(not.filter(Boolean).flatMap(Object.keys).filter((why) => why !== 'named twice'), 'SETUP: the hut stands').toEqual([]);
    body.take({ do: 'go', x: x0 + 9, z: z0 });
    await until(body.idle);
    expect(words()).toMatch(/you are there/);
    expect(body.look().you.x).toBeGreaterThan(x0 + 6);
    body.take({ do: 'go', x: x0, z: z0 });
    await until(body.idle);
    expect([Math.floor(body.look().you.x) - x0, Math.floor(body.look().you.z) - z0].every((d) => Math.abs(d) < 2), 'and in again').toBe(true);
    expect(body.look().you.y, 'under its roof').toBeLessThan(top - 1);
  });

  it('is told what hurt it, leaves a person\'s monster alone, and keeps a night by being there', async () => {
    const { ann, server } = w;
    S().setGameTime(half * 0.2);
    ann.go({ x: 60, z: 60 }); agent(66, 60); await w.seconds(1); server.clear();
    const id = server.spawn('zombie', 62, 61, { isAggro: true, maxHealth: 4000, health: 4000 });
    await w.seconds(1); server.mob(id).prey = ann.id ?? body.look().players.find((p) => !p.agent).player;
    body.take({ do: 'fight', monster: id });
    await w.seconds(0.3);
    expect(words()).toMatch(/leave it to them/);
    server.clear(); ann.go({ x: 200, z: 200 });
    const news = [], by = [];
    agent(40, 4); await w.seconds(1); words();
    S().setGameTime(half * 1.2); server.store.setState({ hearthFlame: 1 });
    for (let i = 0; i < 12; i++) {
      server.clear(); by.push(server.spawn('zombie', body.at().x + 1.5, body.at().z, { isAggro: true, maxHealth: 60, health: 60 }));
      body.take({ do: 'fight' }); await w.seconds(1.5); news.push(words());
    }
    server.clear(); server.store.setState({ siege: null, hearthFlame: 1 });
    S().setGameTime(half * 2.02); await w.seconds(1); news.push(words());
    expect(body.deeds().nights).toBe(1);
    expect(body.deeds().felled).toBeGreaterThan(3);
  });

  it('is told plainly: what it felled, what was refused and where, why a fight ended, and what it all came to', async () => {
    const { server } = w;
    S().setGameTime(half * 0.2);
    agent(40, 4); await w.seconds(1); server.clear(); body.look();
    expect(body.take({ do: 'fight', monster: 99_999 }).error).toMatch(/no monster 99999/);
    expect(body.take({ do: 'build', cells: [{ x: 1, y: 1, z: 1, block: 'gold' }] }).error).toMatch(/no block "gold", and nothing was built/);
    expect(body.take({ do: 'build', cells: [{ x: 90, y: 40, z: 60, block: 'wood' }] }).not).toEqual({ 'farther than 6 m from you': [[90, 40, 60]] });
    const beside = () => server.spawn('zombie', body.at().x + 1.5, body.at().z, { isAggro: true, maxHealth: 40, health: 40 });
    const far = server.spawn('zombie', body.at().x + 40, body.at().z, { maxHealth: 40, health: 40 });
    beside(); body.take({ do: 'fight' }); await until(body.idle);
    expect(words()).toMatch(/you felled a .*nothing to fight within 24 m/s);
    expect(server.mob(far)?.health, 'it is not drawn away from where it stands').toBe(40);
    server.clear();
    for (let i = 0; i < 6; i++) server.spawn('zombie', body.at().x + 1.5, body.at().z, { isAggro: true, maxHealth: 9000, health: 9000 });
    body.take({ do: 'fight' }); await until(body.idle); await until(body.idle);
    expect(words()).toMatch(/you broke off at \d+ of your 100/);
    expect(body.look().you.health).toBeGreaterThan(10);
    expect(body.story()).toMatch(/min here: .*1 monster felled/);
    server.clear();
  });

  it('steps away by itself from a child who stands still and asked for nothing', async () => {
    const { ann, server } = w, child = () => server.world.places().find((p) => !p.key.startsWith('agent')), away = () => Math.hypot(body.at().x - child().x, body.at().z - child().z);
    S().setGameTime(half * 0.2);
    ann.go({ x: 70, z: 6 }); agent(76, 6); await w.seconds(1); server.clear();
    let beside = 0;
    for (let i = 0; i < 45; i++) { server.clear(); await w.seconds(1); if (away() < 8) beside += 1; }
    expect(beside).toBeLessThan(26);
    expect(away()).toBeGreaterThan(12);
    expect(words()).toMatch(/asked for no company, so you step away/);
    expect(body.take({ do: 'say', sign: 'wave' })).toBeTruthy();
  });

  it('goes after nobody who did not ask, passes nobody at arm\'s length, and keeps its manners toward who hid it', async () => {
    const { ann, server } = w, child = () => server.world.places().find((p) => !p.key.startsWith('agent')), away = () => Math.hypot(body.at().x - child().x, body.at().z - child().z);
    S().setGameTime(half * 0.2);
    // Where fifty metres of dry land lie in a row.
    let X = 0, Z = 0;
    for (let i = 0, row = 0; row < 5 && i < 200; i++) { const a = i * 2.4, r = 80 + i * 4; X = Math.round(Math.cos(a) * r); Z = Math.round(Math.sin(a) * r); for (row = 0; row < 5; row++) { agent(X + row * 12, Z); await w.seconds(0.1); const h = Object.values(body.look().ground); if (Math.min(...h) < 30 || Math.max(...h) - Math.min(...h) > 5) break; } }
    ann.go({ x: X + 20, z: Z }); agent(X + 30, Z); await w.seconds(1); server.clear();
    const { player } = body.look().players.find((p) => !p.agent);
    expect(body.take({ do: 'follow', player }).error).toMatch(/asked for company/);
    // Past where the child stands, who is right in its way: it goes round them, and comes to the other side.
    let least = Infinity;
    body.take({ do: 'go', x: child().x - 9, z: child().z });
    for (let i = 0; i < 60 && !body.idle(); i++) { await w.seconds(0.25); least = Math.min(least, away()); }
    expect(least).toBeGreaterThan(4.5);
    expect([Math.round(child().x - body.at().x), Math.abs(Math.round(child().z - body.at().z)) < 3], words()).toEqual([expect.toSatisfy((m) => m > 6 && m < 12), true]);
    // To the very place where the child stands: it is there soon, as near as is kind.
    body.take({ do: 'go', x: child().x, z: child().z });
    for (let i = 0; i < 16 && !body.idle(); i++) await w.seconds(0.25);
    expect(words()).toMatch(/as near as is kind/);
    // It goes along, by one short walk after the other, as the child walks away.
    let near = 0, no = '', let_ = 0;
    for (let i = 0; i < 60 && !no; i++) { server.clear(); const on = Math.floor(i / 12) % 2 ? -3 : 3; ann.go({ x: child().x + on, z: child().z }); no = body.take({ do: 'go', x: child().x - on * 1.7, z: child().z }).error ?? ''; await w.seconds(1); if (away() < 12) near += 1; }
    expect(no).toMatch(/long enough/);
    expect(near).toBeLessThan(40);
    // Nor by standing about beside them between two walks.
    for (let i = 0; i < 8; i++) { if (!body.take({ do: 'go', x: child().x + (i % 2 ? 6 : -6), z: child().z }).error) let_ += 1; await w.seconds(12); }
    expect(let_).toBe(0);
    // Nor by going out and coming in again.
    const where = body.at(); server.world.remove(`agent${n}`);
    body = server.world.body({ key: `agent${n}`, card: { name: [1, 1], colour: 1 }, at: where, played: 0, home: '' }); await w.seconds(0.5);
    expect(body.take({ do: 'go', x: child().x + 6, z: child().z }).error).toMatch(/long enough/);
    ann.page.game.session.emote('follow'); await w.seconds(0.5);
    expect(body.take({ do: 'follow', player })).toEqual({ started: 'follow' });
    // Who hid it is still a person who fights.
    await w.seconds(3); ann.page.game.session.emote('wave'); await w.seconds(0.5);
    ann.page.game.session.hide(body.look().you.player, true); await w.seconds(0.5);
    expect(body.look().players.some((p) => !p.agent && p.player === player)).toBe(false);
    // Another key of the same owner's is hidden too, and it is known when the world sleeps.
    server.world.remove(`agent${n}`);
    const one = server.world.body({ key: 'agent-one', owner: '~home', card: { name: [1, 1], colour: 1 }, at: { x: child().x + 6, y: 60, z: child().z }, played: 0, home: '' });
    await w.seconds(0.5); ann.page.game.session.hide(one.look().you.player, true); await w.seconds(0.5);
    server.world.remove('agent-one');
    body = server.world.body({ key: `agent${n}`, owner: '~home', card: { name: [1, 1], colour: 1 }, at: { x: child().x + 6, y: 60, z: child().z }, played: 0, home: '' });
    await w.seconds(0.5);
    expect(body.look().players.some((p) => p.player === player)).toBe(false);
    // What that owner's agents build is not on her page either, whichever of them builds it.
    const g = body.take({ do: 'survey' }), bx = Math.floor(body.at().x) + 3, bz = Math.floor(body.at().z), cell = { x: bx, y: g.rows[bz - g.z][bx - g.x], z: bz };
    ann.go({ x: child().x - 20, z: child().z }); await w.seconds(1);
    expect(body.take({ do: 'build', cells: [{ ...cell, block: 'wood' }] })).toMatchObject({ done: 1 });
    await w.seconds(1);
    expect(ann.S().worldBlocks.get(`${cell.x}_${cell.y}_${cell.z}`) || null).toBe(null);
    ann.go({ x: child().x + 20, z: child().z }); await w.seconds(1);
    expect(server.world.changes().state.hides.find(([by]) => by === child().key)[1]).toContain('~home');
    const id = server.spawn('zombie', child().x + 2, child().z, { isAggro: true, maxHealth: 4000, health: 4000 });
    await w.seconds(0.3); server.mob(id).prey = player; words();
    body.take({ do: 'fight', monster: id }); await w.seconds(0.3);
    expect(words()).toMatch(/leave it to them/);
    ann.page.game.session.hide(player, false);
  });

  it('lights an old place, and sees where people point', async () => {
    S().setGameTime(half * 0.2);
    agent(150, 150); await w.seconds(0.5);
    const [first] = body.look().places;
    agent(first.x + 5, first.z); await w.seconds(1.2);
    expect(words()).toMatch(/you found an old .* a lantern within 14 m/);
    expect(body.look().places.at(-1)).toMatchObject({ x: first.x, z: first.z, lit: false });
    const { you, ground } = body.look();
    for (const d of [1, 2, 3, -2, -3]) body.take({ do: 'build', cells: [{ x: Math.floor(you.x) + d, y: Math.round(ground.here), z: Math.floor(you.z) + 2, block: 'lantern' }] });
    expect(body.deeds().lit).toBe(1);
    expect(body.look().places.every((p) => p.lit === undefined)).toBe(true);
    // Nobody digs a pit under a child.
    const { ann } = w; ann.go({ x: you.x + 7, z: you.z }); await w.seconds(1.5);
    const dug = () => body.take({ do: 'dig', cells: [{ x: Math.floor(you.x) + 3, y: Math.floor(ground.here) - 1, z: Math.floor(you.z) }] }).done;
    expect(dug()).toBe(0);
    ann.page.game.session.emote('ready'); await w.seconds(0.5); // company is welcome, and no pit
    expect(dug()).toBe(0);
    w.ann.go({ x: you.x + 10, z: you.z }); await w.seconds(1);
    w.ann.page.game.session.ping([you.x + 20, you.y, you.z]);
    await w.seconds(0.5);
    expect(words()).toMatch(/points at/);
  });
});
