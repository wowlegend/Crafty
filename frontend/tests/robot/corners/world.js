// world.js: what is built, dug, flown, climbed and saved, where two ways of doing it meet.
import { S, body, count, eyes, far, mobs } from '../page/see.js';

const post = (t, more = {}) => t.foe('zombie', { still: true, hp: 9000, d: 4, ...more });
const lost = (e) => e.maxHealth - e.health;
const KITE = { glider: true, flown: true }, HOOK = { ...KITE, won: ['hook'] };
/** The cells that were not there before. */
const news = (before) => [...S().worldBlocks].filter(([k, v]) => before.get(k) !== v);
/** Lay the block in hand on the ground before the feet; the cell it went into, as [key, id], or null. */
async function lay(t, pitch = -0.75) {
  const had = new Map(S().worldBlocks);
  t.look(t.yaw(), pitch); await t.seconds(0.25);
  if (t.hands.kind === 'touch' && !t.byId('touch-use')) return null;
  t.hands.use(); await t.seconds(0.35);
  return news(had)[0] ?? null;
}
const middle = (key) => { const [x, y, z] = key.split('_').map(Number); return { x: x + 0.5, y: y + 0.5, z: z + 0.5 }; };
/** The way the body goes now, m/s: along the ground and down. */
async function pace(t) { const a = body(); await t.seconds(0.3); const b = body(); return { along: far(a, b) / 0.3, down: (a.y - b.y) / 0.3 }; }
/** In the air under the kite, `up` metres over the start. */
async function fly(t, up = 40) {
  await t.lift(up);
  t.hands.move({ f: 1 });
  for (let i = 0; i < 4; i++) {
    await t.seconds(0.25); await t.jump(); await t.seconds(0.7);
    const p = await pace(t);
    if (p.along > 9 && p.down < 9) return true;
  }
  return false;
}
const flies = async (t) => { const p = await pace(t); return p.along > 8 && p.down < 10; };

