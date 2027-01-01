// Two whole copies of the game in one world (tests/_support/twoPlayers.js): what one player does, the other must see, and
// nothing may be made, lost or done twice on the way.
import { Vector3 } from 'three';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { player, twoPlayers } from '../_support/twoPlayers.js';
import { dice } from '../_support/browserPage.js';
import { ITEMS } from '../../src/data/items.js';
import { ALL_WEAPONS } from '../../src/game/weapons.ts';
import { WEAPON_LINE } from '../../src/game/forge.js';
import { BLOCK_ALIAS, BLOCK_NAME } from '../../src/world/blockIds.js';
import { TREASURE as BELL_TREASURE } from '../../src/missions/bell/plan.js';
import { SHAFT, TREASURE as MIRROR_TREASURE } from '../../src/missions/mirror/plan.js';
import * as tower from '../../src/missions/tower/plan.ts';

/** One pair of computers for a whole group of tests, put back before each. Made as the file is read and not in a hook: it takes a fifth of a
 *  second, and more than a hook has on a machine that does ten other things. */
async function pair(options) {
  const w = await twoPlayers(options);
  afterAll(() => w.end?.());
  beforeEach(() => fresh(w));
  return w;
}
/** Both alive and well at the Hearth, by day, with the friend let in, a quick line, and nothing left of the test before. */
async function fresh(w) {
  Object.assign(w.wire, { delay: 40, loss: 0 });
  if (w.host.page.hidden) w.host.show();
  if (w.friend.page.closed || w.friend.coop().status !== 'playing' || !w.host.coop().friends.length) await w.join();
  if (w.friend.page.hidden) w.friend.show();
  for (const p of w.both) {
    p.resume();
    p.store.setState({ isAlive: true, playerHealth: p.S().maxHealth, isPlayerInvincible: () => true, pup: null });
    for (const e of [...p.game.ecs.mobsQuery.entities]) p.game.ecs.ecs.remove(e);
    p.game.session.currentPlay().mobs.known.clear();
    p.go({ x: p === w.host ? 0 : 2, z: 0 });
  }
  w.host.store.setState({ chests: new Map(), missions: {}, litShrines: [], reachedShrines: [], shrineHold: null, gameTime: 100, isDay: true, hearthLit: true });
  await w.seconds(0.5);
}

const w = await pair();

describe('two computers', () => {
  it('have nothing in common but the link: each page has its own modules, storage and clock, late imports too', async () => {
    const { host, friend } = w;
    for (const [name, m] of Object.entries(host.game)) expect(friend.game[name], name).not.toBe(m);
    expect(host.game.role.leadsWorld()).toBe(true);
    expect(friend.game.role.leadsWorld()).toBe(false);
    expect(host.page.window.performance.now()).not.toBe(friend.page.window.performance.now());
    host.page.window.localStorage.setItem('here', '1');
    expect(friend.page.window.localStorage.getItem('here')).toBe(null);
    // The game's own import(), made long after both pages stood.
    const [mine, theirs] = await Promise.all(w.both.map((p) => p.page.load('/src/i18n/strings.ts')));
    await mine.loadZhStrings();
    expect(Object.keys(mine.STRINGS['zh-CN']).length).toBeGreaterThan(200);
    expect(theirs.zhStringsLoaded()).toBe(false);
    expect(Object.keys(theirs.STRINGS['zh-CN']).length).toBeLessThan(Object.keys(mine.STRINGS['zh-CN']).length);
    // And what the link does carry comes by the link: not at once, and then it is there.
    host.S().setGameTime(333);
    expect(friend.S().gameTime).not.toBe(333);
    await w.seconds(0.3);
    expect(friend.S().gameTime).toBeGreaterThanOrEqual(333);
  });
});

/* ---------- 1. nothing is made or lost ---------- */

const NAMES = [...new Set([...Object.values(ITEMS).map((i) => i.name), ...Object.values(BLOCK_NAME), ...Object.keys(BLOCK_ALIAS)])];
const CHEST = '3_52_4', OTHER = '-4_52_2';
const chests = (w, ...keys) => { w.host.store.setState({ chests: new Map(keys.map((k) => [k, { inventory: {}, name: 'Wooden Chest' }])) }); return w.seconds(0.3); };
/** How many of each there are in the world: both bags and every chest, as the host has them. */
const count = (w, item) => w.both.reduce((n, p) => n + (p.bag()[item] ?? 0), 0) + [...w.host.S().chests.values()].reduce((n, c) => n + (c.inventory[item] ?? 0), 0);
const census = (w) => Object.fromEntries(NAMES.map((item) => [item, count(w, item)]));
/** Items whose number changed, and chests the two do not see alike. */
const wrong = (w, was) => [
  ...NAMES.filter((item) => count(w, item) !== was[item]).map((item) => `${item}: ${was[item]} became ${count(w, item)}`),
  ...[...w.host.S().chests.keys()].flatMap((k) => NAMES.filter((item) => (w.host.chest(k)[item] ?? 0) !== (w.friend.chest(k)?.[item] ?? 0)).map((item) => `${k} holds ${w.host.chest(k)[item]} ${item} for the host and ${w.friend.chest(k)?.[item]} for the friend`)),
];

describe('nothing is made or lost', () => {
  for (const [kind, names] of [['thing with one word for a name', NAMES.filter((n) => !/\W/.test(n))], ['thing with a space in its name', NAMES.filter((n) => /\W/.test(n))]]) {
    for (const [putter, taker] of [['friend', 'host'], ['host', 'friend']]) {
      it(`every ${kind} the ${putter} puts in a chest is there for the ${taker}, and once`, async () => {
        await chests(w, CHEST);
        for (const item of names) w[putter].give(item, 3);
        const was = census(w);
        for (const item of names) w[putter].put(CHEST, item, 2);
        await w.seconds(1);
        expect(wrong(w, was), 'made or lost').toEqual([]);
        for (const item of names) { w[taker].take(CHEST, item); w[putter].take(CHEST, item); }
        await w.seconds(1);
        expect(wrong(w, was), 'made or lost').toEqual([]);
        expect(names.filter((item) => w.host.chest(CHEST)[item] > 0)).toEqual([]);
      });
    }

    it(`both put every ${kind} in and take it out in the same moment`, async () => {
      await chests(w, CHEST);
      w.wire.delay = 150;
      for (const p of w.both) for (const item of names) p.give(item, 4);
      const was = census(w);
      for (const item of names) for (const p of w.both) p.put(CHEST, item, 4);
      await w.seconds(1);
      for (const item of names) for (const p of w.both) p.take(CHEST, item, 3);
      await w.seconds(1);
      expect(wrong(w, was), 'made or lost').toEqual([]);
    });

    it(`five hundred moves of every fourth ${kind} between two bags and two chests over a bad line`, async () => {
      await chests(w, CHEST, OTHER);
      Object.assign(w.wire, { delay: 60, loss: 0.1 });
      const roll = dice(41), pick = (list) => list[Math.floor(roll() * list.length)];
      const some = names.filter((_, i) => i % 4 === 0);
      for (const p of w.both) for (const item of some) p.give(item, 5);
      const was = census(w);
      const did = [];
      for (let turn = 0; turn < 25; turn++) {
        // Each has things of their own to handle in a turn, so no two hands meet on the last of one.
        const mine = new Map(some.map((item) => [item, pick(w.both)]));
        for (let i = 0; i < 20; i++) {
          const item = pick(some), who = mine.get(item), chest = pick([CHEST, OTHER]), how = pick(['put', 'take']), n = 1 + Math.floor(roll() * 3);
          who[how](chest, item, n);
          did.push(`${who.name} ${how} ${n} ${item} ${chest}`);
          if (roll() < 0.3) await w.seconds(roll() * 0.2);
        }
        await w.seconds(1.2);
        expect(wrong(w, was), `made or lost after ${did.slice(-20).join('; ')}`).toEqual([]);
      }
    });
  }

  it('the last one of a thing goes to one of the two who reach for it', async () => {
    await chests(w, CHEST);
    w.host.give('Diamond');
    const was = census(w);
    w.host.put(CHEST, 'Diamond');
    await w.seconds(0.5);
    for (const p of w.both) p.take(CHEST, 'Diamond');
    await w.seconds(0.5);
    expect(wrong(w, was), 'made or lost').toEqual([]);
  });

  it('what is put into a chest that the other has just broken comes back', async () => {
    await chests(w, CHEST);
    w.friend.give('Iron Sword');
    const was = census(w);
    w.host.store.setState({ chests: new Map() });
    w.friend.put(CHEST, 'Iron Sword');
    await w.seconds(0.5);
    expect(wrong(w, was), 'made or lost').toEqual([]);
  });

  it('what one keeps in a chest does not change what Mara offers the other', async () => {
    const { forgeOffers } = await w.friend.page.load('/src/game/forge.ts');
    const offers = () => forgeOffers(w.friend.S()).map((o) => o.give);
    w.friend.store.setState({ inventory: { blocks: {}, tools: {}, magic: {} }, equipment: { ...w.friend.S().equipment, weapon: null } });
    await chests(w, CHEST);
    const was = offers();
    w.host.give('Diamond Sword').put(CHEST, 'Diamond Sword');
    await w.seconds(0.5);
    // A name with a space does not cross yet, so the friend's copy is the one that came with their welcome.
    w.friend.store.setState({ chests: new Map(w.host.S().chests) });
    expect(offers(), 'Mara offers').toEqual(was);
  });

  it('a friend who comes in is given nothing out of the host\'s chests', async () => {
    // On the Sunken Bell's land, where the missions' chunk took a player's own chest for one an old save had left.
    const { sitesHere, takenByMission } = w.host.game.ward, { bell } = sitesHere();
    const at = Array.from({ length: 60 * 16 }, (_, i) => [Math.floor(bell.x) + (i >> 4), bell.floor - 4 + (i & 15), Math.floor(bell.z)]).find((cell) => takenByMission(...cell))?.join('_');
    expect(at, 'SETUP: no cell of the mission is there').toBeDefined();
    await chests(w, at);
    w.host.give('Iron Sword').give('Diamond', 5);
    w.host.put(at, 'Iron Sword');
    w.host.put(at, 'Diamond', 5);
    await w.seconds(0.3);
    // Their save is from before the missions, so this page still has every mission's old chests to see to.
    w.friend.store.setState(({ _tombstone: t }) => ({ _tombstone: { ...t, migrated: t.migrated.filter((name) => !name.startsWith('chests.missions.')) } }));
    w.friend.save();
    const was = census(w);
    await w.reload(w.friend);
    expect(wrong(w, was), 'made or lost').toEqual([]);
    expect(w.friend.S()._tombstone.migrated.filter((name) => name.startsWith('chests.missions.')), 'chests seen to in a world that is not theirs').toEqual([]);
  });
});

/* ---------- 2. every mission, with a friend alone in it ---------- */

/** A good blow: 30, or on somebody with a name and a bar a plate of it. */
const blow = (e) => Math.max(30, e.great ? (e.maxHealth ?? 0) / 10 : 0);
/** What a mission needs to be told of here: its record as its creatures come, where to stand, how many there are, how a
 *  player with its trick wins, and what is left to do then. `fight` is asked twice a second. */
