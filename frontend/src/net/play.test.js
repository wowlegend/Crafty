// @vitest-environment jsdom
// Two whole copies of the game's own modules (two browsers) joined by a link that is late, loses packets and shuffles
// them: what one player does, the other must see.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const KEY = '3_40_5';
let clock;

/** One browser: its own store, its own mobs, its own net. */
async function browser() {
  vi.resetModules();
  const [{ useGameStore }, play, { ecs, mobsQuery, companionsQuery }, { mobEntity }, role, players, { deeds }, { GameMethods }, THREE, { worldNow, tickWorldClock, isPlayPaused }, { bossCombat }, { dragonFeed }, bus] = await Promise.all([
    import('../store/useGameStore'), import('./play.js'), import('../ecs/world'), import('../game/mobTypes.js'), import('./role.js'),
    import('./players.js'), import('../game/playerDeeds.js'), import('../GameMethods'), import('three'), import('../game/worldClock.js'),
    import('../game/bossCombat.js'), import('./dragonFeed.js'), import('../game/eventBus.js'),
  ]);
  const camera = { position: { x: 0, y: 40, z: 0 }, rotation: { x: 0, y: 0 } };
  useGameStore.setState({ gameCamera: camera, gameStarted: true });
  const b = { store: useGameStore, ...play, ecs, mobsQuery, companionsQuery, role, players, deeds, GameMethods, camera, said: [], version: 0, now: worldNow, tickWorldClock, bossCombat, dragonFeed, bus };
  b.mob = (type, id, x, z, more = {}) => { const e = mobEntity(type, id, new THREE.Vector3(x, 30, z)); Object.assign(e, more); return ecs.add(e); };
  b.find = (id) => mobsQuery.entities.find((e) => e.id === id);
  b.paused = () => isPlayPaused(useGameStore.getState(), false, false); // the player's hands are off: a panel, Esc, another tab
  b.start = (host, card) => { b.play = play.createPlay({ host, card, changed: () => { b.version += 1; }, said: (w, f) => b.said.push([w, f.id, f.emote?.kind ?? f.at]) }); return b.play; };
  return b;
}

/** Two ends of a link. `late` ms each way, a `lose` share of the fast packets lost. */
function wire({ late = 60, lose = 0.2 } = {}) {
  const queue = [];
  let n = 0;
  const end = () => ({ rtt: 0, onMessage: null, onFast: null, onClose: null, closed: false });
  const a = end(), b = end();
  for (const [me, you] of [[a, b], [b, a]]) {
    me.send = (msg) => { if (!me.closed) queue.push({ at: clock + late, run: () => you.onMessage?.(JSON.parse(JSON.stringify(msg))) }); };
    me.sendFast = (buf) => { n += 1; if (n % Math.round(1 / lose) === 0) return; queue.push({ at: clock + late + (n % 3) * 15, run: () => you.onFast?.(buf.slice(0)) }); };
    me.close = () => { for (const e of [a, b]) if (!e.closed) { e.closed = true; e.onClose?.(); } };
  }
  return { a, b, slow: (ms) => { late = ms; }, deliver: () => { for (let i = 0; i < queue.length;) { if (queue[i].at <= clock) queue.splice(i, 1)[0].run(); else i += 1; } } };
}