export const world = [
  ...['iron', 'gold', 'diamond', 'cactus', 'glass', 'lantern', 'snow'].map((block) => ({
    id: `world-block-${block}`, proves: [{ cactus: 'world-build-block-cactus' }[block] ?? 'world-build-block-iron'], from: { at: 'floor', half: 8, block, bag: { [block]: 3 } },
    does: `${block} is laid as itself, costs one, and comes back when it is broken`,
    async play(_p, _s, t) {
      const cell = await lay(t);
      if (!t.ok(cell, 'nothing was laid')) return;
      t.is(count(block), 2, `${block} left`);
      for (let i = 0; i < 8 && S().worldBlocks.get(cell[0]) === cell[1]; i++) { t.lookAt(middle(cell[0])); await t.step(1); await t.strike(); await t.seconds(0.45); }
      t.ok(S().worldBlocks.get(cell[0]) !== cell[1], 'eight blows did not break it');
      t.ok(await t.soon(() => count(block) === 3, 3), `${block} owned after it was broken: ${count(block)}`);
    },
  })),
  {
    id: 'world-built-is-kept', proves: ['world-dig-saved'], from: { block: 'dirt', bag: { dirt: 20 } }, reload: true, limit: 90,
    does: 'what was dug and built is there after the page was closed and opened again',
    async play(_p, _s, t) {
      const had = new Map(S().worldBlocks), laid = [];
      for (const yaw of [0, 1.6, 3.1]) { t.look(yaw, 0); const c = await lay(t, -0.6); if (c) laid.push(c); }
      t.look(4.6, -1); await t.seconds(0.2); await t.strike(); await t.seconds(0.6);
      const all = news(had);
      t.ok(laid.length === 3, `three presses laid ${laid.length} blocks`);
      t.ok(all.length > laid.length, 'a blow at the ground dug nothing');
      return { cells: all, dirt: count('dirt'), at: body() };
    },
    async after(_p, _s, t, was) {
      for (const [k, v] of was.cells) t.is(S().worldBlocks.get(k), v, `the block at ${k}`);
      t.is(count('dirt'), was.dirt, 'dirt owned');
      t.ok(far(body(), was.at) < 1.5, `the hero stands ${far(body(), was.at).toFixed(1)} m from where they were`);
    },
  },
  {
    id: 'world-lantern-ward', proves: ['world-build-lantern-ward'], from: { time: 'night', night: 3, wild: true, block: 'lantern', bag: { lantern: 2 } }, limit: 120,
    does: 'at night no monster comes up out of the ground within 16 m of a lantern',
    async play(_p, _s, t) {
      if (!t.ok(await lay(t), 'the lantern was not laid')) return;
      const seen = new Set(mobs()), near = [];
      t.wild();
      await t.watch(() => { for (const m of mobs()) if (!seen.has(m)) { seen.add(m); if (!m.isNPC && !m.isAlly && !m.passive && far(m.position, body()) < 14) near.push(m); } }, 60);
      t.is(near.map((m) => `${m.type} ${far(m.position, body()).toFixed(0)} m`), [], 'came up by the lantern in a minute');
      return { came: seen.size };
    },
  },
  {
    id: 'world-kite-verbs', proves: ['world-kite-dodge', 'world-kite-attack-air', 'powers-spell-swimming', 'fight-mix-kite-attack'], from: { gear: KITE },
    does: 'under the kite a dodge slips aside, a spell and a blow go, and the flight goes on',
    async play(_p, _s, t) {
      if (!t.ok(await fly(t), 'the kite never opened')) return;
      t.hands.dodge(true); await t.step(2); t.hands.dodge(false); await t.seconds(0.4);
      t.ok(await flies(t), 'the dodge folded the kite');
      const mana = S().mana;
      await t.cast('fire'); await t.seconds(0.2);
      t.ok(S().mana < mana - 5, 'no spell from under the kite');
      await t.strike(); await t.seconds(0.4);
      t.ok(await flies(t), 'after a spell and a blow the kite is folded');
      t.hands.move();
    },
  },
  {
    id: 'world-kite-beast', proves: ['powers-mix-beast-kite', 'fight-mix-beast-kite-midair'], from: { gear: KITE, ember: 100, heart: 'beast' },
    does: 'R under the kite: the hero becomes the beast, falls, and lands unhurt',
    async play(_p, _s, t) {
      if (!t.ok(await fly(t, 35), 'the kite never opened')) return;
      await t.wake(); t.hands.move();
      t.ok(await t.soon(() => S().beastFormActive, 4), 'no beast came of a full fire in the air');
      t.ok(await t.soon(() => t.hero().grounded || t.hero().doing === 'swim', 14), 'the beast never came down');
      t.is(S().playerHealth, t.was.health, 'health');
    },
  },
  {
    id: 'world-saved-in-flight', proves: ['world-mix-save-in-air', 'fight-load-in-air'], from: { gear: KITE }, reload: true, limit: 90,
    does: 'a page closed in flight opens with the hero over the same place, falling, and they land unhurt',
    async play(_p, _s, t) {
      t.ok(await fly(t, 45), 'the kite never opened');
      await t.seconds(1);
      return { at: body(), health: S().playerHealth };
    },
    async after(_p, _s, t, was) {
      t.ok(far(body(), was.at) < 30, `the hero is ${far(body(), was.at).toFixed(0)} m from where the page was closed`);
      t.ok(await t.soon(() => t.hero()?.grounded || t.hero()?.doing === 'swim', 20), 'they never came down');
      await t.seconds(0.4);
      t.is(S().isAlive, true, 'alive');
      t.ok(S().playerHealth >= was.health - 1, `it cost ${(was.health - S().playerHealth).toFixed(0)} health`);
      const y = t.landAt(body().x, body().z).y;
      t.ok(body().feet > y - 1.5, `they are ${(y - body().feet).toFixed(1)} m under the ground`);
    },
  },
  {
    id: 'world-saved-in-saddle', proves: ['fight-load-in-air'], from: { pup: { stage: 3 } }, reload: true, limit: 90,
    does: 'a page closed in the saddle opens with the hero on the ground, on foot, and the pup beside them',
    async play(_p, _s, t) {
      t.ok(await t.mountUp(), 'nobody got into the saddle');
      t.look(0, 0); t.hands.move({ f: 1 }); await t.seconds(1.5); t.hands.move();
      return { at: body() };
    },
    async after(_p, _s, t, was) {
      t.ok(far(body(), was.at) < 3, `the hero is ${far(body(), was.at).toFixed(1)} m from there`);
      t.ok(await t.soon(() => t.hero()?.grounded, 5), 'they stand on nothing');
      t.ok(await t.soon(() => t.hero()?.ready, 6), 'on foot they cannot fight');
      t.ok(await t.mountUp(), 'the pup is not there to be ridden again');
    },
  },
  {
    id: 'world-mount-cliff', proves: ['world-mount-cliff'], from: { at: 'floor', half: 9, pup: { stage: 3 } },
    does: 'ridden off a cliff fifty metres high, mount and rider land together, unhurt',
    async play(_p, _s, t) {
      if (!t.ok(await t.mountUp(), 'nobody got into the saddle')) return;
      const y0 = body().feet;
      t.look(0, 0); t.hands.move({ f: 1 });
      const off = await t.soon(() => body().feet < y0 - 3, 8);
      t.hands.move();
      if (!off) { t.say('the mount stopped at the edge'); return; }
      let still = 0, was = y0;
      await t.watch(() => { const y = body().feet; still = Math.abs(y - was) < 0.01 ? still + 1 : 0; was = y; }, 8);
      t.ok(still > 10, 'eight seconds later they are falling still');
      t.is(t.hero().doing, 'ride', 'the hero is');
      t.is(S().playerHealth, t.was.health, 'health');
    },
  },
  {
    id: 'world-hook-ledge', proves: ['world-hook-mob', 'world-hook-mark'],
    from: { gear: HOOK, at: 'floor', half: 18, build: (put) => { for (let x = -3; x <= 3; x++) for (let z = -13; z <= -11; z++) for (let y = 1; y <= 7; y++) put(x, y, z); } },
    does: 'the hook goes past a monster in the way, bites the top of a wall, and brings the hero up there',
    async play(_p, _s, t) {
      const e = post(t, { d: 5 }), y0 = body().feet;
      t.lookAt({ x: t.spot.x, y: y0 + 6.5, z: Math.floor(t.spot.z) - 10 }); await t.seconds(0.4);
      if (t.hands.kind === 'touch' && !t.ok(t.byId('touch-hook'), 'no hook button on the screen')) return;
      t.hands.hook(true);
      const up = await t.soon(() => body().feet > y0 + 3.5, 5);
      t.hands.hook(false);
      t.ok(up, `the hook brought the hero ${(body().feet - y0).toFixed(1)} m up`);
      t.is(lost(e), 0, 'taken by the monster under the line');
      t.ok(await t.soon(() => t.hero().grounded, 5), 'the hero hangs there for ever');
    },
  },
  {
    id: 'world-hook-button', proves: ['world-hook-button'], hands: ['touch'], from: {},
    does: 'the hook\'s button comes on the screen as the hook is won',
    async play(_p, _s, t) {
      t.ok(!t.byId('touch-hook'), 'a hook button before there is a hook');
      t.set({ travelGear: HOOK });
      t.ok(await t.soon(() => t.byId('touch-hook'), 1.5), 'no button a second and a half after the hook is won');
    },
  },
  {
    id: 'world-fish-and-bag', proves: ['world-fish-page-open'], from: { at: 'shore' },
    does: 'with a line in the water the bag can be opened and closed, and the line is still out',
    async play(player, _s, t) {
      t.look(t.spot.yaw, -0.25); await t.seconds(0.6);
      for (let i = 0; i < 6 && !S().fishPrompt; i++) { t.hands.move({ f: 1 }); await t.seconds(0.2); t.hands.move(); await t.seconds(0.4); }
      if (!t.ok(S().fishPrompt, `no word of fishing at the water's edge: "${t.prompt()}"`)) return;
      await t.talk(); await t.seconds(0.6);
      if (!t.ok(S().fishing, 'the press cast no line')) return;
      await t.page('bag'); await t.seconds(4); await player.close();
      t.ok(S().fishing, 'the line is gone after the bag was closed');
      const p = t.ahead(-2.2), e = t.foe('zombie', { at: { x: p.x, z: p.z }, hp: 9000 });
      t.ok(await t.soon(() => S().playerHealth < t.was.health - 0.5, 12), 'whoever fishes is struck by nobody');
      t.hands.move({ f: -1 }); await t.seconds(1.2); t.hands.move();
      t.look(t.yaw() + Math.PI, 0); await t.seconds(0.4);
      for (let i = 0; i < 4 && !lost(e); i++) { t.lookAt(t.chest(e)); await t.strike(); await t.seconds(0.5); }
      t.ok(lost(e) > 0, 'with a foe behind, four presses after walking off strike nobody');
    },
  },
  {
    id: 'world-dusk-far-off', proves: ['world-mix-first-night-far', 'world-day-wild-night'], from: { time: 594, night: 1, paid: 1 }, limit: 90,
    does: 'dusk falls on a hero far from home: the first night begins all the same',
    async play(_p, _s, t) {
      const said = await t.heard(() => t.seconds(6), 4);
      t.is(S().isDay, false, 'day still');
      t.is(S().nightCount, 2, 'nights begun');
      t.ok(S().siege, 'no night of monsters came of it');
      return { said };
    },
  },
  {
    id: 'world-settler-struck', proves: ['world-village-settler-hurt'], from: {},
    does: 'a settler cannot be cut down by the hero',
    async play(_p, _s, t) {
      const e = t.foe('villager', { d: 2, speed: 0 });
      t.lookAt(t.chest(e, 1)); await t.step(2);
      for (let i = 0; i < 4; i++) { await t.strike(); await t.seconds(0.4); }
      await t.cast('fire'); await t.seconds(0.8);
      t.ok(t.up(e), 'four cuts and a fireball killed a settler');
    },
  },
  {
    id: 'world-tree-falls', proves: ['world-tree-jungle'], from: {}, limit: 90,
    does: 'a tree falls to a few blows and pays its wood',
    async play(player, _s, t) {
      const near = t.trees().map(([x, y, z]) => ({ x, y, z })).sort((a, b) => far(a, body()) - far(b, body()))[0];
      if (!t.ok(near, 'no tree in the land that is loaded')) return;
      await t.put({ x: near.x, z: near.z + 1.9 });
      const wood = count('wood'), trees = t.trees().length;
      let blows = 0;
      for (; blows < 9 && count('wood') === wood; blows++) { t.lookAt({ x: near.x, y: body().feet + 1.1, z: near.z }); await t.strike(); await t.seconds(0.7); }
      t.ok(await t.soon(() => count('wood') > wood, 4), `${blows} blows, and no wood`);
      t.ok(t.trees().length < trees || blows < 9, 'the tree stands');
      player.still();
      return { blows, wood: count('wood') - wood };
    },
  },
  {
    id: 'world-beast-reloads', proves: ['powers-mix-heart-panel'], from: { ember: 100, heart: 'beast' }, reload: true, limit: 90,
    does: 'a page closed in a beast\'s body opens with the hero in their own, able to fight',
    async play(_p, _s, t) {
      await t.wake();
      t.ok(await t.soon(() => S().beastFormActive, 4), 'no beast came of a full fire');
      await t.seconds(1);
      return { at: body() };
    },
    async after(_p, _s, t, was) {
      t.is(S().beastFormActive, false, 'a beast still');
      t.ok(far(body(), was.at) < 2, `${far(body(), was.at).toFixed(1)} m from there`);
      t.ok(await t.soon(() => t.hero()?.ready, 8), 'the hero is not ready to fight');
      const e = post(t, { d: 2.2 });
      t.lookAt(t.chest(e)); await t.strike(); await t.seconds(0.7);
      t.ok(lost(e) > 0, 'the first blow after it touched nobody');
    },
  },
  {
    id: 'world-many-loads', proves: ['foes-dungeon-reload'], from: { squad: ['zombie'], pup: { stage: 2 } },
    does: 'a world loaded in the middle of another leaves one squad, one pup and no monster of the last',
    async play(_p, _s, t) {
      await t.soon(() => mobs().some((m) => m.isAlly), 8);
      post(t, { d: 5 });
      await t.start({ squad: ['zombie'], pup: { stage: 2 } });
      await t.seconds(5);
      t.is(mobs().filter((m) => m.isAlly && m.health > 0).length, 1, 'of the squad');
      t.is(S().squad.length, 1, 'in its book');
      t.is(eyes().hero().doing, '', 'the hero is');
    },
  },
];