const FIGHTS = {
  bell: {
    record: { tide: 0, heard: true, seen: true, low: true, power: true, tolled: true }, won: (r) => r.warden, n: 1,
    stand: { x: 0.5, h: 0, z: -16 },
    fight(p, [warden]) {
      const { x, z } = warden.position;
      p.go({ x: x + 3, z, y: p.mission('bell').site().floor });
      if (warden.crusted) p.game.methods.GameMethods.mission.swing(p.page.camera.position.clone(), { x: -1, y: 0, z: 0 }, true);
      else p.hit(warden, blow(warden));
    },
    end: (w, p) => openChest(w, p, 'bell', BELL_TREASURE),
  },
  mirror: {
    record: { heard: true, seen: true, first: true, hand: true, power: true, court: true }, won: (r) => r.keeper, n: 1,
    stand: { x: 0.5, h: 0, z: SHAFT.at.z },
    fight(p, [gloam]) {
      const run = p.mission('mirror');
      p.go(inWorld(p, 'mirror', { x: p.game.mirror.SPOTS[run.spotOf(gloam)], h: 0, z: SHAFT.at.z })).look(gloam.position);
      if (!gloam.crusted) p.hit(gloam, blow(gloam));
    },
    end: (w, p) => openChest(w, p, 'mirror', MIRROR_TREASURE),
  },
  pup: {
    record: { heard: true, seen: true, way: 99, found: true }, won: (r) => r.pack, n: 3,
    at: (p) => { const n = p.mission('pup').site().points.at(-1); return { x: n.x, z: n.z, y: p.mission('pup').site().ground(n.x, n.z) }; },
    fight(p, [hound]) { p.hit(hound, blow(hound)); },
    async end(w, p) {
      for (let i = 0; i < 3; i++) { await w.seconds(1); p.game.methods.GameMethods.mission.use(); }
      await w.seconds(1);
      for (const q of w.both) q.go({ x: q === p ? 2 : 0, z: 0 });
      await w.seconds(1);
    },
  },
  tower: {
    record: { heard: true, seen: true, turned: true, library: true, works: true, stone: { ix: 4, iz: 4 }, from: 'up', turns: 2 }, won: (r) => r.keeper, n: 1,
    stand: tower.toCopy('down', { x: 0, n: 0, z: 2 }),
    fight(p, [slab]) {
      const run = p.mission('tower'), { copy } = run.mine();
      if (!slab.crusted) { p.hit(slab, blow(slab)); return; }
      const g = tower.GLASSES.find((x) => x.room === 'hall' && (copy === 'down') === (x.up === 1)), m = tower.glassMiddle(g);
      const l = tower.toCopy(copy, { x: m.x * 0.75, n: copy === 'down' ? 0 : tower.ROOMS.hall.n[1], z: m.z }), eye = run.world({ ...l, h: l.h + 1.57 }), aim = run.place(copy, m);
      p.go({ ...eye, y: eye.y - 1.57 }).look(aim);
      p.game.methods.GameMethods.mission.swing(eye, { x: aim.x - eye.x, y: aim.y - eye.y, z: aim.z - eye.z }, false);
    },
    end: (w, p) => openChest(w, p, 'tower', tower.toCopy('down', tower.TREASURE)),
  },
  // The wreck's crew, with the other two pieces already found: what is left is her strongbox, and the X.
  maps: {
    record: { heard: true, seen: true, wreck: true, eyes: 3, m2: true, ghost: 5, m3: true }, won: (r) => r.m1, n: 5,
    at: (p) => p.mission('maps').places().wreckBox,
    fight(p, [first]) { if (first) p.hit(first, 30); p.game.methods.GameMethods.mission.use(); },
    async end(w, p) {
      p.go(p.mission('maps').places().x);
      for (let i = 0; i < 6; i++) { await w.seconds(1.7); p.game.methods.GameMethods.mission.use(); }
      await w.seconds(0.5);
    },
  },
};
function inWorld(p, id, local) { const w = p.mission(id).world(local); return { x: w.x, y: w.y, z: w.z }; }
async function openChest(w, p, id, at) {
  p.go(inWorld(p, id, at));
  await w.seconds(0.5);
  p.game.methods.GameMethods.mission.use();
  await w.seconds(0.5);
}
/** What the story pays each of the two from here on, until `stop`. */
function pay(w) {
  const paid = { host: [], friend: [] }, was = w.both.map((p) => [p, p.S().grantXP]);
  for (const [p, grant] of was) p.store.setState({ grantXP: (n, why) => { if (why === 'Quest') paid[p.name].push(n); grant(n, why); } });
  return { paid, stop: () => { for (const [p, grantXP] of was) p.store.setState({ grantXP }); } };
}
const placeIn = (p, id) => (FIGHTS[id].at ? FIGHTS[id].at(p) : inWorld(p, id, FIGHTS[id].stand));
/** What of mission `id` is alive anywhere, as the browser that runs each has it. */
const creatures = (w, id) => w.both.flatMap((p) => p.mobs().filter((e) => e.mission === id && !e.remote));
const record = (p, id) => p.S().missions[id];

/** Mission `id`'s creatures are due, the friend is in its place, and the host at home or beside them. */
function visit(w, id, hostToo = false) {
  w.host.store.setState({ missions: { [id]: FIGHTS[id].record } });
  w.friend.go(placeIn(w.friend, id));
  if (hostToo) w.host.go(placeIn(w.host, id));
}
/** `p` fights until the mission says it is won, or `limit` seconds have gone: a great one loses a plate in two at the most (game/greatOnes.ts). */
async function win(w, p, id, limit = 60) {
  const { fight, won } = FIGHTS[id];
  for (let i = 0; i < limit * 2 && !won(record(w.host, id)); i++) {
    const seen = p.mobs().filter((e) => e.mission === id);
    if (seen.length > FIGHTS[id].n + 5) throw new Error(`${seen.length} of them stand round the player`);
    if (seen.length || id === 'maps') fight(p, seen); // a strongbox is still to open when the last has fallen
    await w.seconds(0.5);
  }
  return won(record(w.host, id));
}

const each = (title, fn) => { for (const id of Object.keys(FIGHTS)) it(`${id}: ${title}`, () => fn(id)); };

describe('a friend in a mission while the host is far away', () => {
  each('its creatures come once, and there are no more of them a minute later', async (id) => {
    visit(w, id);
    const met = new Set();
    let most = 0;
    const look = () => { const now = creatures(w, id); for (const e of now) met.add(e.id); most = Math.max(most, now.length); };
    for (let s = 0; s < 60 && met.size < FIGHTS[id].n + 5; s++) await w.seconds(1, look);
    expect(w.friend.mobs().filter((e) => e.mission === id), 'the friend sees them').toHaveLength(FIGHTS[id].n);
    expect([met.size, most]).toEqual([FIGHTS[id].n, FIGHTS[id].n]);
  });

  each('they beat it by its own trick; the story moves on both screens, once, and pays them once', async (id) => {
    visit(w, id);
    const moves = { host: 0, friend: 0 }, { won } = FIGHTS[id], { paid, stop } = pay(w);
    const offs = w.both.map((p) => p.store.subscribe((s, was) => { if (won(s.missions[id] ?? {}) && !won(was.missions[id] ?? {})) moves[p.name] += 1; }));
    try {
      expect(await win(w, w.friend, id), JSON.stringify(record(w.host, id))).toBe(true);
      await w.seconds(5);
      expect(moves, 'how many times it moved').toEqual({ host: 1, friend: 1 });
      expect(record(w.friend, id)).toEqual(record(w.host, id));
      expect(paid.friend.length).toBeLessThanOrEqual(1);
      expect(creatures(w, id).map((e) => e.type), 'left alive').toEqual([]);
    } finally {
      for (const off of offs) off();
      stop();
    }
  });

  each('nobody moves its story from the Hearth', async (id) => {
    w.host.store.setState({ missions: { [id]: FIGHTS[id].record } });
    await w.seconds(1);
    const was = record(w.host, id);
    for (const event of ['heard', 'seen', 'power', 'toll', 'warden', 'treasure', 'keeper', 'court', 'hand', 'first', 'pack', 'pet', 'calm', 'home', 'done', 'library', 'works', 'hall', 'turn']) w.friend.act(`missions.${id}`, { event, arg: null });
    await w.seconds(1);
    expect(record(w.host, id), 'they moved it').toEqual(was);
  });
});

describe('a power in a friend\'s hand', () => {
  it('the Toll hurts what stands round them, wherever the host is', async () => {
    const { host, friend } = w;
    host.store.setState({ missions: { bell: { ...FIGHTS.bell.record, warden: true, done: true } } });
    friend.go({ x: 40, z: 180 });
    await w.seconds(0.5);
    const id = friend.spawn('zombie', 43, 180);
    await w.seconds(1.5);
    const was = friend.mob(id).health;
    friend.game.methods.GameMethods.mission.swing(friend.page.camera.position.clone(), { x: 1, y: 0, z: 0 }, true);
    await w.seconds(1);
    expect(friend.mob(id)?.health ?? 0, `the monster took no hurt of its ${was}`).toBeLessThan(was);
  });

  it('what they won at home is theirs in a friend\'s world too', async () => {
    const { friend } = w;
    friend.save();
    friend.page.close();
    const [{ id }] = JSON.parse(friend.disk.getItem('crafty_world_saves')), key = `crafty_world_save_${id}`;
    const home = JSON.parse(friend.disk.getItem(key));
    home.game_state.missions = { mirror: { ...FIGHTS.mirror.record, keeper: true, done: true } };
    friend.disk.setItem(key, JSON.stringify(home));
    await w.join();
    expect(['mirror', 'glider', 'sunstone'].filter((power) => !friend.game.methods.GameMethods.hasPower(power))).toEqual([]);
  });
});

describe('two in a mission together', () => {
  it('every mission in the game is played here', () => {
    // The Ember Rift has no end to win: its waves are src/missions/rift/rift.test.ts's, and the Lantern Road's friends src/missions/lanterns/run.test.ts's. The giant is climbed, not only struck:
    // tests/net/giant-two.test.js.
    expect(Object.keys(FIGHTS)).toEqual(Object.keys(w.host.game.live.missionRuns()).filter((id) => id !== 'rift' && id !== 'lanterns' && id !== 'giant'));
  });

  each('the friend wins it as the host would, and ends it; both are paid, each thing once', async (id) => {
    visit(w, id, true);
    const { paid, stop } = pay(w);
    try {
      expect(await win(w, w.friend, id), JSON.stringify(record(w.host, id))).toBe(true);
      await w.seconds(2.5); // whom it had called goes with it, and takes a moment to
      expect(w.friend.mobs().filter((e) => e.mission === id)).toEqual([]);
      await FIGHTS[id].end(w, w.friend);
      expect(record(w.host, id).done, JSON.stringify(record(w.host, id))).toBe(true);
      expect(record(w.friend, id)).toEqual(record(w.host, id));
      expect(paid.friend.length).toBeGreaterThan(0);
      expect(new Set(paid.friend).size, `paid ${paid.friend}`).toBe(paid.friend.length);
      expect(paid.host).toEqual(paid.friend);
    } finally { stop(); }
  });
});

/* ---------- 3. what one makes of the world ---------- */