describe('two browsers in one world', () => {
  let host, guest, net;
  const run = (ms) => { for (const until = clock + ms; clock < until;) { clock += 16; host.tickWorldClock(clock); guest.tickWorldClock(clock); net.deliver(); host.play.tick(clock); guest.play.tick(clock); } };

  beforeEach(async () => {
    clock = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    host = await browser();
    guest = await browser();
    net = wire();
    const hp = host.start(true, { name: [1, 1], colour: 0 });
    const gp = guest.start(false, { name: [2, 2], colour: 0 });
    let hello = null;
    hp.let(net.a, { name: [2, 2], colour: 0 }, (w) => { hello = w; });
    gp.enter(net.b, JSON.parse(JSON.stringify(hello)));
    gp.here();
    run(400);
  });
  afterEach(() => { host.play.stop(); guest.play.stop(); vi.restoreAllMocks(); });

  it('each sees the other walk, in their own colour', () => {
    host.camera.position.x = 0;
    for (let i = 0; i < 60; i++) { host.camera.position.x += 0.14; run(16); }
    run(400);
    const seen = guest.play.friends[0];
    expect(seen).toMatchObject({ id: 0, name: [1, 1], colour: 0, alive: true });
    expect(seen.x).toBeCloseTo(8.4, 1);
    expect(host.play.friends[0]).toMatchObject({ id: 1, name: [2, 2], seen: true });
    expect(host.play.friends[0].colour).not.toBe(0);
    expect(guest.players.players()).toHaveLength(2);
    expect(host.said).toContainEqual(['join', 1, undefined]);
  });

  it('a friend whose page falls behind is told less often, and one on a good link is not', () => {
    const told = (rtt) => { let n = 0; const real = net.a.sendFast; net.a.rtt = rtt; net.a.sendFast = (b) => { n += 1; real(b); }; run(2000); net.a.sendFast = real; return n; };
    expect(told(120)).toBeGreaterThan(28);
    expect(told(3000)).toBeLessThan(7);
  });

  it('walks smoothly between packets', () => {
    const seen = guest.play.friends[0];
    let last = seen.x, worst = 0;
    for (let i = 0; i < 120; i++) { host.camera.position.x += 0.16; run(16); if (i > 40) worst = Math.max(worst, Math.abs(seen.x - last - 0.16)); last = seen.x; }
    expect(worst).toBeLessThan(0.2);
  });

  it('walks smoothly again within seconds of the link becoming ten times slower', () => {
    const seen = guest.play.friends[0];
    const still = (ms) => { let n = 0; for (let t = 0; t < ms; t += 16) { const was = seen.x; host.camera.position.x += 0.16; run(16); if (seen.x === was) n += 1; } return n; };
    net.slow(40);
    still(2000);
    net.slow(400);
    expect(still(3000), 'the change itself is felt').toBeGreaterThan(5);
    expect(still(2000)).toBe(0);
  });

  it('a swing made while packets are lost is still seen', () => {
    host.deeds.swings += 1;
    host.deeds.step = 2;
    run(300);
    expect(guest.play.friends[0]).toMatchObject({ swingStep: 2 });
    expect(guest.play.friends[0].swingAt).toBeGreaterThan(1000);
  });

  it('digging and building reach the other, both ways', () => {
    const put = (b, k, v) => b.store.getState().setWorldBlocks(new Map(b.store.getState().worldBlocks).set(k, v));
    put(host, KEY, 0);
    put(guest, '4_40_5', 3);
    run(300);
    expect(guest.store.getState().worldBlocks.get(KEY)).toBe(0);
    expect(host.store.getState().worldBlocks.get('4_40_5')).toBe(3);
  });

  it('two hands on one block end the same on both screens', () => {
    const put = (b, k, v) => b.store.getState().setWorldBlocks(new Map(b.store.getState().worldBlocks).set(k, v));
    put(guest, KEY, 3);
    put(host, KEY, 1);
    put(guest, KEY, 0);
    run(500);
    expect(guest.store.getState().worldBlocks.get(KEY)).toBe(host.store.getState().worldBlocks.get(KEY));
  });

  it('refuses a block far from the friend who claims it, and puts their screen right', () => {
    const far = '900_40_5';
    host.store.getState().setWorldBlocks(new Map([[far, 3]]));
    run(300);
    guest.store.getState().setWorldBlocks(new Map(guest.store.getState().worldBlocks).set(far, 0));
    run(300);
    expect(host.store.getState().worldBlocks.get(far)).toBe(3);
    expect(guest.store.getState().worldBlocks.get(far)).toBe(3);
  });

  it('a chest is shared: what one takes out is gone for the other', () => {
    host.store.setState({ chests: new Map([[KEY, { inventory: { stone: 5 }, name: 'Wooden Chest' }]]) });
    run(300);
    guest.store.getState().transferItem(KEY, 'stone', 2, 'to_player');
    host.store.getState().transferItem(KEY, 'stone', 1, 'to_player');
    run(400);
    for (const b of [host, guest]) expect(b.store.getState().chests.get(KEY).inventory.stone).toBe(2);
  });

  const chest = (b) => b.store.getState().chests.get(KEY)?.inventory;
  const bag = (b, item) => b.store.getState().inventory.blocks[item] || 0;
  const put = (b, item, n = 1) => b.store.getState().transferItem(KEY, item, n, 'to_chest');
  const take = (b, item, n = 1) => b.store.getState().transferItem(KEY, item, n, 'to_player');
  const stands = (inventory) => { host.store.setState({ chests: new Map([[KEY, { inventory, name: 'Wooden Chest' }]]) }); host.store.getState().setWorldBlocks(new Map([[KEY, 6]])); run(300); };

  it('everything a bag can hold goes into a friend\'s chest and out of it, and is one thing all the while', async () => {
    const [{ ITEMS }, { LOOT_TABLES, CHEST_LOOT }, { BLOCK_NAME }] = await Promise.all([import('../data/items.js'), import('../data/lootTables.js'), import('../world/blockIds.js')]);
    const names = [...new Set([...Object.values(ITEMS).map((d) => d.name), ...[...Object.values(LOOT_TABLES), CHEST_LOOT].flat().map((r) => r.item), ...Object.values(BLOCK_NAME), 'chest', 'birch_wood', ...Object.keys(guest.store.getInitialState().inventory.blocks)])];
    expect(names).toEqual(expect.arrayContaining(['Health Potion', 'Crown of the Dragon King', 'stone']));
    stands({});
    guest.store.setState((s) => ({ inventory: { ...s.inventory, blocks: Object.fromEntries(names.map((n) => [n, 2])) } }));
    for (const n of names) put(guest, n);
    run(400);
    expect(names.filter((n) => chest(host)[n] !== 1 || chest(guest)[n] !== 1 || bag(guest, n) !== 1)).toEqual([]);
    for (const n of names) take(guest, n);
    run(400);
    expect(names.filter((n) => chest(host)[n] || chest(guest)[n] || bag(guest, n) !== 2)).toEqual([]);
  });

  it('the last thing in a chest is had by one of two who reach for it at once', () => {
    stands({ Diamond: 1 });
    take(guest, 'Diamond');
    take(host, 'Diamond');
    run(400);
    expect([bag(host, 'Diamond'), bag(guest, 'Diamond')]).toEqual([1, 0]);
    expect(chest(host).Diamond || 0).toBe(0);
  });

  it('what is put into a chest as its owner breaks it comes back to the bag', () => {
    stands({});
    guest.store.getState().addToInventory('Iron Sword', 1);
    put(guest, 'Iron Sword');
    host.store.setState({ chests: new Map() });
    run(400);
    expect([bag(guest, 'Iron Sword'), chest(host), chest(guest)]).toEqual([1, undefined, undefined]);
  });

  it('what was on its way to a chest when the host was lost is in the bag still, and what was taken is not', () => {
    stands({ Diamond: 3 });
    guest.store.getState().addToInventory('Iron Sword', 1);
    put(guest, 'Iron Sword');
    run(400);
    guest.store.getState().addToInventory('Health Potion', 2);
    const before = bag(guest, 'Health Potion');
    put(guest, 'Health Potion', 2);
    take(guest, 'Diamond');
    guest.play.stop('lost');
    expect([bag(guest, 'Iron Sword'), bag(guest, 'Health Potion'), bag(guest, 'Diamond')]).toEqual([0, before, 0]);
  });

  it('one who leaves a moment after leaves it in the chest; one who gives up on a dead line keeps it', () => {
    stands({});
    guest.store.getState().addToInventory('Iron Sword', 2);
    net.b.send = () => {}; // nothing they send arrives
    put(guest, 'Iron Sword');
    run(3000);
    put(guest, 'Iron Sword');
    guest.play.stop('left');
    expect(bag(guest, 'Iron Sword')).toBe(1);
  });

  it('nothing goes into a chest that is no longer there', () => {
    stands({});
    guest.store.getState().addToInventory('Iron Sword', 1);
    host.store.setState({ chests: new Map() });
    run(400);
    put(guest, 'Iron Sword');
    run(400);
    expect([bag(guest, 'Iron Sword'), chest(host), chest(guest)]).toEqual([1, undefined, undefined]);
  });

  it('an empty chest goes with its cell: nothing is put into it before the word that it is gone', () => {
    stands({});
    host.store.getState().addToInventory('Iron Sword', 1);
    host.play.world.on(1, { t: 'dig', c: [[KEY, 0]] });
    put(host, 'Iron Sword');
    expect([bag(host, 'Iron Sword'), chest(host)]).toEqual([1, undefined]);
  });

  it('a friend cannot break a chest that holds something, and can take an empty one away', () => {
    const smash = () => { guest.store.getState().setWorldBlocks(new Map(guest.store.getState().worldBlocks).set(KEY, 0)); guest.store.setState({ chests: new Map() }); run(400); };
    stands({ 'Health Potion': 5 });
    smash();
    for (const b of [host, guest]) expect([b.store.getState().worldBlocks.get(KEY), chest(b)]).toEqual([6, { 'Health Potion': 5 }]);
    take(guest, 'Health Potion', 5);
    run(400);
    smash();
    for (const b of [host, guest]) expect([b.store.getState().worldBlocks.get(KEY), chest(b)]).toEqual([0, undefined]);
  });

  it('nobody\'s own words cross in a chest, whoever sends them', async () => {
    const { readWorldPart } = await import('./guestSave.js');
    stands({});
    guest.store.setState((s) => ({ inventory: { ...s.inventory, blocks: { ...s.inventory.blocks, any_words_at_all: 1 } } }));
    put(guest, 'any_words_at_all');
    run(400);
    expect([chest(host), bag(guest, 'any_words_at_all')]).toEqual([{}, 1]);
    const world = { game_state: {}, chests: [[KEY, { inventory: { any_words_at_all: 1, 'Iron Sword': 2 }, name: 'words' }], ['1_1_1', 'words']] };
    expect(readWorldPart(world).chests).toEqual([[KEY, { inventory: { 'Iron Sword': 2 }, name: 'Wooden Chest' }]]);
  });

  it('the clock, the night and the siege are the host\'s', () => {
    host.store.getState().setGameTime(599);
    host.store.getState().setGameTime(600);
    host.store.setState({ siege: { night: 1, wave: 2, bearings: [0], halfAngles: [0.4], captainId: null, members: [], placing: false } });
    run(300);
    const s = guest.store.getState();
    expect(s).toMatchObject({ gameTime: 600, isDay: false, nightCount: 1, siege: { wave: 2 } });
  });

  it('a mob near the host is the host\'s, and the friend sees it move and hits it', () => {
    host.mob('zombie', 5, 4, 0);
    run(600);
    const seen = guest.find(5);
    expect(seen).toMatchObject({ remote: true, type: 'zombie' });
    host.find(5).position.x = 6;
    host.find(5).health = 20;
    run(300);
    expect(seen.position.x).toBeCloseTo(6, 1);
    expect(seen.health).toBe(20);
    const struck = [];
    host.GameMethods.damageMob = (id, d, type, source) => struck.push([id, d, type, source]);
    guest.role.net.hit(seen, 7, 'physical', 'player');
    seen.knockback = [3, 0, 0];
    run(300);
    expect(struck).toEqual([[5, 7, 'physical', 'friend']]);
    expect(host.find(5).knockback).toEqual([3, 0, 0]);
  });

  it('a mob far from the host is run by the friend beside it, and comes back', () => {
    guest.camera.position.x = 200;
    host.mob('zombie', 6, 190, 0);
    run(1500);
    expect(host.find(6)?.remote ?? true).toBe(true);
    expect(guest.find(6).remote).toBeUndefined();
    guest.camera.position.x = 10;
    guest.find(6).position.x = 12;
    run(1500);
    expect(host.find(6).remote).toBeUndefined();
    expect(guest.find(6).remote).toBe(true);
  });

  it('a kill pays the friend who fought beside it', () => {
    const e = host.mob('zombie', 7, 4, 0);
    run(600);
    const kills = [];
    guest.GameMethods.killMob = (m, source) => kills.push([m.id, source]);
    e.health = 0;
    expect(host.role.net.killed(e, 'player')).toBe('player');
    host.ecs.remove(e);
    run(300);
    expect(kills).toEqual([[7, 'player']]);
  });

  it('an arrow flies on the friend\'s screen as hard as it was loosed, and as its own archer\'s', () => {
    const arrows = [];
    guest.store.setState({ spawnEnemyProjectile: (from, at, arrow) => { arrows.push([from, at, arrow]); return true; } });
    host.mob('skeleton', 8, 2, 0).damage = 21;
    run(600);
    host.role.net.arrow([2, 40, 0], [5, 41, 0], 8, 21);
    run(300);
    expect(arrows).toEqual([[[2, 40, 0], [5, 41, 0], { damage: 21, key: 'mob:8' }]]);
  });

  it('a strike on the friend lands there', () => {
    host.mob('zombie', 8, 2, 0);
    run(600);
    const hurt = [];
    guest.store.setState({ damagePlayer: (...a) => hurt.push(a) });
    host.role.net.strike(1, { id: 8, type: 'melee', damage: 9, position: [2, 40, 0] });
    run(200);
    expect(hurt).toHaveLength(1);
    expect(hurt[0][0]).toBe(9);
  });

  it('when the friend leaves, their mobs are the host\'s again and they are gone', () => {
    guest.camera.position.x = 80;
    host.mob('zombie', 9, 80, 0);
    run(1500);
    expect(host.find(9).remote).toBe(true);
    host.camera.position.x = 40;
    net.a.close();
    run(1500);
    expect(host.play.friends).toHaveLength(0);
    expect(host.find(9).remote).toBeUndefined();
    expect(host.players.players()).toHaveLength(1);
  });

  it('a night\'s marcher near the friend is theirs to walk, by the host\'s orders', () => {
    guest.camera.position.x = 90;
    host.camera.position.x = 20;
    const e = host.mob('zombie', 11, 88, 0, { siegeRole: 'raider', hunts: true, marchX: 5, marchZ: 5 });
    run(1500);
    expect(guest.find(11)).toMatchObject({ siegeRole: 'raider', hunts: true, marchX: 5 });
    expect(guest.find(11).remote).toBeUndefined();
    e.marchX = 9;
    run(1500);
    expect(guest.find(11).marchX).toBe(9);
    for (const k of ['siegeRole', 'hunts', 'marchX', 'marchZ']) delete e[k]; // dawn lets it go
    run(1500);
    for (const k of ['siegeRole', 'hunts', 'marchX']) expect(guest.find(11)).not.toHaveProperty(k);
  });

  it('a mob the host retires is gone from the friend who ran it', () => {
    guest.camera.position.x = 80;
    host.mob('zombie', 12, 80, 0);
    run(1500);
    expect(guest.find(12).remote).toBeUndefined();
    host.role.net.retire(host.find(12));
    run(1000);
    expect(guest.find(12)?.health ?? 0).toBe(0);
    expect(host.play.mobs.known.has(12)).toBe(false);
  });

  it('a mob given away from far off still tells its giver how it ends', () => {
    guest.camera.position.x = 200;
    host.mob('zombie', 13, 190, 0);
    run(1500);
    expect(guest.find(13).remote).toBeUndefined();
    guest.camera.position.x = 330;
    host.camera.position.x = 170;
    run(1500);
    expect(host.find(13).remote).toBeUndefined();
    host.ecs.remove(host.find(13));
    guest.camera.position.x = 200;
    run(1500);
    expect(guest.find(13)).toBeUndefined();
  });

  it('a mob carries nothing that pays', () => {
    guest.play.link(0).send({ t: 'mob', m: { id: 2000001, y: 'zombie', f: { isXPOrb: true, amount: 1e9, isLootDrop: true, elite: 'god', maxHealth: 70, dyingUntil: 1 } }, p: [2, 40, 0] });
    run(600);
    const e = host.find(2000001);
    expect(e.maxHealth).toBe(70);
    for (const k of ['isXPOrb', 'amount', 'isLootDrop', 'elite', 'dyingUntil']) expect(e, k).not.toHaveProperty(k);
  });

  it('ground a refused dig opened is closed again', () => {
    guest.store.getState().setWorldBlocks(new Map([['900_41_5', 0]]));
    run(300);
    expect(guest.store.getState().worldBlocks.has('900_41_5')).toBe(false);
    expect(host.store.getState().worldBlocks.has('900_41_5')).toBe(false);
  });

  it('a mission\'s guardian is the leader\'s to warn with, whoever runs it, on each screen\'s own clock', () => {
    guest.store.setState({ slowMoLostTotal: -9000 }); // the friend's clock runs nine seconds ahead
    guest.camera.position.x = 90;
    host.camera.position.x = 20;
    const e = host.mob('zombie', 14, 88, 0, { mission: 'bell', warden: true, crusted: true, warnAt: 0 });
    run(1500);
    expect(guest.find(14).remote).toBeUndefined();
    expect(guest.find(14)).toMatchObject({ mission: 'bell', warden: true, crusted: true });
    const lead = host.now() - guest.now();
    Object.assign(e, { crusted: false, waveAt: host.now(), waveX: 88, waveZ: 0 });
    run(1000);
    expect(guest.find(14).crusted).toBe(false);
    expect(Math.abs(guest.find(14).waveAt + lead - e.waveAt)).toBeLessThan(250);
  });

  it('a mission\'s boss a friend calls far from the leader is cracked, fought and counted on the leader\'s word all the same', () => {
    guest.camera.position.x = 305;
    host.mob('zombie', 15, 300, 0, { mission: 'mirror', keeper: true, again: 2, crusted: true, damage: 34 });
    run(1500);
    expect(guest.find(15), 'the friend knows it for what it is').toMatchObject({ keeper: true, again: 2, damage: 34, crusted: true });
    expect(guest.find(15).remote).toBeUndefined();
    const held = host.find(15);
    expect(held, 'the leader still holds it, so it can open it, and calls no second').toMatchObject({ remote: true, again: 2 });
    held.crusted = false;
    run(1000);
    expect(guest.find(15).crusted).toBe(false);
    const kills = [];
    host.GameMethods.killMob = (m, source) => kills.push([m.id, m.again, source]);
    guest.role.net.killed(guest.find(15), 'player');
    run(300);
    expect(kills, 'its fall is counted where the count is kept').toEqual([[15, 2, 'friend']]);
  });

  it('the dragon is one dragon: the friend has the leader\'s place for it, its health and what it winds up', () => {
    host.store.setState({ bossActive: true, bossHealth: 420 });
    Object.assign(host.bossCombat, { active: true, health: 420, yaw: 1.2, staggerUntil: host.now() + 900 });
    Object.assign(host.bossCombat.position, { x: 12.5, y: 33.25, z: -4 });
    run(400);
    expect(guest.store.getState()).toMatchObject({ bossActive: true, bossHealth: 420 });
    expect(guest.dragonFeed.pose).toMatchObject({ x: 12.5, y: 33.25, z: -4 });
    expect(guest.dragonFeed.pose.yaw).toBeCloseTo(1.2, 2);
    expect(guest.dragonFeed.pose.stagger).toBeGreaterThan(300);
    host.role.net.dragonMove('roar', [1, 2, 3], 900);
    run(200);
    expect(guest.dragonFeed.moves).toMatchObject([{ m: 'roar', a: [1, 2, 3], w: 900 }]);
  });

  it('a friend\'s squad walks beside them here, and is no mob or ally of this player\'s', () => {
    const e = guest.mob('zombie', 1000050, 4, 0);
    guest.ecs.remove(e);
    delete e.isMob;
    guest.ecs.add(Object.assign(e, { isAlly: true, lastAllyAttack: 3 }));
    run(600);
    const seen = [...host.companionsQuery.entities];
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ type: 'zombie', swung: true });
    expect(seen[0]).not.toHaveProperty('isMob');
    expect(seen[0]).not.toHaveProperty('isAlly');
    e.position.x = 9;
    run(1200);
    expect(seen[0].position.x).toBeCloseTo(9, 1);
    guest.ecs.remove(e);
    run(400);
    expect(host.companionsQuery.entities).toHaveLength(0);
  });

  it('a friend\'s spell flies here too, and a flood of them does not', () => {
    const flown = [];
    host.store.setState({ friendSpell: (...a) => flown.push(a) });
    guest.role.net.cast('iceball', { x: 1, y: 40, z: 2 }, { x: 0, y: 0, z: -1 });
    run(200);
    expect(flown).toEqual([['iceball', [1, 40, 2], [0, 0, -1]]]);
    for (let i = 0; i < 50; i++) guest.role.net.cast('iceball', { x: 1, y: 40, z: 2 }, { x: 0, y: 0, z: -1 });
    run(200);
    expect(flown.length).toBeLessThan(14);
  });

  it('a friendly battle: asked, agreed to, fought and won on both screens, with nobody hurt', () => {
    const P = (b) => b.players.me();
    const duel = (b) => b.store.getState().duel;
    guest.camera.position.x = 3;
    run(400);
    guest.role.act('duel.ask', null, P(guest));
    run(300);
    expect(duel(host)).toMatchObject({ phase: 'ask', by: 1, asked: [0] });
    host.role.act('duel.answer', true, P(host));
    run(300);
    expect(duel(guest)).toMatchObject({ phase: 'count', in: [1, 0] });
    expect(guest.store.getState().sparring).toBe(true);
    run(4000);
    expect(duel(guest).phase).toBe('fight');
    const real = guest.store.getState().playerHealth;
    guest.store.getState().damagePlayer(30, 'a wolf');
    expect(guest.store.getState().playerHealth).toBe(real);
    const swing = (b, way) => { const at = P(b); return b.role.net.swing({ x: at.x, y: 39, z: 0 }, { x: way, y: 0, z: 0 }, 4.5, 1.6, 'heavy'); };
    expect(swing(guest, 1)).toBe(false); // away from them
    expect(swing(guest, -1)).toBe(true);
    run(400);
    expect(duel(host).hearts).toEqual({ 0: 76, 1: 100 });
    for (let i = 0; i < 40 && duel(host)?.phase !== 'over'; i++) { swing(guest, -1); run(500); }
    run(300);
    expect(duel(guest)).toMatchObject({ phase: 'over', won: 1 });
    expect(guest.store.getState().sparring).toBe(false);
    run(8000);
    expect([duel(host), duel(guest)]).toEqual([null, null]);
    expect(guest.store.getState().playerHealth).toBe(real);
  });

  it('a friend\'s browser strikes only with mobs it runs, takes none out from afar, and brings no more than a land can hold', () => {
    const say = (m) => guest.play.link(0).send(m);
    const health = host.store.getState().playerHealth;
    const captain = host.mob('zombie', 40, 20, 0, { siegeRole: 'captain' });
    guest.camera.position.x = 5000;
    run(1500);
    say({ t: 'strike', id: 999, to: 0, y: 'leap', d: 500, p: [0, 40, 0] });
    say({ t: 'bound', id: 40 });
    say({ t: 'retire', id: 40 });
    for (let i = 0; i < 300; i++) say({ t: 'mob', o: 1, m: { id: 5000 + i, y: 'zombie', f: {} }, p: [5000, 30, 0] });
    for (let i = 0; i < 300; i++) say({ t: 'give', to: 0, m: { id: 6000 + i, y: 'zombie', f: {} }, p: [0, 30, 0], r: 0, h: 20, a: true, w: 0 });
    run(300);
    expect(host.store.getState().playerHealth).toBe(health);
    expect(captain.dyingUntil).toBeUndefined();
    expect(host.mobsQuery.entities.length).toBeLessThan(130);
  });

  it('no friend is given a number another had, in this opening of the world or the next', () => {
    const given = () => { let id = null; host.play.let(wire().a, { name: [3, 3], colour: 2 }, (w) => { id = w.id; }); return id; };
    net.a.close();
    run(100);
    expect(given()).toBe(2);
    host.play.stop();
    host.start(true, { name: [1, 1], colour: 0 });
    expect(given()).toBe(3);
    for (let i = 4; i < 256; i++) given();
    expect(given(), 'a packet holds a number in one byte').toBe(1);
  });

  it('a host whose world is open can still pause it, until a friend is on their way in', () => {
    expect([host.paused(), guest.paused()], 'with a friend here').toEqual([false, false]);
    net.a.close();
    expect(host.paused(), 'they went home').toBe(true);
    host.play.let(wire().a, { name: [3, 3], colour: 2 }, () => {});
    expect(host.paused(), 'the next is loading the world').toBe(false);
  });

  it('a friend is seen with the weapon they hold, whatever its name', () => {
    for (const weapon of ['Twin Knives', "Watchman's Pike", 'Giant Everfrost', 'Iron Sword', null]) {
      guest.store.setState({ equipment: { ...guest.store.getState().equipment, weapon } });
      run(1500);
      expect(host.play.friends[0].weapon, String(weapon)).toBe(weapon);
    }
  });

  it('a friend hears each moment the world shares, with what it carries: the dragon falls for both', () => {
    const heard = [];
    for (const name of ['siegeWave', 'siegeBroken', 'kindle', 'dragonSlain']) guest.bus.on(name, (...a) => heard.push([name, ...a.filter((v) => v !== undefined)]));
    host.bus.emit('siegeWave', 1, 2, [3, 4]);
    host.bus.emit('siegeBroken', 1, 7);
    host.bus.emit('kindle');
    host.bus.emit('dragonSlain', 0);
    run(200);
    expect(heard).toEqual([['siegeWave', 1, 2, [3, 4]], ['siegeBroken', 1, 7], ['kindle'], ['dragonSlain', 0]]);
  });

  it('nonsense from a friend changes nothing', () => {
    const before = host.store.getState();
    for (const m of [{ t: 'dig', c: 'x' }, { t: 'dig', c: [['a', 1], [KEY, 9999], [null]] }, { t: 'stow', k: '../..', r: {} }, { t: 'hit', id: 5, d: 1e99 },
      { t: 'mob', m: { id: 1, y: '__proto__' }, p: [0, 0, 0] }, { t: 'give', to: 0 }, { t: 'constructor' }, { t: 'act', n: 'nope' }, { t: 'world', v: { siege: 1 } },
      { t: 'clock', v: 5 }, { t: 'look', w: { a: 1 }, l: -5, b: '__proto__' }, { t: 'emote', k: '<b>' }, { t: 'kill', id: 3 }, { t: 'ping', p: ['a'] }]) guest.play.link(0).send(m);
    guest.play.link(0).sendFast(new ArrayBuffer(30));
    guest.play.link(0).sendFast(new ArrayBuffer(3));
    run(300);
    expect(host.store.getState().worldBlocks).toBe(before.worldBlocks);
    expect(host.store.getState().gameTime).toBe(before.gameTime);
    expect(host.mobsQuery.entities).toHaveLength(0);
  });
});