describe('the world is one', async () => {
  const w = await pair({ land: true, night: true });
  it('what either digs, builds, lights and fills is in the other\'s world and in its ground, and after both load it again', async () => {
    const { host, friend } = w;
    host.store.setState({ hearthLit: false });
    for (const p of w.both) { p.give('stone', 5).give('chest', 2).give('lantern', 2); }
    const top = (x, z) => host.page.ground.top(x, z);
    const cells = { host: { hole: [12, top(12, 8) - 1, 8], wall: [14, top(14, 8), 8], lamp: [16, top(16, 8), 8], box: [18, top(18, 8), 8] }, friend: { hole: [12, top(12, 12) - 1, 12], wall: [14, top(14, 12), 12], lamp: [16, top(16, 12), 12], box: [18, top(18, 12), 12] } };
    // Far more than one message of the link holds.
    host.S().setWorldBlocks(new Map([...host.S().worldBlocks, ...Array.from({ length: 900 }, (_, i) => [`${97 + (i % 30)}_60_${97 + Math.floor(i / 30)}`, 3])]));
    for (const p of w.both) p.go({ x: 15, z: 10 });
    await w.seconds(0.5);
    for (const p of w.both) {
      const c = cells[p.name];
      await p.dig(...c.hole);
      await p.build('stone', ...c.wall);
      await p.build('lantern', ...c.lamp);
      await p.build('chest', ...c.box);
    }
    await w.seconds(0.5);
    for (const p of w.both) p.put(cells[p.name].box.join('_'), 'stone', 1);
    // The Hearth is cold until someone lights it, and the friend does.
    friend.go({ x: 1, z: 3 });
    await w.seconds(0.5);
    friend.S().kindleHearth();
    await w.seconds(0.5);

    const same = () => {
      for (const p of w.both) {
        for (const c of Object.values(cells)) {
          expect([c.hole, c.wall, c.lamp, c.box].map((at) => p.solid(...at)), `${p.name}'s ground`).toEqual([false, true, true, true]);
          expect(p.chest(c.box.join('_')), `${p.name}'s chests`).toEqual({ stone: 1 });
        }
        expect(p.S().lanterns, `${p.name}'s lanterns`).toHaveLength(2);
        expect(p.S().hearthLit, `${p.name}'s Hearth`).toBe(true);
      }
      expect(new Map([...friend.S().worldBlocks].sort())).toEqual(new Map([...host.S().worldBlocks].sort()));
    };
    same();
    await w.reload(host);
    await w.join();
    same();
    await w.reload(friend);
    same();
    // What the friend made stays here: at home nothing was dug.
    const home = JSON.parse(friend.disk.getItem(`crafty_world_save_${JSON.parse(friend.disk.getItem('crafty_world_saves'))[0].id}`));
    expect([home.world_data.blocks ?? [], home.chests]).toEqual([[], []]);
    // The workers hold the same ground as the records: a pick finds a block in each cell built, and none where one dug.
    for (const p of w.both) {
      const all = Object.values(cells).flatMap((c) => [c.hole, c.wall, c.lamp, c.box]);
      const found = await new Promise((done) => { p.page.edits.request({ blockType: 0, cells: all.map(([x, y, z]) => ({ x, y, z })) }, done); });
      expect(found, `${p.name}'s worker`).toEqual([1, 2, 3, 5, 6, 7]);
    }
  });

  it('a friend whose first game this is reads what to do, one line at a time and while a monster is near, until they have done it', async () => {
    const { host, friend } = w, { deeds } = friend.game.deeds, line = () => friend.S().coach;
    expect([line(), host.S().coach]).toEqual([null, null]);
    const foe = host.spawn('zombie', 9, 0);
    expect(await w.until(() => line() === 'coach.strike', 3)).toBe(true);
    deeds.swings += 1;
    expect(await w.until(() => line() === 'coach.cast', 5)).toBe(true);
    friend.hit(foe, 9999);
    expect(await w.until(() => line() === null, 3), 'nothing to throw it at').toBe(true);
    host.spawn('zombie', 9, 0);
    expect(await w.until(() => line() === 'coach.cast', 3)).toBe(true);
    deeds.casts += 1;
    await w.seconds(4);
    expect([line(), host.S().coach], 'and nothing of it for the host').toEqual([null, null]);
  });

  it('a tree, a boulder and an ore take the blows of both, and none that a friend claims from afar', async () => {
    const { host, friend } = w, at = { x: 3, y: 60, z: 3 }, blows = await Promise.all([host, friend].map((p) => p.page.load('/src/world/blows.ts')));
    const strike = async (i, what, cell) => { const n = blows[i].strikes(what, cell); await w.seconds(0.3); return n; };
    for (const what of ['tree', 'lying', 'ore']) expect([await strike(0, what, at), await strike(1, what, at), await strike(0, what, at)], what).toEqual([1, 2, 3]);
    await strike(1, 'tree', { x: 90, y: 60, z: 3 });
    expect(await strike(0, 'tree', { x: 90, y: 60, z: 3 })).toBe(1);
  });

  it('a hole and a block are in the other\'s ground at once, and not only in their record', async () => {
    for (const [me, z] of [[w.host, 20], [w.friend, 24]]) {
      const other = me.other, y = me.page.ground.top(20, z);
      for (const p of w.both) p.go({ x: 20, z: 22 });
      me.give('stone');
      await w.seconds(0.5);
      await me.dig(20, y - 1, z);
      await me.build('stone', 22, me.page.ground.top(22, z), z);
      const built = me.page.ground.top(22, z) - 1;
      await w.seconds(0.5);
      const found = await new Promise((done) => { other.page.edits.request({ blockType: 0, cells: [{ x: 20, y: y - 1, z }, { x: 22, y: built, z }] }, done); });
      expect(found, `what a pick finds of the ${me.name}'s hole and block in the ${other.name}'s ground`).toEqual([1]);
    }
  });

  it('lanterns that one puts up and takes away without end, wherever they stand, are there or gone at once for the other, and light up and go out once a second', async () => {
    const keys = [[3, 3], [-3, 3], [3, -3], [-3, -3]].map(([x, z]) => `${x}_70_${z}`), there = (p) => keys.map((k) => p.S().worldBlocks.get(k) ?? 0).join();
    const lit = async (p) => { const { shining } = await p.page.load('/src/world/lanternIndex.ts'); return () => shining(p.S().lanterns, p.S().lanternsWait).map((c) => `${c.x}_${c.y}_${c.z}`).filter((k) => keys.includes(k)).sort().join(); };
    for (const [from, to] of [w.both, [...w.both].reverse()]) {
      const shows = await lit(to), seen = [];
      let was = shows(), step = 0, late = 0;
      const off = to.store.subscribe(() => { const is = shows(); if (is !== was) seen.push(is); was = is; }); // each time anything could draw it
      await w.seconds(3, () => {
        const now = Math.floor(from.page.window.performance.now() / 200);
        if (now === step) return;
        late = Math.max(late, there(to) === there(from) ? 0 : late + 1); // as it was left 200 ms ago
        step = now;
        from.S().setWorldBlocks(new Map([...from.S().worldBlocks, [keys[now % 4], [16, 0, 16, 3, 0][now % 5]]]));
      });
      expect(late, `${to.name}'s record is behind`).toBe(0);
      expect(seen.length, `${to.name} sees`).toBeGreaterThan(1);
      expect(seen.length, `${to.name} sees`).toBeLessThanOrEqual(4);
      await w.seconds(1.3);
      off();
      expect([there(to), shows()]).toEqual([there(from), keys.filter((k) => from.S().worldBlocks.get(k) === 16).sort().join()]);
    }
  });

  it('a lantern that one has set or taken down is no place for the other\'s hand, though its light waits', async () => {
    const { host, friend } = w, spots = (z) => [24, 27].map((x) => [x, host.page.ground.top(x, z), z]), key = (c) => c.join('_'), lamps = (p) => p.bag().lantern ?? 0;
    const has = (p, n) => p.store.setState({ inventory: { ...p.S().inventory, blocks: { ...p.bag(), lantern: n } } });
    for (const [me, z] of [[host, 40], [friend, 46]]) {
      const [a, b] = spots(z), { other } = me;
      for (const p of w.both) p.go({ x: 25, z: z + 3 });
      has(me, 2); has(other, 0); other.give('stone', 5);
      const stone = other.bag().stone;
      await w.seconds(1.5);
      me.build('lantern', ...a); await w.seconds(0.4); me.build('lantern', ...b); await w.seconds(0.4);
      other.build('stone', ...b); await w.seconds(1.5);
      expect([host.S().worldBlocks.get(key(b)), friend.S().worldBlocks.get(key(b)), other.bag().stone, lamps(me)], `the ${me.name}'s stand`).toEqual([16, 16, stone, 0]);
      me.dig(...a); await w.seconds(0.4); me.dig(...b); await w.seconds(0.4);
      other.dig(...b); await w.seconds(1.5);
      expect([lamps(me), lamps(other)], `the ${me.name} has both again`).toEqual([2, 0]);
    }
  });

  it('two hands on one block end the same on both screens', async () => {
    w.wire.delay = 120;
    const y = w.host.page.ground.top(6, 6);
    for (const p of w.both) { p.give('stone', 9); p.give('dirt', 9); p.go({ x: 8, z: 8 }); }
    await w.seconds(0.5);
    await Promise.all([w.host.build('stone', 6, y, 6), w.friend.build('dirt', 6, y, 6)]);
    await w.seconds(0.1);
    w.friend.dig(6, y, 6);
    await w.seconds(1);
    expect(w.friend.S().worldBlocks.get(`6_${y}_6`)).toBe(w.host.S().worldBlocks.get(`6_${y}_6`));
  });

  it.each(['diamond', 'chest'])('one %s struck by both in the same moment goes to one of them, however often it is set down again', async (block) => {
    w.wire.delay = 60;
    const all = () => w.host.bag()[block] + w.friend.bag()[block], y = w.host.page.ground.top(6, 6), key = `6_${y}_6`, rounds = [];
    for (const p of w.both) { p.give(block, 0); p.go({ x: 8, z: 8 }); }
    w.host.give(block);
    const had = all();
    await w.seconds(0.5);
    for (let i = 0; i < 3; i++) {
      await (w.host.bag()[block] ? w.host : w.friend).build(block, 6, y, 6);
      await w.seconds(0.5);
      expect(w.friend.S().worldBlocks.get(key), 'SETUP: both see it').toBeGreaterThan(0);
      for (const p of w.both) p.dig(6, y, 6);
      await w.seconds(0.5);
      rounds.push(all());
    }
    expect(rounds).toEqual([had, had, had]);
  });

  it('a block the host does not take is back in the bag, and what a pick was not let have is not in it', async () => {
    const { host, friend } = w, S = friend.S, bag = () => ({ ...friend.bag() }), key = (c) => c.join('_');
    for (const p of w.both) p.go({ x: 30, z: 30 });
    friend.give('stone', 5).give('chest', 1);
    await w.seconds(0.5);
    const top = (x, z) => friend.page.ground.top(x, z), had = bag();
    const seen = host.friends()[0];
    Object.defineProperty(seen, 'x', { get: () => 900, set() {}, configurable: true }); // too far off to have done any of it
    const wall = [32, top(32, 30), 30], box = [28, top(28, 30), 30], hole = [30, top(30, 33) - 1, 33];
    await friend.build('stone', ...wall);
    await friend.build('chest', ...box);
    for (let i = 0; i < 3; i++) { await friend.dig(...hole); await w.seconds(0.6); }
    await w.seconds(0.6);
    expect([wall, box, hole].map((c) => S().worldBlocks.get(key(c)) ?? null), 'SETUP: the host refused them').toEqual([null, null, null]);
    expect(S().chests.has(key(box))).toBe(false);
    expect(bag()).toEqual(had);
    Object.defineProperty(seen, 'x', { value: 30, writable: true, configurable: true, enumerable: true });
    await friend.build('stone', ...wall);
    await friend.dig(...hole);
    await w.seconds(0.6);
    expect(bag().stone + bag().dirt + bag().grass + bag().sand, 'and then it does').toBe(had.stone + had.dirt + had.grass + had.sand);
    expect([S().worldBlocks.get(key(wall)), host.S().worldBlocks.get(key(hole))]).toEqual([3, 0]);
    expect(bag().stone).toBeLessThan(had.stone + 1);
    // The village of a world open to strangers: said at the click, and nothing leaves the bag.
    const now = bag();
    friend.game.role.net.common = () => true;
    friend.page.notices.length = 0;
    await friend.build('stone', 32, top(32, 34), 34);
    await friend.dig(30, top(30, 36) - 1, 36);
    friend.game.role.net.common = null;
    expect([bag(), friend.page.notices.length, friend.page.notices[0][0]]).toEqual([now, 1, expect.stringMatching(/village/)]);
  });

  it('a block far from the friend who claims it stands as it did, on their own screen too', async () => {
    const { host, friend } = w;
    const put = (p, cells) => p.S().setWorldBlocks(new Map([...p.S().worldBlocks, ...cells]));
    put(host, [['900_40_5', 3]]);
    await w.seconds(0.3);
    put(friend, [['900_40_5', 0], ['900_41_5', 0]]);
    await w.seconds(0.3);
    for (const p of w.both) expect([p.S().worldBlocks.get('900_40_5'), p.S().worldBlocks.has('900_41_5')], p.name).toEqual([3, false]);
  });

  for (const [title, away, before = () => {}] of [
    ['a shrine the friend holds alone is lit for both, and stays lit', () => {}],
    ['and while the host lies on the death screen', () => {}, () => w.host.store.setState({ isAlive: false, playerHealth: 0 })],
    ['and while the host looks at another tab', () => w.host.hide()],
  ]) it(title, async () => {
    const { host, friend } = w;
    const { unlitShrineNear } = await friend.page.load('/src/input/talk.ts');
    const { surfaceBlockAt } = await friend.page.load('/src/world/climate.ts');
    let shrine = null;
    for (let r = 60; r < 400 && !shrine; r += 4) for (let a = 0; a < 6.28 && !shrine; a += 4 / r) { const x = Math.cos(a) * r, z = Math.sin(a) * r; shrine = unlitShrineNear({ x, y: surfaceBlockAt(x, z).groundY, z }); }
    friend.go({ x: shrine.x, z: shrine.z + 1, y: surfaceBlockAt(shrine.x, shrine.z + 1).groundY });
    await w.seconds(0.5);
    before();
    friend.S().holdShrine();
    await w.seconds(1);
    away();
    expect(friend.S().shrineHold?.key, 'the hold has not begun').toBe(shrine.key);
    // Its three waves and the keeper that walks in with the last fall to the friend, who is who stands there.
    for (let t = 0; t < 90 && friend.S().shrineHold; t += 0.5) {
      for (const e of friend.mobs()) if (e.health > 0 && Math.hypot(e.position.x - shrine.x, e.position.z - shrine.z) < 30) friend.hit(e, e.great ? blow(e) : 500);
      await w.seconds(0.5);
    }
    await w.seconds(2);
    for (const p of w.both) expect(p.S().litShrines, `not lit for the ${p.name}`).toContain(shrine.key);
    await w.reload(friend);
    expect(friend.S().litShrines).toContain(shrine.key);
    expect(host.S().litShrines).toContain(shrine.key);
  });
});

/* ---------- 4. what each sees of the other ---------- */

describe('each sees the other', () => {
  it('where they walk, on a bad line too, and never far behind', async () => {
    Object.assign(w.wire, { delay: 80, loss: 0.15 });
    for (const me of w.both) {
      const seen = () => me.other.friends()[0];
      let x = 0, last = null;
      const behind = [], jumps = [];
      await w.seconds(6, () => {
        me.go({ x: (x += 0.15), z: me === w.host ? 0 : 4 });
        if (x > 5) { behind.push(Math.abs(seen().x - x)); jumps.push(Math.abs(seen().x - last)); }
        last = seen().x;
      });
      // Three packets in a row are lost once in a few hundred at this loss, and what one such run does is luck: it may show
      // for a moment, and the rest of the walk is what is promised.
      const most = (list) => list.sort((a, b) => a - b)[Math.floor(list.length * 0.97)];
      expect(most(behind), `${me.name} is seen this far behind, metres`).toBeLessThan(2);
      expect(most(jumps), `${me.name} is seen to jump, metres`).toBeLessThan(0.6);
      expect(behind.at(-1), `${me.name} is lost for a moment, metres`).toBeLessThan(4);
      // Whether the packet that says they stopped is one of the lost is luck too, and moved with every item added to the game (they are all
      // passed about before this).
      w.wire.loss = 0;
      await w.seconds(0.6);
      w.wire.loss = 0.15;
      expect(seen().x).toBeCloseTo(x, 1);
    }
  });

  it('less often on a page that falls behind, which more would only put further behind', async () => {
    const line = () => w.host.game.session.currentPlay().link(w.friend.at().id);
    expect(await w.until(() => line().rtt < 100, 30), 'SETUP: the line did not get quick again').toBe(true);
    const told = async () => {
      const link = line(), send = link.sendFast;
      let n = 0;
      link.sendFast = (b) => { n += 1; send(b); };
      await w.seconds(2);
      link.sendFast = send;
      return n;
    };
    expect(await told()).toBeGreaterThan(25);
    w.wire.delay = 1500;
    await w.seconds(20);
    expect(await told()).toBeLessThan(7);
  });

  it('and walk on smoothly when the line has become slow', async () => {
    let x = 0, last = null, still = 0, frames = 0;
    const walk = () => { w.host.go({ x: (x += 0.15), z: 0 }); const at = w.friend.friends()[0].x; frames += 1; if (last !== null && Math.abs(at - last) < 0.01) still += 1; last = at; };
    await w.seconds(5, walk);
    w.wire.delay = 400;
    await w.seconds(3, walk);
    still = frames = 0;
    await w.seconds(10, walk);
    expect(still / frames, 'the share of frames they stand still in').toBeLessThan(0.15);
  });

  it('every weapon in the game in the other\'s hand, and an empty hand', async () => {
    const weapons = [...new Set([...WEAPON_LINE, ...ALL_WEAPONS.map((a) => a.name), null])];
    const { heldBlade } = await w.host.page.load('/src/render/heldItems.ts');
    const bad = [];
    for (const weapon of weapons) {
      for (const p of w.both) p.store.setState({ equipment: { ...p.S().equipment, weapon } });
      await w.seconds(1.2);
      for (const p of w.both) {
        const seen = p.other.friends()[0].weapon;
        if (seen !== weapon || (weapon && !heldBlade(seen))) bad.push(`${p.name} holds ${weapon} and is seen with ${seen}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('their name, a colour of their own, and each swing and spell though packets are lost', async () => {
    w.wire.loss = 0.3;
    for (const me of w.both) {
      const [seen] = me.other.friends(), { deeds } = me.game.deeds, card = me.coop().card;
      expect([seen.name, seen.colour]).toEqual([card.name, card.colour]);
      Object.assign(deeds, { swings: deeds.swings + 1, casts: deeds.casts + 1, step: 2 });
      const now = me.other.page.window.performance.now();
      await w.seconds(0.6);
      expect(seen.swingStep).toBe(2);
      expect(Math.min(seen.swingAt, seen.castAt)).toBeGreaterThan(now);
    }
    expect(w.host.coop().card.colour).not.toBe(w.friend.coop().card.colour);
    expect(w.both.map((p) => p.game.players.players().length)).toEqual([2, 2]);
  });

  it('the way their body faces in a fight seen from behind, and not where the picture is taken from', async () => {
    const { host, friend } = w, { camera } = host.page;
    const { playerFight } = await host.page.load('/src/fight/playerFight.ts'), { seeFight, unseeFight } = await host.page.load('/src/fight/fightView.ts'), { eyeIs } = await host.page.load('/src/render/playerEye.ts');
    const room = { sweep: () => null, veiled: () => false, ahead: () => null, face: () => null }, me = host.at(), feet = { x: me.x, y: me.y - 1.57, z: me.z };
    playerFight.kit = { style: 'sword', moves: {} };
    camera.rotation.set(0, 0, 0, 'YXZ');
    // The Player's own frame, as far as the fight and its view go.
    const fight = () => { unseeFight(); playerFight.afoot(true); playerFight.step(1 / 60, feet, camera.rotation.y + Math.PI, 0, 0, 0); eyeIs(camera); seeFight(camera, true, 1 / 60, 1, room); };
    const told = async () => { await w.seconds(2, fight); return friend.friends()[0].yaw; };
    try {
      host.game.ecs.ecs.add({ isMob: true, id: 990, type: 'zombie', position: new Vector3(feet.x - 1.8, feet.y + 0.55, feet.z), rotation: 0, health: 100, maxHealth: 100, isStatic: true });
      expect(await told()).toBeCloseTo(Math.PI / 2, 1); // the foe stands at the left hand
    } finally { unseeFight(); playerFight.afoot(false); playerFight.kit = null; }
  });
  it('each move of a fight from its first moment, as fast as theirs goes, held where theirs is held, though packets are lost', async () => {
    const { host, friend } = w, now = () => host.page.window.performance.now();
    const { playerFight } = await host.page.load('/src/fight/playerFight.ts'), { movesFor } = await friend.page.load('/src/fight/friendFight.ts');
    playerFight.kit = { style: 'sword', moves: {} };
    playerFight.afoot(true);
    w.wire.loss = 0.2;
    const seen = () => friend.friends()[0], blow = (name) => ({ id: `sword.${name}`, live: [[180, 260]], end: 700 });
    const told = [], at = now(), me = playerFight.me;
    const act = () => {
      const t = now() - at;
      me.move = t < 700 ? (me.move?.id === 'sword.light1' ? me.move : blow('light1')) : t < 1200 ? (me.move?.id === 'sword.light2' ? me.move : blow('light2')) : null;
      me.ms = t < 700 ? Math.min(t, 200) + Math.max(0, t - 350) : t < 1200 ? t - 700 : 0; // held for 150 ms in what it cut
      const { act: n, actMs } = seen();
      if (n) told.push([movesFor('sword')[n - 1], actMs]);
    };
    try {
      await w.seconds(1.7, act);
      expect(seen().act).toBe(0);
      for (const [name, end] of [['light1', 550], ['light2', 500]]) {
        const ms = told.filter(([m]) => m === name).map(([, t]) => t);
        expect(ms[0], name).toBeLessThan(100);
        expect(ms.at(-1), name).toBeGreaterThan(end - 90);
        for (let i = 1; i < ms.length; i++) expect(ms[i] - ms[i - 1], `${name} ${ms.join(' ')}`).toBeGreaterThan(-90); // guessed on a packet too far into a hold: the body waits there
      }
      expect([...new Set(told.map(([m]) => m))]).toEqual(['light1', 'light2']);
      expect(told.filter(([m, t]) => m === 'light1' && Math.abs(t - 200) < 40).length, 'held').toBeGreaterThan(3);
    } finally { playerFight.afoot(false); playerFight.kit = null; me.move = null; }
  });
  it('health, a fall, the way back, and the beast they are', async () => {
    for (const p of w.both) p.store.setState({ isPlayerInvincible: () => false });
    await w.seconds(5); // nobody is hurt in the first five seconds
    for (const me of w.both) {
      const seen = () => me.other.friends()[0];
      const S = me.S();
      S.damagePlayer(S.maxHealth / 2, 'a wolf');
      await w.seconds(0.5);
      expect(seen().health).toBeCloseTo(me.S().playerHealth / me.S().maxHealth, 1);
      expect(seen().health).toBeLessThan(0.6);
      me.S().enterBeastForm('fire');
      await w.seconds(1.2);
      expect(seen().beast).toBe(me.S().activeBeastForm);
      S.damagePlayer(9999, 'a wolf');
      await w.seconds(1.2);
      expect(seen()).toMatchObject({ alive: false, health: 0, beast: null });
      me.S().respawn();
      await w.seconds(0.5);
      expect(seen()).toMatchObject({ alive: true, health: 1 });
    }
  });

  it('one who fell is helped up where they lie by a friend who stands over them, and by nobody from afar', async () => {
    for (const me of w.both) {
      const { other } = me, talk = await other.page.load('/src/input/talk.ts'), told = [], up = [];
      other.store.setState({ addNotification: (key) => told.push(key) });
      const off = me.game.bus.on('lifted', (who, by) => { up.push([who, by]); if (who === me.at().id) me.S().respawn(true); });
      me.go({ x: 60, z: 0 }); other.go({ x: 72, z: 0 });
      me.store.setState({ isAlive: false, playerHealth: 0, flasks: 0 });
      await w.seconds(1);
      expect(told).toEqual(['coop.down']);
      expect(talk.actNear(other.S())?.act).not.toBe('lift');
      other.game.role.act('coop.lift', { id: me.at().id }); // a page that says so all the same
      await w.seconds(0.5);
      expect([me.S().isAlive, up]).toEqual([false, []]);
      other.go({ x: 61.5, z: 0 });
      await w.seconds(0.5);
      expect(talk.actNear(other.S())?.act).toBe('lift');
      expect(talk.talkToNearest(other.S())).toBe('lift');
      await w.seconds(1.2);
      expect(up).toEqual([[me.at().id, other.at().id]]);
      expect(me.S()).toMatchObject({ isAlive: true, liftedUp: true, flasks: 0, playerHealth: Math.round(me.S().maxHealth * 0.4) });
      expect(other.friends()[0].alive).toBe(true);
      expect(talk.actNear(other.S())?.act).not.toBe('lift');
      off();
    }
  });
});

const kills = (p) => { const heard = []; return [heard, p.game.bus.on('mobKill', (type, _at, source, e) => heard.push([e.id, source]))]; };

describe('one crowd of monsters', () => {
  for (const [runs, at, theirs, mine] of [['host', 10, 6, 0], ['friend', 205, 200, 130]]) {
    it(`one the ${runs}'s browser runs is in the same place for the other, who strikes it and kills it; both who fought are paid, once`, async () => {
      const runner = w[runs], other = runner.other;
      w.friend.go({ x: theirs, z: 0 });
      w.host.go({ x: mine, z: 0 });
      await w.seconds(0.5);
      const id = runner.spawn('zombie', at, 0);
      const [paidHost, offHost] = kills(w.host), [paidFriend, offFriend] = kills(w.friend);
      await w.seconds(1.5);
      expect([!!runner.mob(id).remote, !!other.mob(id).remote]).toEqual([false, true]);
      const a = runner.mob(id), b = other.mob(id);
      expect(Math.hypot(a.position.x - b.position.x, a.position.y - b.position.y, a.position.z - b.position.z)).toBeLessThan(0.4);
      other.hit(id, 15);
      const trail = [];
      await w.seconds(1, () => trail.push(a.position.x));
      expect([a.health, b.health]).toEqual([a.maxHealth - 15, a.maxHealth - 15]);
      // It lunges at 13 metres a second and the line takes its time, so the other sees it where it was in the last quarter of a second.
      expect(Math.min(...trail.slice(-15).map((x) => Math.abs(x - b.position.x))), 'after the blow threw it').toBeLessThan(0.4);
      other.hit(id, 9999);
      await w.seconds(1);
      expect([w.host.mob(id), w.friend.mob(id)]).toEqual([undefined, undefined]);
      expect([paidHost, paidFriend]).toEqual([[[id, 'player']], [[id, 'player']]]);
      offHost?.();
      offFriend?.();
    });
  }

  it('one the host\'s browser runs hunts the friend, and hurts them and nobody else', async () => {
    const { host, friend } = w;
    friend.go({ x: 24, z: 0 });
    for (const p of w.both) p.store.setState({ isPlayerInvincible: () => false });
    const id = host.spawn('zombie', 28, 0);
    await w.seconds(6);
    expect([!!host.mob(id).remote, !!friend.mob(id).remote]).toEqual([false, true]);
    expect(friend.S().playerHealth).toBeLessThan(friend.S().maxHealth);
    expect(host.S().playerHealth).toBe(host.S().maxHealth);
    expect(host.friends()[0].hurtAt, 'and is seen to flinch').toBeGreaterThan(0);
  });

  it('one goes to the browser of whoever is near it, by the host\'s orders still, and comes back', async () => {
    const { host, friend } = w;
    friend.go({ x: 90, z: 0 });
    await w.seconds(0.5);
    const id = host.spawn('zombie', 60, 0, { siegeRole: 'raider', marchX: 5, marchZ: 5 }), here = host.mob(id);
    here.position.x = 88;
    await w.seconds(1.5);
    expect(friend.mob(id).remote).toBeFalsy();
    expect(friend.mob(id)).toMatchObject({ siegeRole: 'raider', marchX: 5 });
    here.marchX = 9;
    await w.seconds(1.5);
    expect(friend.mob(id).marchX).toBe(9);
    for (const k of ['siegeRole', 'marchX', 'marchZ']) delete here[k]; // dawn lets it go
    await w.seconds(1.5);
    for (const k of ['siegeRole', 'marchX', 'marchZ']) expect(friend.mob(id)).not.toHaveProperty(k);
    friend.go({ x: 10, z: 0 });
    friend.mob(id).position.set(12, 53, 0);
    await w.seconds(1.5);
    expect([!!host.mob(id).remote, !!friend.mob(id).remote]).toEqual([false, true]);
  });

  it('one the host takes out of the world is gone from the friend who ran it', async () => {
    const { host, friend } = w;
    friend.go({ x: 80, z: 0 });
    await w.seconds(0.5);
    const id = friend.spawn('zombie', 80, 3);
    await w.seconds(1.5);
    const { retireMob } = await host.page.load('/src/game/retireMob.ts');
    retireMob(host.mob(id));
    await w.seconds(1);
    expect([host.mob(id), friend.mob(id)]).toEqual([undefined, undefined]);
  });

  it('one given away while its giver was far off is still told of when it ends', async () => {
    const { host, friend } = w;
    friend.go({ x: 200, z: 0 });
    await w.seconds(0.5);
    const id = friend.spawn('zombie', 190, 0);
    await w.seconds(1);
    host.go({ x: 130, z: 0 });
    await w.seconds(1);
    friend.go({ x: 330, z: 0 });
    host.go({ x: 170, z: 0 });
    await w.seconds(1.5);
    expect(host.mob(id).remote).toBeFalsy();
    host.game.ecs.ecs.remove(host.mob(id));
    friend.go({ x: 200, z: 0 });
    await w.seconds(1.5);
    expect(friend.mob(id)).toBe(undefined);
  });

  it('one a friend kills the moment it is theirs to run is dead on the host\'s screen too', async () => {
    const { host, friend } = w;
    friend.go({ x: 90, z: 0 });
    await w.seconds(0.5);
    const id = host.spawn('zombie', 60, 0);
    host.mob(id).position.x = 88;
    let struck = false;
    await w.seconds(2, () => { const m = friend.mob(id); if (!struck && m && !m.remote) { struck = true; friend.hit(m, 9999); } });
    expect(struck).toBe(true);
    expect([host.mob(id), friend.mob(id)]).toEqual([undefined, undefined]);
  });

  it('one given away with its blow wound up does not land it the moment it is back', async () => {
    const { host, friend } = w;
    friend.go({ x: 14, z: 0 });
    await w.seconds(0.5);
    const id = host.spawn('zombie', 1.6, 0.3, { isAggro: true });
    expect(await w.until(() => host.mob(id).actPhase === 'windup')).toBe(true);
    host.hide();
    await w.seconds(1.5);
    expect(!!friend.mob(id).remote, 'the friend\'s to run').toBe(false);
    const saw = [], { damagePlayer } = host.S(), off = host.game.bus.on('windupStart', () => saw.push('tell'));
    host.store.setState({ damagePlayer: () => saw.push('blow') });
    host.show();
    await w.seconds(4, () => {
      if (!host.mob(id).remote) return;
      saw.length = 0;
      Object.assign(friend.mob(id), { act: '', readyAt: Infinity }).position.set(1.6, friend.mob(id).position.y, 0.3); // idle beside the host
    });
    off?.();
    host.store.setState({ damagePlayer });
    expect(saw.slice(0, 2)).toEqual(['tell', 'blow']);
  });

  it('what fell while a friend looked at another tab does not come down on them when they are back', async () => {
    const { host, friend } = w;
    friend.go({ x: 3, z: 0 });
    await w.seconds(0.5);
    const [mine, theirs] = await Promise.all(w.both.map((p) => p.page.load('/src/game/mobHazards.ts')));
    for (const all of [mine, theirs]) all.clearHazards();
    const { spawnEnemyProjectile } = friend.S(), flown = [];
    friend.store.setState({ spawnEnemyProjectile: (p) => flown.push(p) > 0 });
    const falls = async () => {
      mine.castHazard({ kind: 'slam', x: 3, y: host.page.ground.top(3, 0), z: 0, r: 3, warnMs: 900, damage: 20, owner: null });
      host.game.role.net.arrow([12, 53, 0], [3, 53, 0], { damage: 15, owner: null });
      await w.seconds(0.3);
      return [theirs.hazards.length, flown.length];
    };
    expect(await falls(), 'SETUP: seen when it falls').toEqual([1, 1]);
    theirs.clearHazards(); // what draws them ages them, and is not here
    friend.hide();
    await w.seconds(1);
    await falls();
    await w.seconds(3);
    friend.show();
    await w.seconds(0.1);
    expect([theirs.hazards.length, flown.length]).toEqual([0, 1]);
    friend.store.setState({ spawnEnemyProjectile });
    mine.clearHazards();
  });

  it('a guardian\'s warnings come at one moment, on each computer\'s own clock', async () => {
    const { host, friend } = w;
    friend.go({ x: 90, z: 0 });
    await w.seconds(0.5);
    const ahead = () => host.game.clock.worldNow() - friend.game.clock.worldNow();
    expect(Math.abs(ahead())).toBeGreaterThan(300); // further apart than the warnings may be below
    const id = host.spawn('zombie', 60, 0, { mission: 'bell', warden: true, crusted: true, warnAt: 0 }), here = host.mob(id);
    here.position.x = 88;
    await w.seconds(1.5);
    expect(friend.mob(id)).toMatchObject({ mission: 'bell', warden: true, crusted: true });
    Object.assign(here, { crusted: false, crustBackAt: Infinity, waveAt: host.game.clock.worldNow(), waveX: 88, waveZ: 0 });
    await w.seconds(1);
    expect(friend.mob(id).crusted).toBe(false);
    expect(Math.abs(friend.mob(id).waveAt + ahead() - here.waveAt)).toBeLessThan(250);
  });

  it('the ghost ship sails on as fast for a friend while the host looks at another tab', async () => {
    const { host, friend } = w, reef = friend.mission('maps').places().isle('reef');
    host.store.setState({ missions: { maps: { heard: true, seen: true } } });
    friend.go({ x: reef.x + 150, z: reef.z, y: 30 });
    await w.seconds(3);
    const { hull } = friend.mission('maps').ghost;
    const sails = async () => { const { x, z } = hull; await w.seconds(5); return Math.hypot(hull.x - x, hull.z - z); };
    const watched = await sails();
    expect(watched, 'SETUP: she is not under way').toBeGreaterThan(10);
    host.hide();
    await w.seconds(1);
    expect(await sails()).toBeGreaterThan(watched * 0.7);
    host.show();
  });

  it('one the other\'s browser runs is slowed by a creature or a spell of yours that does not hurt it', async () => {
    const { host, friend } = w;
    const id = host.spawn('zombie', 10, 0);
    await w.seconds(1);
    Object.assign(friend.mob(id), { spellSlowMult: 0.6, spellSlowUntil: friend.page.window.performance.now() + 2000 });
    await w.seconds(0.4);
    expect(host.mob(id).spellSlowMult).toBe(0.6);
    expect(host.mob(id).spellSlowUntil - host.page.window.performance.now()).toBeGreaterThan(1200);
    expect(host.mob(id).health).toBe(host.mob(id).maxHealth);
  });

  it('a hole that a friend opens draws in what the host\'s browser runs as the host\'s own does, in few words', async () => {
    const { host, friend } = w;
    /** How near a hole five metres off has drawn it in a second and a half, and how many words of it went out. */
    const draws = async (who) => {
      const id = host.spawn('zombie', 6, 0), e = host.mob(id), { gather } = await who.page.load('/src/powers/fields.ts');
      e.staggerUntil = Infinity; // it does not walk by itself
      await w.seconds(0.6);
      expect(!!friend.mob(id).remote, 'SETUP: the host runs it').toBe(true);
      const { x, y, z } = e.position, said = vi.spyOn(friend.game.session.currentPlay().link(0), 'send');
      await w.seconds(1.5, () => gather({ x: x + 5, y, z }, 6.5, 1.1, 1 / 60, () => true));
      await w.seconds(0.5);
      const words = said.mock.calls.filter(([m]) => m.t === 'hit').length;
      said.mockRestore();
      host.game.ecs.ecs.remove(e);
      return [Math.hypot(e.position.x - x - 5, e.position.z - z), words];
    };
    friend.go({ x: 2, z: 0 });
    const [own] = await draws(host), [theirs, words] = await draws(friend);
    expect(own, 'SETUP: it draws').toBeLessThan(1.3);
    expect(theirs).toBeLessThan(1.3);
    expect(words, 'for a second and a half of it').toBeLessThan(24);
  });

  it('fire a friend pours on a crowd of sixteen wounds every one of them for all of it', async () => {
    const { host, friend } = w;
    friend.go({ x: 10, z: 0 });
    const ids = Array.from({ length: 16 }, (_, i) => host.spawn('zombie', 14 + (i % 4), Math.floor(i / 4)));
    for (const id of ids) Object.assign(host.mob(id), { maxHealth: 5000, health: 5000 });
    await w.seconds(1);
    const { damageMob } = friend.game.methods.GameMethods;
    for (let i = 0; i < 30; i++) {
      for (const id of ids) for (const kind of ['fireball', 'lightning']) damageMob(id, 3, kind, 'player-dot');
      await w.seconds(0.1);
    }
    await w.seconds(0.4);
    const here = ids.map((id) => host.mob(id).health);
    expect(here).toEqual(ids.map((id) => friend.mob(id).health));
    expect(Math.max(...here)).toBeLessThanOrEqual(5000 - 30 * 2 * 3);
  });

  it('one soaked before the friend came near is wet on their screen too', async () => {
    const { host, friend } = w;
    friend.go({ x: 200, z: 0 });
    await w.seconds(0.5);
    const id = host.spawn('zombie', 10, 0);
    host.mob(id).wetUntil = host.game.clock.worldNow() + 14000;
    await w.seconds(1);
    expect(friend.mob(id)).toBe(undefined);
    friend.go({ x: 20, z: 0 });
    await w.seconds(1);
    expect((friend.mob(id).wetUntil ?? 0) - friend.game.clock.worldNow()).toBeGreaterThan(10000);
  });

  it('keeps the ice either puts on it though the other had just soaked and lit it, and holds the same on both screens', async () => {
    const { host, friend } = w, id = host.spawn('zombie', 10, 0);
    await w.seconds(1);
    const put = (p, k, ms) => { p.mob(id)[k] = p.game.clock.worldNow() + ms; }, left = (p) => ['wetUntil', 'chargedUntil', 'frozenUntil'].map((k) => (p.mob(id)[k] ?? 0) > p.game.clock.worldNow() + 1000);
    put(friend, 'wetUntil', 6000);
    await w.seconds(0.15);
    put(friend, 'chargedUntil', 6000);
    await w.seconds(0.1);
    put(host, 'frozenUntil', 3500);
    await w.seconds(1);
    expect([left(host), left(friend)]).toEqual([[true, true, true], [true, true, true]]);
  });

  it('flinches at each small blow on the other\'s screen, and at nothing that burns it', async () => {
    const { host, friend } = w, id = host.spawn('zombie', 10, 0), mine = host.mob(id);
    mine.maxHealth = mine.health = 1000;
    await w.seconds(1);
    mine.burnUntil = host.game.clock.worldNow() + 9000;
    let flinches = 0, last = friend.mob(id).lastHit;
    const { damageMob } = host.game.methods.GameMethods, see = () => { const { lastHit } = friend.mob(id); if (lastHit !== last) { last = lastHit; flinches += 1; } };
    for (let i = 0; i < 6; i++) { damageMob(id, 30, 'fireball', 'player-dot', true); await w.seconds(0.3); see(); }
    expect(flinches).toBe(0);
    for (let i = 0; i < 3; i++) { host.hit(id, 20); await w.seconds(0.3); see(); }
    expect(flinches).toBe(3);
  });

  it('one beside the host is a friend\'s to pick up, stays in their hand, and goes back when they put it down', async () => {
    const { host, friend } = w;
    friend.go({ x: 10, z: 0 });
    const id = host.spawn('zombie', 14, 0), captain = host.spawn('zombie', 14, 4, { elite: 'captain' });
    await w.seconds(1);
    const hand = await friend.page.load('/src/powers/bodies.ts');
    const runs = () => [!host.mob(id).remote, !friend.mob(id).remote];
    expect(hand.grip(friend.mob(id))).toBe(false);
    expect([hand.asks(friend.mob(id)), hand.asks(friend.mob(captain))]).toEqual([true, false]);
    await w.seconds(0.3);
    expect(runs()).toEqual([false, true]);
    expect(hand.grip(friend.mob(id))).toBe(true);
    await w.seconds(3);
    expect(runs(), 'though the host is near').toEqual([false, true]);
    hand.dropBodies();
    await w.seconds(1.5);
    expect(runs()).toEqual([true, false]);
    expect(friend.mob(id).gripped).toBeFalsy();
  });

  it.each([['host', 14], ['friend', 70]])('one the %s\'s browser runs, bound by both in the same moment, is in the squad of whoever runs it, and the other is told', async (runs, x) => {
    const { host, friend } = w, first = w[runs], late = first.other;
    host.go({ x: x - 4, z: 0 }); friend.go({ x: x + 4, z: 0 });
    if (runs === 'friend') host.go({ x: 0, z: 0 });
    const id = host.spawn('zombie', x, 0), squad = (p) => p.game.ecs.alliesQuery.entities.filter((e) => e.id === id).length;
    expect(await w.until(() => first.mob(id) && !first.mob(id).remote && late.mob(id)?.remote, 6), 'SETUP').toBe(true);
    const said = [];
    late.store.setState({ addNotification: (key) => said.push(key) });
    for (const p of w.both) p.game.methods.GameMethods.captureMob(id);
    expect([squad(host), squad(friend)]).toEqual([1, 1]);
    await w.seconds(1);
    expect([squad(first), squad(late), said]).toEqual([1, 0, ['coop.bindLost']]);
    expect([host.mob(id), friend.mob(id)]).toEqual([undefined, undefined]);
    for (const e of [...first.game.ecs.alliesQuery.entities]) first.game.ecs.ecs.remove(e);
  });

  it.each([['host', 'friend', 14, true], ['friend', 'host', 14, true], ['host', 'friend', 70, true], ['friend', 'host', 14, false]])('a creature both fought, caught by the %s, comes to the %s too (at %s m; fought: %s)', async (catches, other, x, fought) => {
    const { host, friend } = w, one = w[catches], two = w[other], type = 'runekit';
    await Promise.all(w.both.map((p) => p.game.creatures.loadCreatures()));
    host.go({ x: x === 70 ? 0 : x - 4, z: 0 }); friend.go({ x: x + 4, z: 0 });
    const id = host.spawn(type, x, 0), squad = (p) => p.game.ecs.alliesQuery.entities.filter((e) => e.type === type).length;
    expect(await w.until(() => host.mob(id) && friend.mob(id), 6), 'SETUP').toBe(true);
    for (const p of w.both) p.store.setState({ binds: 2 });
    const said = { host: [], friend: [] };
    for (const name of ['host', 'friend']) w[name].store.setState({ addNotification: (key) => said[name].push(key) });
    if (fought) two.game.methods.GameMethods.damageMob(id, 1, 'physical', 'player');
    await w.seconds(0.5);
    expect(one.game.methods.GameMethods.captureMob(id)).toBeTruthy();
    await w.seconds(1);
    expect([squad(one), squad(two)]).toEqual([1, fought ? 1 : 0]);
    expect(said[catches]).not.toContain('coop.twin');
    expect(said[other].includes('coop.twin')).toBe(fought);
    expect([host.mob(id), friend.mob(id)]).toEqual([undefined, undefined]);
    for (const p of w.both) for (const e of [...p.game.ecs.alliesQuery.entities]) p.game.ecs.ecs.remove(e);
  });

  it.each([0.05, 0.1, 0.2])('and whose own thread ends %s s after the other\'s has it once, whether they had a hand in it or not', async (later) => {
    const { host, friend } = w, type = 'runekit', squad = (p) => p.game.ecs.alliesQuery.entities.filter((e) => e.type === type).length;
    await Promise.all(w.both.map((p) => p.game.creatures.loadCreatures()));
    host.go({ x: 10, z: 0 }); friend.go({ x: 18, z: 0 });
    for (const p of w.both) p.store.setState({ binds: 3 });
    for (const fought of [true, false]) {
      const id = host.spawn(type, 14, 0);
      expect(await w.until(() => friend.mob(id), 6), 'SETUP').toBe(true);
      if (fought) friend.game.methods.GameMethods.damageMob(id, 1, 'physical', 'player');
      await w.seconds(0.5);
      expect(host.game.methods.GameMethods.captureMob(id)).toBeTruthy();
      await w.seconds(later);
      friend.game.methods.GameMethods.captureMob(id);
      await w.seconds(1);
      expect([squad(host), squad(friend)], fought ? 'fought' : 'not fought').toEqual([1, 1]);
      for (const p of w.both) for (const e of [...p.game.ecs.alliesQuery.entities]) p.game.ecs.ecs.remove(e);
    }
  });

  it('nor does it matter which page ran it when it was fought', async () => {
    const { host, friend } = w, type = 'runekit';
    await Promise.all(w.both.map((p) => p.game.creatures.loadCreatures()));
    host.go({ x: 66, z: 0 }); friend.go({ x: 74, z: 0 });
    const id = host.spawn(type, 70, 0), squad = (p) => p.game.ecs.alliesQuery.entities.filter((e) => e.type === type).length;
    expect(await w.until(() => friend.mob(id), 6), 'SETUP').toBe(true);
    for (const p of w.both) p.store.setState({ binds: 2 });
    expect(host.mob(id).remote, 'SETUP: the host\'s').toBeFalsy();
    host.game.methods.GameMethods.damageMob(id, 1, 'physical', 'player');
    host.go({ x: 0, z: 0 });
    expect(await w.until(() => friend.mob(id) && !friend.mob(id).remote, 8), 'SETUP: it went to the friend').toBe(true);
    expect(friend.game.methods.GameMethods.captureMob(id)).toBeTruthy();
    await w.seconds(1);
    expect([squad(host), squad(friend)]).toEqual([1, 1]);
    for (const p of w.both) for (const e of [...p.game.ecs.alliesQuery.entities]) p.game.ecs.ecs.remove(e);
  });

  it('each goes to the other\'s side by one press, and is told why not while the other is in the air', async () => {
    const { host, friend } = w;
    host.go({ x: 0, z: 0 }); friend.go({ x: 90, z: 20 });
    await w.seconds(1);
    for (const [one, other] of [[host, friend], [friend, host]]) {
      const { session } = one.game, to = session.currentPlay().friends[0];
      expect(session.goTo(to.id)).toBe(null);
      const at = one.S().resumeSpawn, there = other.at();
      expect([Math.hypot(at.x - there.x, at.z - there.z) < 1, at.stood]).toEqual([true, true]);
      one.store.setState({ resumeSpawn: null });
      to.grounded = false;
      expect([session.goTo(to.id), one.S().resumeSpawn]).toEqual(['coop.goTo.not', null]);
      Object.assign(to, { grounded: true, y: to.y + 60 });
      expect([session.goTo(to.id), one.S().resumeSpawn], 'on an island of the sky').toEqual(['coop.goTo.up', null]);
    }
  });

  it('a friend\'s squad walks beside them here, and is no monster or ally of this player\'s', async () => {
    const { host, friend } = w;
    const shown = host.game.ecs.companionsQuery.entities;
    const id = friend.spawn('zombie', 5, 0);
    await w.seconds(1);
    const ally = friend.game.methods.GameMethods.captureMob(id);
    expect(ally, 'it is bound').toBeTruthy();
    await w.seconds(1.2);
    expect(host.mob(id)).toBe(undefined);
    expect(shown.map((e) => [e.type, e.isMob, e.isAlly])).toEqual([['zombie', undefined, undefined]]);
    ally.position.x = 9;
    await w.seconds(1.2);
    expect(shown[0].position.x).toBeCloseTo(ally.position.x, 0);
    friend.game.ecs.ecs.remove(ally);
    await w.seconds(0.5);
    expect(shown).toHaveLength(0);
  });
});

describe('what the leader\'s world does, the friend\'s does', () => {
  it('nightfall, the siege and the moments they share', async () => {
    const { host, friend } = w;
    const heard = [], moments = [['siegeWave', 1, 2, [3, 4]], ['siegeBroken', 1, 7], ['hearthLends', 1], ['kindle'], ['dragonSlain', 0]];
    const offs = moments.map(([name]) => friend.game.bus.on(name, (...a) => heard.push([name, ...a.filter((v) => v !== undefined)])));
    const night = host.S().nightCount;
    host.S().setGameTime(599);
    host.S().setGameTime(600);
    host.store.setState({ siege: { night: night + 1, wave: 2, bearings: [0], halfAngles: [0.4], captainId: null, members: [], placing: false } });
    for (const m of moments) host.game.bus.emit(...m);
    await w.seconds(0.3);
    expect(friend.S()).toMatchObject({ isDay: false, nightCount: night + 1, siege: { wave: 2 } });
    expect(heard).toEqual(moments);
    for (const off of offs) off?.();
    host.store.setState({ siege: null });
  });

  it('the dragon: its place, its health and what it winds up', async () => {
    const { host, friend } = w;
    const [{ bossCombat, resetBossCombat }, { dragonFeed }] = [await host.page.load('/src/game/bossCombat.ts'), await friend.page.load('/src/net/dragonFeed.ts')];
    host.store.setState({ bossActive: true, bossHealth: 420 });
    Object.assign(bossCombat, { active: true, health: 420, yaw: 1.2, staggerUntil: host.game.clock.worldNow() + 900, strain: 0.6, strainAt: host.game.clock.worldNow() });
    Object.assign(bossCombat.position, { x: 12.5, y: 33.25, z: -4 });
    await w.seconds(0.4);
    expect(friend.S()).toMatchObject({ bossActive: true, bossHealth: 420 });
    expect(dragonFeed.pose).toMatchObject({ x: 12.5, y: 33.25, z: -4 });
    expect(dragonFeed.pose.yaw).toBeCloseTo(1.2, 2);
    expect(dragonFeed.pose.stagger).toBeGreaterThan(300);
    expect(dragonFeed.pose.strain, 'how near it is to falling').toBeCloseTo(0.6, 2);
    host.game.role.net.dragonMove('roar', [1, 2, 3], 900);
    await w.seconds(0.2);
    expect(dragonFeed.moves).toMatchObject([{ m: 'roar', a: [1, 2, 3], w: 900 }]);
    resetBossCombat(bossCombat);
    host.store.setState({ bossActive: false, bossHealth: 0 });
    await w.seconds(0.2);
    expect(dragonFeed.pose, 'the next dragon would come lying where this one fell').toBe(null);
    dragonFeed.reset();
  });

  it('what the powers put on stage reaches the other, and a flood of it does not', async () => {
    for (const me of w.both) {
      const seen = [], other = me.other, note = [3, 0, 10, 0, -5, 50, 1];
      let told = { o: [1, 40, 2], a: [note] };
      const quiet = { tells: () => null, tellAgain() {}, shows() {}, forget() {}, body: () => null, releaseAll() {} };
      other.game.methods.GameMethods.powers = { ...quiet, shows: (id, t) => seen.push([id, t]) };
      me.game.methods.GameMethods.powers = { ...quiet, tells: () => { const t = told; told = null; return t; } };
      await w.seconds(0.3);
      expect(seen).toEqual([[me.at().id, { o: [1, 40, 2], a: [note] }]]);
      seen.length = 0;
      told = { o: [1, 40, 2], a: [['x', 2], [1], ...Array.from({ length: 900 }, () => note)] };
      await w.seconds(0.3);
      expect(seen[0][1].a.length).toBeLessThanOrEqual(300);
      for (const p of w.both) delete p.game.methods.GameMethods.powers;
    }
  });

  it('a page that turns day and night, or comes and goes before the eye, as fast as it can does not make the other\'s screen flicker', async () => {
    const { host, friend } = w;
    await w.seconds(1.5);
    const from = host.S().gameTime, day = Math.ceil(from / 1200) * 1200 + 300;
    let turns = 0, was = friend.S().isDay, n = 0;
    await w.seconds(3, () => { host.S().setGameTime(day + (n++ % 2) * 600); const now = friend.S().isDay; if (now !== was) turns += 1; was = now; });
    expect(n).toBeGreaterThan(60);
    expect(turns / 2 / 3, 'there and back, each second').toBeLessThanOrEqual(1.4);
    let seen = 0, far = false;
    host.go({ x: 0, z: 0 });
    await w.seconds(1.5);
    await w.seconds(3, () => { if (n++ % 4 === 0) host.go({ x: n % 8 < 4 ? 0 : 80, z: 0 }); const now = friend.friends()[0].x > 40; if (now !== far) seen += 1; far = now; });
    expect(seen / 2 / 3).toBeLessThanOrEqual(1.4);
    host.go({ x: 0, z: 0 });
    await w.seconds(1.5);
    expect(friend.friends()[0].x).toBeCloseTo(0, 0);
  });

  it('a friendly battle: asked, agreed to, fought and won on both screens, with nobody hurt; a wolf breaks it off', async () => {
    const { host, friend } = w;
    const duel = (p) => p.S().duel;
    friend.go({ x: 3, z: 0 });
    for (const p of w.both) p.store.setState({ isPlayerInvincible: () => false });
    await w.seconds(0.5);
    friend.act('duel.ask');
    await w.seconds(0.3);
    const me = friend.at().id;
    expect(duel(host)).toMatchObject({ phase: 'ask', by: me, asked: [0] });
    host.act('duel.answer', true);
    await w.seconds(0.3);
    expect(duel(friend)).toMatchObject({ phase: 'count', in: [me, 0] });
    await w.seconds(4);
    expect(duel(friend).phase).toBe('fight');
    const real = friend.S().playerHealth;
    const swing = (way, kind = 'heavy') => { const at = friend.at(); return friend.game.role.net.swing({ x: at.x, y: at.y - 1, z: at.z }, { x: way, y: 0, z: 0 }, 4.5, 1.6, kind); };
    expect([swing(1), swing(-1)], 'away from them, and at them').toEqual([false, true]);
    await w.seconds(0.4);
    expect(duel(host).hearts).toEqual({ 0: 76, [me]: 100 });
    // The host raises their guard toward the friend: a light blow leaves a quarter of itself, and a fresh guard nothing, and them open.
    const { playerFight } = await host.page.load('/src/fight/playerFight.ts');
    host.S().gameCamera.rotation.set(0, -Math.PI / 2, 0);
    Object.assign(playerFight.me.guard, { up: true, since: 1e4 });
    swing(-1, 'light'); await w.seconds(0.3);
    expect(duel(friend)).toMatchObject({ hearts: { 0: 76 - 9 / 4 }, hit: { a: 'guard' } });
    playerFight.me.guard.since = 0;
    swing(-1); await w.seconds(0.3);
    expect(duel(friend)).toMatchObject({ hearts: { 0: 76 - 9 / 4 }, hit: { a: 'parry' } });
    playerFight.me.guard.up = false;
    swing(-1); await w.seconds(0.3);
    expect(duel(friend).hearts[0], 'one turned away lands no blow at once').toBe(76 - 9 / 4);
    await w.seconds(1);
    for (let i = 0; i < 40 && duel(host)?.phase !== 'over'; i++) { swing(-1); await w.seconds(0.5); }
    await w.seconds(0.3);
    expect(duel(friend)).toMatchObject({ phase: 'over', won: me });
    await w.seconds(8);
    expect([duel(host), duel(friend)]).toEqual([null, null]);
    expect(friend.S().playerHealth).toBe(real);

    // In the Rift or before the Warden the battle was a shield: nothing could hurt the two for as long as it lasted.
    host.act('duel.ask');
    await w.seconds(0.3);
    friend.act('duel.answer', true);
    await w.seconds(0.3);
    friend.S().damagePlayer(30, 'a wolf');
    expect(friend.S().playerHealth).toBeLessThan(real);
    await w.seconds(0.3);
    expect(w.both.map((p) => [duel(p).phase, duel(p).won, duel(p).off, p.S().sparring])).toEqual(Array(2).fill(['over', null, true, false]));
  });
});

/* ---------- 5. what one does with their own page ---------- */

/** What has stopped for `p`, of their time, the world's day, a monster that hunts them and its blows. */
async function stopped(w, p) {
  p.store.setState({ isPlayerInvincible: () => false, playerHealth: p.S().maxHealth, isAlive: true });
  p.other.page.closed || p.other.go({ x: -30, z: -30 });
  p.go({ x: 20, z: 20 });
  const before = { world: p.game.clock.worldNow(), day: p.S().gameTime, };
  const id = p.game.role.leadsWorld() ? p.spawn('zombie', 26, 20) : w.host.spawn('zombie', 26, 20);
  await w.seconds(7);
  const now = p.mob(id);
  const goes = {
    time: p.game.clock.worldNow() - before.world > 6000,
    day: p.S().gameTime - before.day > 4,
    monster: !!now && Math.hypot(now.position.x - 20, now.position.z - 20) < 5, // it waits its turn a few steps off (game/mobBrain.ts)
    blows: p.S().playerHealth < p.S().maxHealth,
  };
  p.store.setState({ isPlayerInvincible: () => true });
  for (const q of w.both) { const m = !q.page.closed && q.mob(id); if (m && !m.remote) q.hit(m, 9999); }
  return Object.keys(goes).filter((k) => !goes[k]).map((k) => `${p.name}'s ${k}`);
}

describe('one leaves the other playing', () => {
  for (const [who, what, away, back] of [
    ['friend', 'opens a panel', (p) => p.pause(), (p) => p.resume()],
    ['host', 'opens a panel', (p) => p.pause(), (p) => p.resume()],
    ['friend', 'looks at another tab', (p) => p.hide(), (p) => p.show()],
    ['host', 'looks at another tab', (p) => p.hide(), (p) => p.show()],
    ['friend', 'lies on the death screen', (p) => p.store.setState({ isAlive: false, playerHealth: 0 }), (p) => p.S().respawn()],
    ['host', 'lies on the death screen', (p) => p.store.setState({ isAlive: false, playerHealth: 0 }), (p) => p.S().respawn()],
  ]) {
    it(`the ${who} ${what}, and comes back`, async () => {
      const me = w[who], other = me.other;
      away(me);
      await w.seconds(1);
      if (what.includes('tab')) expect(me.game.players.players()[0].away, 'their own page knows it').toBe(true);
      expect(await stopped(w, other)).toEqual([]);
      back(me);
      await w.seconds(1);
      expect(await stopped(w, me)).toEqual([]);
      expect([w.host.coop().status, w.friend.coop().status]).toEqual(['open', 'playing']);
    });
  }

  it('the friend leaves, by the door or like a light going out, and comes in again, under a number nobody had', async () => {
    const numbers = [w.friend.at().id];
    for (const go of [(p) => p.game.session.leaveWorld(), (p) => p.page.close(), (p) => p.page.crash()]) {
      const mob = w.host.spawn('cow', 5, 5);
      await w.seconds(0.5);
      go(w.friend);
      expect(await w.until(() => w.host.coop().friends.length === 0, 40), 'the host hears that they are gone').toBe(true);
      expect(w.host.game.players.players()).toHaveLength(1);
      expect(await stopped(w, w.host)).toEqual([]);
      expect(w.host.mob(mob)?.remote).toBeFalsy();
      await w.join();
      numbers.push(w.friend.at().id);
      expect(w.host.friends().map((f) => f.id)).toEqual([w.friend.at().id]);
      expect(await stopped(w, w.friend)).toEqual([]);
    }
    expect(new Set(numbers).size).toBe(4);
  });

  it('the host loads the page again: the friend waits a moment at the door, is let in with no question, and both play on', async () => {
    const { host, friend } = w, { code } = host.coop(), said = [];
    friend.give('Iron Sword', 2).go({ x: 180, z: 40 });
    await w.seconds(0.5);
    const had = friend.bag()['Iron Sword'];
    host.save();
    host.page.close();
    await w.seconds(1);
    expect([friend.coop().status, friend.coop().problem, friend.page.wentTo]).toEqual(['ended', 'back', `?join=${code}`]);
    // Their page is up first, and stands at a door nobody answers.
    const back = await w.openInvite(friend.page.wentTo);
    await w.seconds(8);
    expect(friend.coop()).toMatchObject({ status: 'asking', waits: true });
    await host.open();
    host.game.session.useCoop.subscribe(({ requests }) => { if (requests.length) said.push(requests); });
    expect(await w.until(() => back.playing && friend.coop().status === 'playing' && host.friends().some((f) => f.here && f.seen), 20)).toBe(true);
    await back.playing;
    expect([host.coop().code, said, host.page.notices.map(([key]) => key).filter((key) => key.startsWith('coop.'))]).toEqual([code, [], ['coop.openAgain']]);
    expect(friend.bag()['Iron Sword']).toBe(had);
    expect(friend.at(), 'and stand where they stood, not at the host\'s side').toMatchObject({ x: 180, z: 40 });
    for (const p of w.both) expect(await stopped(w, p)).toEqual([]);
  });

  it('a friend\'s page loads again: they are in again where they stood, with nobody asked; one who went home knocks', async () => {
    const { host, friend } = w, asked = () => host.coop().requests.length, link = `?join=${host.coop().code}`;
    friend.go({ x: 90, z: 30 });
    await w.seconds(0.5);
    friend.page.close();
    await w.seconds(1);
    expect([host.coop().friends, host.coop().news.kind]).toEqual([[], 'page']);
    const back = await w.openInvite(link);
    expect(await w.until(() => back.playing && friend.coop().status === 'playing' && host.friends().some((f) => f.here && f.seen), 20)).toBe(true);
    await back.playing;
    expect(friend.at()).toMatchObject({ x: 90, z: 30 });
    friend.game.session.leaveWorld();
    await w.seconds(1);
    const again = await w.openInvite(link);
    again.knock();
    expect(await w.until(asked, 10)).toBe(true);
  });

  it.each([
    ['their page loads again', () => {}, (p) => p.page.close()],
    ['their phone lets the page go, which was out of sight by then', (p) => p.hide(), (p) => p.page.crash()],
  ])('the host asks for a new code: a friend who is in comes back by it when %s, with nobody asked, to where they stood', async (_, before, go) => {
    const { host, friend } = w, old = host.coop().code;
    friend.go({ x: 70, z: 20 });
    await w.seconds(0.5);
    before(friend);
    await w.seconds(0.5);
    host.game.session.newCode();
    await w.seconds(3);
    const { code } = host.coop();
    expect([code === old, friend.coop().code, friend.page.window.location.search]).toEqual([false, code, `?join=${code}`]);
    go(friend);
    await w.seconds(1);
    const back = await w.openInvite(`?join=${code}`);
    expect(await w.until(() => back.playing && friend.coop().status === 'playing' && host.friends().some((f) => f.here && f.seen), 20)).toBe(true);
    await back.playing;
    expect([host.coop().requests, friend.at()]).toMatchObject([[], { x: 70, z: 20 }]);
  });

  for (const who of ['host', 'friend']) {
    it(`the ${who}'s phone shows another app: the monsters beside the other go on, and after a longer look away the friend is let in again unasked`, async () => {
      const { host, friend } = w, me = w[who], { other } = me, said = [], off = host.game.session.useCoop.subscribe(({ requests }) => { if (requests.length) said.push(requests); });
      other.go({ x: 24, z: 0 });
      friend.go({ x: friend === other ? 24 : 40, z: 0 });
      const id = host.spawn('zombie', 34, 0);
      await w.seconds(0.5);
      me.page.sleep();
      await w.seconds(5);
      expect([!!other.mob(id).remote, Math.abs(other.mob(id).position.x - 24) < 5], 'the other runs it, and it has come').toEqual([false, true]);
      me.page.wake();
      await w.seconds(1);
      expect([host.coop().status, friend.coop().status]).toEqual(['open', 'playing']);
      me.page.sleep();
      await w.seconds(30);
      me.page.wake();
      await w.seconds(1);
      expect([friend.coop().status, friend.coop().problem, host.coop().friends]).toEqual(['ended', 'back', []]);
      expect(host.coop().news.kind, 'nobody went home').toBe('lost');
      const { x } = friend.at();
      const back = await w.openInvite(friend.page.wentTo);
      expect(await w.until(() => back.playing && friend.coop().status === 'playing' && host.friends().some((f) => f.here && f.seen), 20)).toBe(true);
      await back.playing;
      off();
      expect([said, friend.at().x]).toEqual([[], x]);
    });
  }

  it('the friend\'s own line is down for half a minute: the page waits for it, and they are in again unasked', async () => {
    const { host, friend } = w, isIn = (invite) => () => invite.playing && friend.coop().status === 'playing' && host.friends().some((f) => f.here && f.seen);
    await w.seconds(11);
    friend.page.wentTo = null;
    friend.page.unplug();
    await w.seconds(30);
    expect([friend.coop().status, friend.coop().problem, friend.page.wentTo]).toEqual(['ended', 'noline', null]);
    expect(friend.page.tab.getItem('crafty.hostGone'), 'the way back, should they load the page themselves').toBeTruthy();
    friend.page.plug();
    expect(await w.until(() => friend.page.wentTo, 5)).toBe(true);
    const back = await w.openInvite(friend.page.wentTo);
    friend.page.unplug(); // and it is gone once more as the page comes up
    await w.seconds(6);
    friend.page.plug();
    expect(await w.until(isIn(back), 30)).toBe(true);
    await back.playing;
    expect(host.coop().requests).toEqual([]);
  });

  it('the invite open in a second tab: the first says so and stands still, and the second plays on', async () => {
    const { host, friend } = w, tab = player('friend again', w.space, {}, friend.disk);
    // Both by the code of today: the host knows a browser by the code it came in by.
    friend.page.close();
    friend.page.tab.clear();
    await w.join();
    await w.seconds(11);
    friend.page.wentTo = null;
    // Both save by themselves, as a page does: a late one of the first tab's would stop the second (net/boot.tsx saveHome).
    const saves = async (who) => (await who.page.load('/src/game/autosave.ts')).installAutosave(who.store, { save: who.save, doc: who.page.window.document, win: who.page.window });
    await saves(friend);
    const second = await w.openInvite(`?join=${host.coop().code}`, tab);
    if (tab.coop().status === 'idle') second.knock();
    expect(await w.until(() => second.playing && tab.coop().status === 'playing', 30)).toBe(true);
    await second.playing;
    await saves(tab);
    await w.seconds(60);
    expect([friend.coop().status, friend.coop().problem, friend.page.wentTo, tab.coop().status, host.friends().length, tab.S().slotConflict ?? null]).toEqual(['ended', 'elsewhere', null, 'playing', 1, null]);

    // "Play here instead", and that page is shut as the host makes room for it: nobody is left standing there.
    friend.game.session.knockAgain();
    expect(await w.until(() => friend.page.wentTo, 5)).toBe(true);
    await w.openInvite(friend.page.wentTo);
    expect(await w.until(() => tab.coop().problem === 'elsewhere', 30)).toBe(true);
    friend.page.close();
    await w.seconds(5);
    expect(host.friends()).toEqual([]);
    tab.page.close();
    await w.openInvite(`?join=${host.coop().code}`);
    await w.join();
  });

  it.each([
    ['does not come back', 75, () => {}],
    ['comes back to another world', 10, async ({ host }) => { host.page.tab.setItem('crafty.boot', JSON.stringify({ fresh: true })); await host.open(); }],
  ])('a friend whose host %s reads that the world is closed, within %i s', async (_, limit, then) => {
    const { host, friend } = w;
    host.save();
    host.page.close();
    await w.seconds(1);
    const back = await w.openInvite(friend.page.wentTo);
    await then(w);
    expect(await w.until(() => friend.coop().status === 'idle', limit)).toBe(true);
    expect([friend.coop().problem, back.playing]).toEqual(['closed', null]);
    if (host.page.closed) await host.open();
  });

  it('the host closes the world: the friend is told, keeps what they earned, and can come again', async () => {
    const had = w.friend.bag()['Iron Sword'] ?? 0;
    w.friend.give('Iron Sword', 2);
    await w.seconds(0.5);
    w.host.game.session.closeWorld();
    await w.seconds(1);
    expect(w.friend.coop()).toMatchObject({ status: 'ended', problem: 'closed' });
    expect(w.friend.S().visitOver).toBe(true);
    expect(await stopped(w, w.host)).toEqual([]);
    await w.join();
    expect(w.friend.bag()['Iron Sword']).toBe(had + 2);
    expect(await stopped(w, w.friend)).toEqual([]);
  });

  it('the host deletes the world: the friends are told and keep what they earned, and nobody walks into the host\'s next one', async () => {
    const { host, friend } = w, had = friend.bag()['Iron Sword'] ?? 0;
    friend.give('Iron Sword', 1);
    host.save();
    await w.seconds(0.5);
    // As ui/menu/WorldManager.tsx does it.
    host.game.saves.deleteWorld(host.S()._sessionWorldId);
    host.store.setState({ _sessionWorldId: null, _slotDeleted: true });
    host.page.close();
    await w.seconds(1);
    expect(friend.coop()).toMatchObject({ status: 'ended', problem: 'closed' });
    await host.open();
    await w.seconds(1);
    expect(host.coop(), 'the new world is the host\'s alone').toMatchObject({ role: 'solo', status: 'idle' });
    await w.join();
    expect(friend.bag()['Iron Sword']).toBe(had + 1);
  });

  it('a world opened again gives a friend\'s monsters numbers of their own', async () => {
    w.friend.go({ x: 3, z: 3 });
    w.friend.spawn('zombie', 8, 3);
    await w.seconds(1);
    w.host.game.session.closeWorld();
    await w.seconds(1);
    await w.join();
    w.friend.spawn('zombie', 3, 8);
    await w.seconds(1);
    expect(new Set(w.friend.mobs().map((e) => e.id)).size, 'numbers').toBe(2);
  });

  it('a world nobody has come into yet still stops for its host\'s pause', async () => {
    w.friend.page.close();
    await w.until(() => w.host.coop().friends.length === 0);
    w.host.pause();
    await w.seconds(0.5);
    const at = w.host.game.clock.worldNow();
    await w.seconds(2);
    expect(w.host.game.clock.worldNow()).toBe(at);
  });
});

/* ---------- 6. a friend's browser that says anything at all ---------- */

const JUNK = [undefined, null, true, -1, 0, 1.5, 1e99, -1e99, '', 'x'.repeat(5000), '__proto__', [], [[]], {}, { __proto__: null, x: 1e308 }, [null, null, null], [1e99, 1e99, 1e99], ['0_0_0'], [['0_50_0', 9999], ['0_50_0', 'stone'], [1, 2]]];
const FIELDS = {
  hello: ['v'], welcome: ['v', 'id', 'world'], here: [], join: ['f'], left: ['i'], look: ['w', 'l', 'b'], away: ['v'], emote: ['k'], ping: ['p'], pack: ['a'], cast: ['s', 'p', 'd'], act: ['n', 'a'],
  dig: ['c'], cells: ['c', 'b'], stow: ['k', 'r', 'd'], chest: ['k', 'r', 'b'], clock: ['v'], world: ['v'], notice: ['k', 'y'], moment: ['n', 'a'], dragon: ['m', 'a', 'w'],
  mob: ['o', 'm', 'p'], gone: ['id'], give: ['to', 'm', 'p', 'r', 'h', 'a', 'w'], lead: ['id', 'f'], retire: ['id'], hit: ['id', 'd', 'y', 'k', 's', 'l'], kill: ['id', 'b', 'p'], strike: ['id', 'to', 'y', 'd', 'p'], arrow: ['p', 'q'], bound: ['id'], twin: ['id', 'b'],
};
/** The host's world, as far as a friend must not be able to change it. */
const state = ({ S, mobs }) => {
  const s = S();
  return JSON.parse(JSON.stringify({ blocks: [...s.worldBlocks], chests: [...s.chests], missions: s.missions, siege: s.siege, lit: s.litShrines, hearth: s.hearthLit, boss: [s.bossActive, s.bossHealth, s.gameWon], night: s.nightCount, bag: s.inventory, health: s.playerHealth, level: s.level, coins: s.coins, mobs: mobs().map((e) => [e.id, e.health, e.type]) }));
};

describe('when the line of two who play by the relay breaks', () => {
  /** As net/relay.ts goes through a break: the states are gone, and every word comes at once when the line is whole again. */
  function breakLine({ host, friend }) {
    const ends = [host.game.session.currentPlay().link(friend.at().id), friend.game.session.currentPlay().link(0)], kept = [];
    const was = ends.map((l) => [l.onMessage, l.onFast]);
    ends.forEach((l, i) => { l.mends = l.mending = true; l.onMessage = (m) => kept.push(() => was[i][0](m)); l.onFast = () => {}; });
    return () => { ends.forEach((l, i) => { l.mending = false; [l.onMessage, l.onFast] = was[i]; }); for (const word of kept) word(); return kept.length; };
  }

  it('what the friend put away, dug, built and struck meanwhile, and far from where they stood, is done once it is whole; both are shown the break', async () => {
    const { host, friend } = w, ids = Array.from({ length: 12 }, (_, i) => host.spawn('zombie', 8 + (i % 4), Math.floor(i / 4)));
    await chests(w, CHEST);
    friend.give('Diamond', 3);
    for (const id of ids) Object.assign(host.mob(id), { maxHealth: 5000, health: 5000 });
    await w.seconds(1);
    const was = census(w), mend = breakLine(w), life = () => ids.reduce((sum, id) => sum + host.mob(id).health, 0), whole = life();
    for (let i = 0; i < 100; i++) { for (const id of ids) if (friend.mob(id)) friend.game.methods.GameMethods.damageMob(id, 3, 'fireball', 'player-dot'); await w.seconds(0.1); }
    friend.put(CHEST, 'Diamond', 3);
    friend.go({ x: 150, z: 0 });
    const y = Math.floor(friend.at().y), ours = ([k]) => !host.game.methods.GameMethods.mission.ward(...k.split('_').map(Number)), // in some worlds a mission's own stones stand there
      cells = Array.from({ length: 900 }, (_, i) => [`${135 + (i % 30)}_${y}_${Math.floor(i / 30) - 15}`, 3]).filter(ours);
    for (let i = 0; i < 900; i += 300) friend.S().setWorldBlocks(new Map([...friend.S().worldBlocks, ...cells.slice(i, i + 300)]));
    await w.seconds(0.5);
    expect([host.coop().mending, friend.coop().mending]).toEqual([[friend.at().id], [0]]);
    expect(mend(), 'more words than a second is allowed').toBeGreaterThan(1000);
    await w.seconds(1);
    expect(wrong(w, was), 'made or lost').toEqual([]);
    expect(host.chest(CHEST).Diamond).toBe(3);
    for (const p of w.both) expect(cells.filter(([k, v]) => p.S().worldBlocks.get(k) !== v), p.name).toEqual([]);
    expect(whole - life(), 'twelve monsters burned for ten seconds').toBeGreaterThan(0.95 * 12 * 100 * 3);
    expect([host.coop().mending, friend.coop().mending]).toEqual([[], []]);
  });

  it.each([['the line is given up', 'back', 'lost'], ['the relay\'s day is used up', 'relay', 'spent'], ['the friend goes home', 'left', null]])('and when %s instead, what was on its way is back in their bag, and the host is told how they went', async (_, why, news) => {
    const { host, friend } = w;
    await chests(w, CHEST);
    friend.give('Diamond', 3);
    await w.seconds(0.5);
    friend.page.tab.removeItem('crafty.brokeAt');
    await w.seconds(11); // a line that breaks sooner is not gone after
    const was = census(w), ends = [host.game.session.currentPlay().link(friend.at().id), friend.game.session.currentPlay().link(0)];
    breakLine(w);
    friend.put(CHEST, 'Diamond', 3);
    await w.seconds(0.5);
    if (why === 'left') friend.game.session.leaveWorld();
    else for (const l of ends) { l.spent = why === 'relay'; l.close(); }
    await w.seconds(0.5);
    expect(friend.coop().problem).toBe(why);
    expect(wrong(w, was).filter((line) => line.includes(' became ')), 'made or lost').toEqual([]);
    if (news) expect(host.coop().news.kind).toBe(news);
  });

  it('nothing is there twice when it is whole again just after the friend went home', async () => {
    const { host, friend } = w;
    await chests(w, CHEST);
    friend.give('Diamond', 3);
    await w.seconds(0.5);
    const was = census(w), mend = breakLine(w);
    friend.put(CHEST, 'Diamond', 3);
    await w.seconds(3);
    friend.game.session.leaveWorld();
    await w.seconds(0.1);
    mend();
    await w.seconds(0.5);
    expect(host.coop().friends).toEqual([]);
    expect(wrong(w, was).filter((line) => line.includes(' became ')), 'made or lost').toEqual([]);
  });

  it('and a flood is a flood by the relay too', async () => {
    const { host, friend } = w, link = friend.game.session.currentPlay().link(0);
    host.game.session.currentPlay().link(friend.at().id).mends = true;
    for (let i = 0; i < 10000; i++) link.send({ t: 'emote', k: 'wave' });
    expect(await w.until(() => !host.coop().friends.length)).toBe(true);
  });
});

describe('a friend\'s browser that says anything', () => {
  it('changes nothing with words that are not words of the game\'s', async () => {
    const { host, friend } = w;
    host.store.setState({ missions: { bell: FIGHTS.bell.record }, chests: new Map([['3_52_4', { inventory: { stone: 5 }, name: 'Wooden Chest' }]]) });
    const cow = host.spawn('cow', 4, 4);
    host.mob(cow).speed = 0;
    await w.seconds(0.5);
    const was = state(host), link = friend.game.session.currentPlay().link(0);
    for (const [t, fields] of Object.entries(FIELDS)) for (const junk of JUNK) { link.send({ t, ...Object.fromEntries(fields.map((f) => [f, junk])) }); }
    for (const n of [0, 3, 27, 28, 30, 200, 1150, 5000]) link.sendFast(new Uint8Array(n).fill(0xc7).buffer);
    await w.seconds(2);
    expect(state(host)).toEqual(was);
    expect(host.friends()[0]).toMatchObject({ seen: true, alive: true });
    expect(host.page.log.filter(([level]) => level === 'error')).toEqual([]);
    // They are still let play: only what was nonsense is gone.
    expect(host.coop().friends).toHaveLength(1);
  });

  it('nor can the one whose world it is say of the dark what no page may: a step that is none would pay less than nothing, or never end', async () => {
    const { host, friend } = w, link = host.game.session.currentPlay().link(friend.at().id), dark = () => friend.store.getState().dark;
    const good = { step: 3, open: 4, held: [0, 1, 2] };
    link.send({ t: 'world', v: { dark: good } });
    await w.seconds(0.5);
    expect(dark()).toEqual(good);
    for (const bad of [null, {}, { ...good, step: -100 }, { ...good, step: 1e9 }, { ...good, step: 3.5 }, { ...good, open: null }, { ...good, held: 'x' }]) link.send({ t: 'world', v: { dark: bad } });
    await w.seconds(0.5);
    expect(dark()).toEqual(good);
  });

  it('cannot take out a mission\'s own stone, which no pick can', async () => {
    const { host, friend } = w;
    const at = friend.mission('bell').site(), y = at.floor + 12;
    friend.go({ ...placeIn(friend, 'bell') });
    await w.seconds(0.5);
    const cells = [];
    for (let x = Math.floor(at.x) - 14; x < at.x + 14; x++) for (let z = Math.floor(at.z) - 14; z < at.z + 14; z++) if (host.game.ward.wardHere(x, y, z) === 'stone') cells.push([`${x}_${y}_${z}`, 0]);
    expect(cells.length).toBeGreaterThan(10);
    friend.game.session.currentPlay().link(0).send({ t: 'dig', c: cells });
    await w.seconds(0.5);
    expect(cells.filter(([k]) => host.S().worldBlocks.get(k) === 0).length, 'cells whose stone is gone').toBe(0);
  });

  it('gives a monster nothing that pays, and takes none out that it does not run', async () => {
    const { host, friend } = w, link = friend.game.session.currentPlay().link(0);
    const captain = host.spawn('zombie', 20, 0, { siegeRole: 'captain' });
    friend.go({ x: 5000, z: 0 });
    await w.seconds(0.5);
    link.send({ t: 'mob', o: 1, m: { id: 2000001, y: 'zombie', f: { isXPOrb: true, amount: 1e9, isLootDrop: true, elite: 'god', maxHealth: 70, dyingUntil: 1 } }, p: [2, 52, 0] });
    for (const t of ['bound', 'retire', 'kill', 'gone']) link.send({ t, id: captain, p: [0, 52, 0], b: 1 });
    await w.seconds(0.6);
    expect(host.mob(2000001).maxHealth).toBe(70);
    for (const k of ['isXPOrb', 'amount', 'isLootDrop', 'elite', 'dyingUntil']) expect(host.mob(2000001), k).not.toHaveProperty(k);
    expect(host.mob(captain)).toBeTruthy();
  });

  for (const [n, what, flood] of [
    [10000, 'monsters of its own', (i) => ({ t: 'mob', o: 1, m: { id: 1000001 + i, y: 'zombie', f: {} }, p: [0, 52, 0] })],
    [600, 'monsters for the host to run', (i) => ({ t: 'give', to: 0, m: { id: 1000001 + i, y: 'zombie', f: { maxHealth: 60000, damage: 500, speed: 20 } }, p: [2, 52, 0], r: 0, h: 60000, a: true, w: 0 })],
    [2000, 'chests', (i) => ({ t: 'stow', k: `${i % 60}_52_${Math.floor(i / 60)}`, r: { inventory: { stone: 1 } } })],
    [400, 'words in a chest', (i) => ({ t: 'stow', k: '4_52_4', d: { [`any_words_at_all_${i}`]: 1 } })],
    [10000, 'emotes and places', (i) => (i % 2 ? { t: 'emote', k: 'wave' } : { t: 'ping', p: [i, 52, 0] })],
    [10000, 'spells', (i) => ({ t: 'cast', i: 1, s: 'fireball', p: [i % 9, 53, 0], d: [0, 0, 1] })],
    [10000, 'blows from a monster that is not there', (i) => ({ t: 'strike', id: 5e6 + i, to: 0, y: 'leap', d: 500, p: [0, 52, 0] })],
    [10000, 'asks', (i) => ({ t: 'act', n: 'missions.toll', a: { x: i % 9, y: 52, z: 0 } })],
  ]) {
    it(`${n} ${what}, as fast as the link takes them, do not grow the host's world, hurt the host or stop them playing`, async () => {
      const { host, friend } = w;
      host.store.setState({ chests: new Map([['4_52_4', { inventory: { stone: 1 }, name: 'Wooden Chest' }]]), isPlayerInvincible: () => false });
      await w.seconds(0.5);
      const was = state(host), link = friend.game.session.currentPlay().link(0);
      for (let i = 0; i < n;) { for (const until = i + 50; i < until;) link.send(flood(i++)); await w.seconds(0.1); }
      await w.seconds(1);
      expect(host.coop().friends, 'they are still here').toHaveLength(1);
      expect(host.S().playerHealth, 'the host is hurt').toBe(was.health);
      expect(host.mobs().length, 'monsters').toBeLessThan(130);
      expect([...host.S().chests.values()].flatMap((c) => Object.keys(c.inventory)).filter((item) => !NAMES.includes(item))).toEqual([]);
      expect(host.S().chests.size, 'chests').toBeLessThan(1500);
      friend.game.session.leaveWorld();
      await w.seconds(1);
      expect(await stopped(w, host)).toEqual([]);
    });
  }

  it('and is shown the door for ten thousand in one breath, whatever they are', async () => {
    const { host, friend } = w, link = friend.game.session.currentPlay().link(0);
    for (let i = 0; i < 10000; i++) link.send({ t: 'emote', k: 'wave' });
    expect(await w.until(() => !host.coop().friends.length)).toBe(true);
    expect(await stopped(w, host)).toEqual([]);
  });
});

describe('the way home with the pup', () => {
  it('waits for the friend who won it while their phone loads the page anew, and is theirs to end and be paid for', async () => {
    const { host, friend } = w;
    host.store.setState({ missions: { pup: { ...FIGHTS.pup.record, pack: true, pet: true } } });
    host.go({ x: 0, z: 0 });
    friend.go(FIGHTS.pup.at(friend));
    await w.seconds(1);
    friend.save();
    const { coins } = friend.S();
    friend.page.close();
    await w.seconds(3);
    expect(!!record(host, 'pup').done, 'ended by the host, who stood at the Hearth all along').toBe(false);
    await w.join(); // back where they stood, and then home
    friend.go({ x: 2, z: 2 });
    await w.seconds(1);
    expect([record(host, 'pup').done, friend.S().coins - coins, friend.S().missionCard?.id]).toEqual([true, 200, 'mission.pup.card.done']);
  });
});
