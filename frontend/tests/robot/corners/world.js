// world.js: what is built, dug, flown, climbed and saved, where two ways of doing it meet.
import { seedClimate, surfaceBlockAt } from '../../../src/world/climate.ts';
import { FIRST_WORLD_SEED } from '../../../src/world/worldSeed.ts';
import { BLOCK_ID } from '../../../src/world/blockIds.ts';
import { liveSiege } from '../../../src/game/cutSiege.ts';
import { SEA_LEVEL } from '../../../src/world/oceanProfile.ts';
import { MAST } from '../../../src/ship/shipShape.ts';
import { palmSpots } from '../../../src/sea/pirateSea.ts';
import { DUNGEON_FLOOR_Y } from '../../../src/world/dungeonStamp.ts';
import { SEED } from './tools.js';
import { S, body, count, eyes, far, mobs } from '../page/see.js';
import { landAt, onDeck, onHull, roomOf, sea, shrineOf } from './places.js';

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
  await t.lay(); await t.seconds(0.35);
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

/** The nearest warm spring of the first world, for the robot's own land has none. */
const spring = () => { seedClimate(FIRST_WORLD_SEED); const at = { x: 1112, z: 488, y: surfaceBlockAt(1112, 488).groundY + 0.5 }; seedClimate(SEED); return at; };
const GIANT = { ember: 100, heart: 'giant', won: ['giant'] }, DRAGON = { ember: 100, heart: 'dragon', won: ['dragon'] };
/** What a press of Talk is offered for now: 'ship', 'fish', 'talk'... or null. */
const act = (t) => t.byId('act-prompt')?.dataset.act ?? null;
const offers = (t, what, s = 2.5) => t.soon(() => act(t) === what, s);
const hull = () => { const { x, y, z, yaw } = eyes().ship.hull(); return { x, y, z, yaw }; };
const aboard = () => eyes().ship.aboard();
/** Metres the hero's soles are over her waterline. */
const overKeel = () => body().feet - hull().y;
/** On the cove's dock, `m` metres in from its end, looking out to sea. */
const dock = (m, more = {}) => { const { cove } = sea(42), { to, y, yaw } = cove.dock; return { ...more, at: { x: to.x + Math.sin(yaw) * m, z: to.z + Math.cos(yaw) * m, y, yaw } }; };
/** The dock's planks come a moment after the land: once the hero stands on them. */
const onDock = async (t) => t.ok(await t.soon(() => eyes().ship.hull() && t.hero()?.grounded && Math.abs(body().feet - t.spot.y) < 0.6, 14), `the hero stands at ${body().feet.toFixed(1)}, and the dock at ${t.spot.y}`);
/** Her wheel in the hero's hands, by Talk. */
async function takeWheel(t) {
  if (!t.ok(await t.soon(aboard, 12), 'the hero is not aboard her')) return false;
  await t.soon(() => S().shipState === 'near', 4);
  await t.talk();
  return t.ok(await t.soon(() => S().shipState === 'wheel', 3), `Talk beside her wheel, and it is not in the hero's hands (${S().shipState})`);
}

export const world = [
  {
    id: 'world-wanderer', proves: ['world-wanderer'], from: { at: 'home', time: 60 }, limit: 420,
    does: 'the walking giant keeps off the village; asleep it is walked against, slept under and climbed, and nobody is stuck in it; awake it carries whoever is on its back',
    async play(player, _s, t) {
      const giant = () => eyes().giant(), b = () => S().playerRigidBodyRef.current, from = (p, a, r) => ({ x: p.x + Math.sin(a) * r, z: p.z + Math.cos(a) * r });
      if (!t.ok(await t.soon(() => giant()?.walk, 30), 'it has no way to walk')) return;
      const { walk } = giant(), near = Math.min(...Array.from({ length: walk.long }, (_, m) => Math.hypot(walk.path[m * 4], walk.path[m * 4 + 1])));
      t.ok(near > 150, `it comes within ${near.toFixed(0)} m of the fire`);
      const asleep = walk.rests[0].at / (walk.long / 1800) + 80, { live } = giant();
      // Before it lies down somebody stands in the middle of its bed, and is there as it does.
      live.clock = asleep; await t.seconds(0.2); const bed = { x: giant().x, z: giant().z }, heads = giant().heads;
      live.clock = asleep - 78; await t.put(bed); await t.seconds(0.5);
      live.clock = asleep; await t.seconds(1.5); await t.picture?.('giant-over-one');
      const free = async (what, s = 16) => { // whoever runs one way, and then another, gets out
        for (let k = 0; k < 8; k++) {
          const a = (k * 5 * Math.PI) / 4;
          const at = { ...body() }; t.look(a + heads, 0); t.hands.move({ f: 1 }); t.hands.run?.(true);
          const out = await t.soon(() => { t.hands.jump(Math.floor(performance.now() / 400) % 3 === 0); return far(body(), at) > 14; }, s / 2); t.hands.jump(false); t.hands.move();
          if (out) return true;
        }
        t.ok(false, `${what}: stuck at ${JSON.stringify(body())}, the giant at ${JSON.stringify(bed)}`); return false;
      };
      await free('under it as it lay down');
      // Against it from all round, and away again.
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2, s = from(bed, a, 62); await t.put(s); t.lookAt({ x: bed.x, y: body().y + 1, z: bed.z }); t.hands.move({ f: 1 }); await t.soon(() => far(body(), bed) < 8, 11); t.hands.move();
        const at = far(body(), bed); if (i === 0) await t.picture?.('giant-before-one'); await free(`from the side ${i}, ${at.toFixed(0)} m from its middle`, 12);
      }
      // Up the ladder, and off with it.
      const r = giant().rungs; await t.put({ x: r.x + r.ox * 3, z: r.z + r.oz * 3 }); await t.seconds(0.3);
      t.lookAt({ x: r.x, y: body().y + 0.6, z: r.z }); await t.seconds(0.2); await t.picture?.('giant-ladder'); t.hands.move({ f: 1 });
      const up = await t.soon(() => { if (body().y < giant().y + 8 && far(body(), r) > 0.8) t.lookAt({ x: r.x, y: body().y + 0.6, z: r.z }); return giant().on(body()) && t.hero()?.grounded && body().y > r.y + r.top - 1; }, 60); t.hands.move(); await t.picture?.('giant-topped');
      if (!t.ok(up, `nobody came up: ${JSON.stringify([body(), r.y, r.top])}`)) return;
      t.look(Math.atan2(r.ox, r.oz), 0); t.hands.move({ f: 1 }); await t.seconds(1.6); t.hands.move(); await t.seconds(0.6);
      const was = { ...body() }, health = S().playerHealth; live.clock = asleep + 250;
      for (let k = 0; k < 160; k++) { live.clock += 0.55; await t.seconds(0.25); if (k === 90) await t.picture?.('giant-rides'); if (!giant().on(body())) break; }
      t.ok(giant().on(body()) && far(body(), was) > 5 && body().y > was.y + 20, `it left them ${far(body(), was).toFixed(0)} m from where it lay: ${JSON.stringify([body(), giant().x, giant().z, giant().doing])}`);
      t.ok(S().playerHealth >= health - 1, 'the ride hurt');
      live.clock = null;
    },
  },
  {
    id: 'world-warm-spring', proves: ['world-warm-spring'], from: () => ({ at: { ...spring(), yaw: 0 }, save: (d) => { d.game_state.worldSeed = FIRST_WORLD_SEED; } }), limit: 200,
    does: 'the terraces of a warm spring are climbed from the clear ground up to the vent, and nobody who comes down in a pool or between two of them is stuck there',
    async play(_p, _s, t) {
      const m = spring(), free = async (what) => { // whoever runs one way, and then another, gets out
        for (let k = 0; k < 6; k++) {
          const at = { ...body() }; t.look((k * 5 * Math.PI) / 4, 0); t.hands.move({ f: 1 }); t.hands.run?.(true);
          const out = await t.soon(() => { t.hands.jump(Math.floor(performance.now() / 400) % 3 === 0); return far(body(), at) > 9; }, 6); t.hands.jump(false); t.hands.move();
          if (out) return true;
        }
        return t.ok(false, `${what}: stuck at ${JSON.stringify(body())}, the spring at ${m.x}, ${m.z}`);
      };
      for (let i = 0; i < 12; i++) {
        const a = i * 2.4, r = 7 + i * 1.5, p = { x: m.x + Math.sin(a) * r, z: m.z + Math.cos(a) * r };
        await t.put({ ...p, y: m.y + 13 }); await t.soon(() => t.hero()?.grounded, 6); if (i === 4) await t.picture?.('spring-in-a-pool');
        if (!await free(`come down ${r.toFixed(0)} m out`)) return;
      }
      // Up from the clear ground to where the hill is highest: its back is away from the fire, turned a little.
      let best = null;
      for (let i = -2; i <= 2; i++) { const a = Math.atan2(m.x, m.z) + i * 0.35, p = { x: m.x + Math.sin(a) * 14.4, z: m.z + Math.cos(a) * 14.4 }; await t.put({ ...p, y: m.y + 14 }); await t.soon(() => t.hero()?.grounded, 5); if (!best || body().feet > best.feet) best = { ...p, feet: body().feet }; }
      t.ok(best.feet > m.y + 8, `the hill is ${(best.feet - m.y).toFixed(1)} m high`);
      await t.put({ x: m.x, z: m.z, y: m.y + 0.5 }); t.hands.move({ f: 1 });
      const up = await t.soon(() => { t.lookAt({ x: best.x, y: body().y + 1, z: best.z }); t.hands.jump(Math.floor(performance.now() / 350) % 2 === 0); return body().feet > best.feet - 1.5; }, 40); t.hands.jump(false); t.hands.move(); await t.picture?.('spring-topped');
      t.ok(up, `nobody came up: ${(body().feet - m.y).toFixed(1)} m of ${(best.feet - m.y).toFixed(1)}`);
    },
  },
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
      const seen = new Set(mobs()), before = seen.size, near = [];
      t.wild();
      await t.watch(() => { for (const m of mobs()) if (!seen.has(m)) { seen.add(m); if (!m.isNPC && !m.isAlly && !m.passive && far(m.position, body()) < 14) near.push(m); } }, 60);
      t.is(near.map((m) => `${m.type} ${far(m.position, body()).toFixed(0)} m`), [], 'came up by the lantern in a minute');
      t.ok(seen.size > before, 'nothing came up anywhere');
      return { came: seen.size - before };
    },
  },
  {
    id: 'world-kite-verbs', proves: ['world-kite-dodge', 'world-kite-attack-air', 'powers-spell-swimming', 'fight-mix-kite-attack'], from: { gear: KITE },
    does: 'under the kite a dodge slips aside, a spell and a blow go, and the flight goes on',
    async play(_p, _s, t) {
      if (!t.ok(await fly(t), 'the kite never opened')) return;
      t.hands.dodge(true); await t.step(2); t.hands.dodge(false); await t.seconds(0.4);
      t.ok(await flies(t), 'the dodge folded the kite');
      const paid = await t.spends(() => t.cast('fire'));
      t.ok(paid > 5, `no spell from under the kite: ${paid} mana paid of ${S().mana.toFixed(0)}, ${t.hero().doing || 'on foot'}, input ${t.hero().ready ? 'on' : 'off'}`);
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
      if (!t.ok(off, 'the mount stopped at the edge')) return;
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
    id: 'world-hook-button', proves: ['world-hook-button'], hands: ['touch'], from: {}, page: true, // the button never goes again: a page that has seen a hook keeps it, and the game opens a world on a page of its own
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
    id: 'world-little-ones', proves: ['world-first-creature'], from: { at: 'home', time: 'morning' }, reload: true, limit: 120,
    does: 'by day three young ones come to the fire of a hero who has no creature; the one stroked stays, is filmed and is given a name, and both are there after a reload',
    async play(player, _s, t) {
      const young = () => eyes().mobs.world.entities.filter((e) => String(e.id).startsWith('home_little_')), sits = () => { const y = young(); return y.length === 3 && y.every((e) => Math.hypot(e.position.x - 0.5, e.position.z + 3.9) < 4) && y; };
      if (!t.ok(await t.soon(sits, 30), `not three of them at the fire: ${young().map((e) => e.type)}`)) return null;
      const one = sits()[1];
      await player.walk(one.position, { within: 1.8, limit: 20, fight: false, what: 'the little one' });
      const asks = () => /little|小/i.test(t.prompt() ?? '');
      for (let i = 0; i < 12 && !asks(); i++) { if (far(one.position, body()) > 2.2) await player.walk(one.position, { within: 1.8, limit: 8, fight: false, what: 'the little one' }); t.lookAt(one.position); await t.seconds(0.4); } // it may still be on its way to its place
      if (!t.ok(asks(), `beside it the button says "${t.prompt()}"`)) return null;
      const { films } = player.tally; // the player sees to a film by itself, and may have done before the next line
      await t.talk();
      t.ok(await t.soon(() => S().missionShot || player.tally.films > films, 2), 'no film of it');
      t.is(S().squad.map((a) => a.type), [one.type], 'the squad');
      if (!t.ok(await t.soon(() => S().showPupName, 9), 'its name was never asked for')) return null;
      const idea = document.querySelector('[data-testid="pup-name-ideas"] button:nth-of-type(2)')?.textContent;
      await t.tap('[data-testid="pup-name-ideas"] button:nth-of-type(2)', 'the second idea');
      await t.tap('[data-testid="pup-name-keep"]', 'the button that keeps it');
      t.ok(await t.soon(() => !S().showPupName, 3), 'the page stays open');
      t.is(S().squad[0]?.name, idea, 'its name');
      t.ok(await t.soon(() => !young().length, 20), 'the others never went home');
      return { type: one.type, name: idea };
    },
    async after(_p, _s, t, was) { t.ok(await t.soon(() => S().squad[0]?.name === was.name && S().squad[0]?.type === was.type, 8), `after the reload the squad is ${JSON.stringify(S().squad)}`); },
  },
  {
    id: 'world-ride-a-creature', proves: ['world-creature-mount'], from: { squad: ['glacimane'] }, limit: 90,
    does: 'the last shape of a creature carries its player at a gallop, faster than any legs, and the same key sets them down beside it',
    async play(player, _s, t) {
      const lynx = () => [...eyes().mobs.world.entities].find((e) => e.isAlly && e.type === 'glacimane');
      if (!t.ok(await t.soon(lynx, 12), 'it never came')) return null;
      // It keeps some steps behind whoever leads it.
      for (let i = 0; i < 8 && !lynx().carries; i++) {
        if (far(lynx().position, body()) > 2.2) await player.walk(lynx().position, { within: 2, limit: 8, fight: false, what: 'the lynx' });
        t.lookAt(lynx().position); await t.seconds(0.2); if (t.prompt()) await t.talk(); await t.seconds(0.6);
      }
      if (!t.ok(lynx().carries, `beside it the button says "${t.prompt()}"`)) return null;
      const a = body();
      t.hands.move({ f: 1 }); await t.seconds(2.5);
      const gone = far(a, body()), under = far(lynx().position, body());
      player.still();
      t.ok(gone > 14, `${gone.toFixed(1)} m in two and a half seconds`);
      t.ok(under < 1.5, `it runs ${under.toFixed(1)} m from its rider`);
      await t.seconds(1.5);
      await t.talk();
      t.ok(await t.soon(() => !lynx().carries, 2), 'they are not let down');
      return { gone, under };
    },
  },
  {
    id: 'world-two-on-one-screen', proves: ['world-creature-played'], hands: ['keys'], from: { squad: ['rimelet'] }, limit: 90,
    does: 'somebody beside the player runs one of their creatures by the arrow keys, leaps and strikes with it, and the hero stands still the while',
    async play(_p, _s, t) {
      const it = () => [...eyes().mobs.world.entities].find((e) => e.isAlly && e.type === 'rimelet');
      if (!t.ok(await t.soon(it, 12), 'it never came')) return null;
      const hero = body(), from = { ...it().position }, m = S().gameCamera.matrixWorld.elements;
      t.hands.hold('ArrowRight', true); await t.seconds(1.5); t.hands.hold('ArrowRight', false);
      const { x, z } = it().position, right = (x - from.x) * m[0] + (z - from.z) * m[2];
      t.ok(it().played && right > 5, `the right arrow took it ${right.toFixed(1)} m to the right`);
      await t.seconds(0.4);
      const low = it().position.y;
      t.hands.key('ShiftRight');
      t.ok(await t.soon(() => it().position.y > low + 0.6, 1), 'it does not leap');
      await t.seconds(1);
      const e = t.foe('zombie', { at: { x: it().position.x + 1.4, z: it().position.z }, still: true, hp: 900 });
      await t.seconds(0.3);
      const had = e.health;
      for (let i = 0; i < 4; i++) { t.hands.key('Enter'); await t.seconds(0.6); }
      t.ok(e.health < had, 'four blows of it, and the foe has felt none');
      t.ok(far(hero, body()) < 0.5, `the hero went ${far(hero, body()).toFixed(1)} m`);
      await t.picture?.('two');
      return { right, hurt: had - e.health };
    },
  },
  {
    id: 'world-tansy', proves: ['world-play-child'], from: { time: 'night', night: 2, hearth: 'lit' }, limit: 90,
    does: 'a child is hurt by nothing and hunted by nobody, and strikes all the same',
    async play(player, _s, t) {
      await t.page('bag');
      const her = t.byId('hero-tansy');
      if (!t.ok(her, 'she is not among the heroes')) return null;
      if (t.hands.kind === 'pad') her.click(); else t.hands.tap(her, 'Tansy');
      await t.seconds(0.4);
      await player.close();
      const e = t.foe('zombie', { d: 4, hp: 400 }), had = S().playerHealth;
      await t.seconds(5);
      t.ok(!e.isAggro, 'the husk hunts her');
      t.is(S().playerHealth, had, 'her health');
      const stands = post(t, { d: 1.9 });
      for (let i = 0; i < 4 && !(lost(stands) > 0); i++) { t.lookAt(t.chest(stands)); await t.strike(); await t.seconds(0.6); }
      t.ok(lost(stands) > 0, 'her blows do nothing');
      await t.page('bag');
      const first = t.byId('hero-warden');
      if (t.hands.kind === 'pad') first.click(); else t.hands.tap(first, 'the Warden');
      await player.close();
      return { health: S().playerHealth };
    },
  },
  {
    id: 'world-own-steps', proves: ['world-own-steps'], from: {}, limit: 90,
    does: 'the flowers chosen in the bag come up where the hero runs, and what a lord has not left them yet cannot be chosen',
    async play(player, _s, t) {
      const press = async (id) => { const el = t.byId(id); if (!t.ok(el, `no ${id} on the page`)) return; el.scrollIntoView({ block: 'center' }); await t.seconds(0.2); if (t.hands.kind === 'pad') el.click(); else t.hands.tap(el, id); await t.seconds(0.3); };
      await t.page('bag');
      await press('hero-look');
      await press('step-frost');
      t.is(t.byId('step-frost')?.getAttribute('aria-pressed'), 'false', 'the frost of a lord they never beat is on');
      await press('step-flowers');
      await player.close();
      t.look(0, 0);
      t.hands.move({ f: 1 }); await t.seconds(2);
      const grew = eyes().trod();
      t.hands.move();
      t.is(grew.join(), 'flowers', 'what came up in their steps');
      await t.seconds(4);
      t.is(eyes().trod().length, 0, 'kinds that stand four seconds after');
      return { grew };
    },
  },
  {
    id: 'world-dance', proves: ['world-dance'], from: {}, limit: 200,
    does: 'the hero dances with nobody else there, to a tune, until they walk on; and one not learnt yet is not danced',
    async play(player, _s, t) {
      const danced = () => eyes().hero()?.doing ?? '';
      const open = async () => { if (t.hands.kind === 'keys') t.hands.key('KeyY'); else if (t.hands.kind === 'pad') t.hands.press('left'); else await t.tap('[data-testid="dance-open"]', 'the note'); await t.seconds(0.3); t.ok(t.byId('dances'), 'no dances to choose from'); };
      const choose = async (n, id) => { if (t.hands.kind === 'keys') t.hands.key(`Digit${n}`); else await t.tap(`[data-testid="dance-${id}"]`, id); await t.seconds(0.3); };
      await open();
      await choose(9, 'top');
      t.is(danced(), '', 'the ninth night has not been held, and its dance');
      await choose(1, 'jig');
      t.is(danced(), 'dance.jig', 'what the hero does');
      t.ok(await t.soon(() => eyes().tune(), 8), 'no tune plays');
      await t.seconds(2);
      t.is(danced(), 'dance.jig', 'what the hero does two seconds on');
      await t.run({ f: 1 }, 0.6);
      t.is(danced(), '', 'as they walk on');
      return { tune: eyes().tune() };
    },
  },
  {
    id: 'world-road-folk', proves: ['world-road-folk'], from: {}, limit: 200,
    does: 'the pedlar on the road mends a hurt hero once, and the singer teaches a dance to who dances with her',
    async play(player, _s, t) {
      const met = {}; // each is one of four by its number (src/game/settlers.ts)
      for (let i = 0; i < 16 && !(met[2] && met[3]); i++) { const e = t.foe('villager', { d: 7, side: (i % 5) * 3 - 6, still: true }); met[e.id % 4] ??= e; await t.seconds(0.2); }
      if (!t.ok(met[2] && met[3], 'SETUP: sixteen came, and no pedlar or no singer')) return;
      const by = async (e) => { const { x, z } = e.position; await t.put({ x, z: z + 2 }); t.lookAt({ x, y: body().feet + 1.4, z }); };
      S().healPlayer(-S().playerHealth / 2);
      const hurt = S().playerHealth;
      await by(met[2]);
      t.ok(await t.soon(() => S().playerHealth > hurt + S().maxHealth * 0.3, 12), 'the pedlar gave nothing');
      await by(met[3]);
      t.ok(await t.soon(() => met[3].sings && eyes().tune(), 12), 'she sings nothing');
      if (t.hands.kind === 'keys') t.hands.key('KeyY'); else if (t.hands.kind === 'pad') t.hands.press('left'); else await t.tap('[data-testid="dance-open"]', 'the note');
      await t.seconds(0.3);
      if (t.hands.kind === 'keys') t.hands.key('Digit1'); else await t.tap('[data-testid="dance-jig"]', 'jig');
      t.ok(await t.soon(() => (localStorage.getItem('crafty.dances') ?? '').includes('shuffle'), 20), 'she taught nothing');
      return { taught: localStorage.getItem('crafty.dances') };
    },
  },
  {
    id: 'world-tree-falls', proves: ['world-tree-jungle'], from: {}, limit: 90,
    does: 'a tree falls to a few blows and pays its wood',
    async play(player, _s, t) {
      const near = t.trees().map(([x, y, z]) => ({ x, y, z })).sort((a, b) => far(a, body()) - far(b, body()))[0];
      if (!t.ok(near, 'no tree in the land that is loaded')) return;
      await t.put({ x: near.x, z: near.z + 1.9 });
      const wood = count('wood'), stands = () => t.trees().some(([x, , z]) => Math.hypot(x - near.x, z - near.z) < 0.6);
      let blows = 0;
      for (; blows < 9 && count('wood') === wood; blows++) { t.lookAt({ x: near.x, y: body().feet + 1.1, z: near.z }); await t.strike(); await t.seconds(0.7); }
      t.ok(await t.soon(() => count('wood') > wood, 4), `${blows} blows, and no wood`);
      t.ok(await t.soon(() => !stands(), 4), 'the tree stands');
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
  // ---- the ship
  {
    id: 'world-crows-nest', proves: ['world-ship-crows-nest'], from: () => onDeck(42, { out: 60 }),
    does: 'whoever comes down on her crow\'s nest from the air stands in it, eleven metres over her deck, and steps off it onto the deck unhurt',
    async play(_p, _s, t) {
      if (!t.ok(await t.soon(aboard, 12), 'the hero is not aboard her')) return;
      await t.put({ ...onHull(hull(), MAST.x + 0.78, MAST.z), y: hull().y + MAST.nest + 3 }); // beside the mast, on whose tip one can stand as well
      if (!t.ok(await t.soon(aboard, 4), `nobody stands on her: the hero is ${overKeel().toFixed(1)} m over the water`)) return;
      const held = await t.watch(overKeel, 2);
      t.ok(Math.min(...held.slice(15)) > MAST.nest - 0.6, `they fell through it to ${Math.min(...held).toFixed(1)} m`);
      // A step and no run: in the second that the fall lasts a hero at full speed is over her bow and in the sea.
      const mast = () => far(body(), onHull(hull(), MAST.x, MAST.z));
      t.look(hull().yaw, 0); t.hands.move({ f: 1 });
      const off = await t.soon(() => overKeel() < MAST.nest - 0.3, 2);
      t.hands.move();
      if (!t.ok(off, 'they cannot step off it')) return;
      t.ok(await t.soon(() => overKeel() < 4 && t.hero().grounded, 4), `they never came down: ${overKeel().toFixed(1)} m over the water, ${t.hero().doing || 'on foot'}`);
      t.ok(aboard(), `off the nest they missed her deck, ${mast().toFixed(1)} m from the mast`);
      t.is(S().playerHealth, t.was.health, 'health');
    },
  },
  {
    id: 'world-fall-on-deck', proves: ['world-ship-board-land', 'world-mix-kite-sea-landing'], from: () => onDeck(42, { out: 60 }),
    does: 'a fall of forty metres onto her deck ends on it, at any speed, and not in the hull or the sea',
    async play(_p, _s, t) {
      if (!t.ok(await t.soon(aboard, 12), 'the hero is not aboard her')) return;
      for (const [x, z, what] of [[1.2, 0.4, 'her waist'], [0.9, 5.4, 'her quarterdeck']]) {
        await t.put({ ...onHull(hull(), x, z), y: hull().y + 42 });
        t.ok(await t.soon(() => aboard() && t.hero().grounded, 6), `falling on ${what} the hero came to be ${overKeel().toFixed(1)} m over the water, ${t.hero().doing || 'on foot'}`);
        await t.seconds(0.5);
        t.between(overKeel(), 1, 3.4, `metres over the water on ${what}`);
      }
      t.is(S().playerHealth, t.was.health, 'health');
    },
  },
  {
    id: 'world-beast-on-deck', proves: ['world-mix-form-ship'], from: () => onDeck(42, { out: 60, ember: 100, heart: 'beast' }),
    does: 'R on her deck wakes no beast, keeps the fire, and says why',
    async play(_p, _s, t) {
      if (!t.ok(await t.soon(aboard, 12), 'the hero is not aboard her')) return;
      const said = await t.heard(() => t.wake(), 2);
      t.is(S().beastFormActive, false, 'a beast on her deck');
      t.is(S().ember, 100, 'the fire');
      t.ok(said.length > 0, 'and no word says why');
      t.ok(aboard(), 'the hero is off her');
      return { said };
    },
  },
  {
    id: 'world-giant-at-wheel', proves: ['world-mix-awaken-wheel'], from: () => onDeck(42, { out: 60, wheel: true, ...GIANT }),
    does: 'R with her wheel in hand keeps the fire, wakes nobody and says to let go first; and once it is let go the giant wakes',
    async play(_p, _s, t) {
      if (!await takeWheel(t)) return;
      const said = await t.heard(() => t.wake(), 2);
      t.is(t.hero().body, null, 'the body at the wheel');
      t.is(S().ember, 100, 'the fire');
      if (t.hands.kind !== 'touch') t.ok(said.length > 0, 'R does nothing and says nothing');
      await t.talk();
      t.ok(await t.soon(() => S().shipState !== 'wheel', 3), 'the wheel cannot be let go');
      await t.seconds(0.4); await t.wake();
      t.ok(await t.soon(() => t.hero().body === 'giant', 2), 'off the wheel a full fire wakes no giant');
      return { said };
    },
  },
  {
    id: 'world-giant-beside-ship', proves: ['world-ship-form-refused'], from: () => dock(8, GIANT), limit: 120,
    does: 'beside her the hero is offered to climb aboard, a giant is not, and a press takes no giant aboard',
    async play(_p, _s, t) {
      if (!await onDock(t)) return;
      t.lookAt({ ...hull(), y: hull().y + 6 });
      if (!t.ok(await offers(t, 'ship', 4), `beside her the prompt is ${act(t) ?? 'empty'}`)) return;
      await t.wake();
      if (!t.ok(await t.soon(() => t.hero().body === 'giant', 2), 'no giant came of a full fire')) return;
      await t.seconds(1);
      const words = await t.watch(() => act(t), 2);
      t.ok(!words.includes('ship'), 'a giant is offered to climb aboard');
      if (t.hands.kind !== 'touch') { await t.press('KeyG'); await t.seconds(0.8); }
      t.is(aboard(), false, 'a giant on her deck');
      t.is(S().shipState === 'wheel', false, 'at her wheel');
    },
  },
  {
    id: 'world-dock-line', proves: ['world-fish-shore-ship-call'], from: () => dock(2),
    does: 'on the end of the dock beside her, a look down at the water offers the line and a look up offers the ship; the press does the one that is offered',
    async play(_p, _s, t) {
      if (!await onDock(t)) return;
      t.look(t.spot.yaw, 0.15);
      t.ok(await offers(t, 'ship', 4), `looking up beside her the prompt is ${act(t) ?? 'empty'}`);
      t.look(t.spot.yaw, -0.38);
      if (!t.ok(await offers(t, 'fish', 4), `looking down at the water the prompt is ${act(t) ?? 'empty'}`)) return;
      await t.talk(); await t.seconds(0.4);
      t.is(S().fishing, true, 'a line in the water');
      t.is(aboard(), false, 'the press for the line took the hero aboard');
    },
  },
  {
    id: 'world-ship-bell', proves: ['world-ship-bell'], from: () => dock(2, { save: (d) => { const { x, z, yaw } = sea(42).cove.berth; d.game_state.ship = { x: x - Math.sin(yaw) * 170, z: z - Math.cos(yaw) * 170, yaw }; } }),
    does: 'the bell on the dock\'s end brings a ship that was left far out back to her berth',
    async play(_p, _s, t) {
      const { berth } = sea(42).cove;
      if (!await onDock(t)) return;
      if (!t.ok(far(hull(), berth) > 120, `she lies ${far(hull(), berth).toFixed(0)} m from her berth already: this says nothing`)) return;
      t.look(t.spot.yaw, 0.15);
      if (!t.ok(await offers(t, 'ship', 6), `by the bell the prompt is ${act(t) ?? 'empty'}`)) return;
      await t.talk();
      t.ok(await t.soon(() => far(hull(), berth) < 6, 6), `after the bell she lies ${far(hull(), berth).toFixed(0)} m from her berth`);
    },
  },
  {
    id: 'world-ship-meets-wall', proves: ['world-mix-ship-built-wall'], limit: 120,
    from: () => onDeck(42, { out: 60, wheel: true, save: (d, _at, ship) => { for (let x = -11; x <= 11; x++) { const p = onHull(ship, x, -32); for (let y = SEA_LEVEL - 2; y <= SEA_LEVEL + 3; y++) d.world_data.blocks.push([`${Math.floor(p.x)}_${y}_${Math.floor(p.z)}`, BLOCK_ID.stone]); } } }),
    does: 'a wall that players built in the sea stops the ship like a shore, and she backs off it again',
    async play(_p, _s, t) {
      if (!await takeWheel(t)) return;
      const a = hull();
      t.hands.move({ f: 1 }); await t.seconds(7);
      const m = far(a, hull());
      t.hands.move();
      t.between(m, 8, 25, 'metres she made toward a wall 32 m ahead of her middle');
      t.is(S().shipState, 'wheel', 'her wheel after the bump');
      const b = hull();
      t.hands.move({ f: -1 }); await t.seconds(4); t.hands.move();
      t.ok(far(b, hull()) > 2, `she backed off ${far(b, hull()).toFixed(1)} m: she is held at the wall`);
      return { m };
    },
  },
  {
    id: 'world-spells-under-way', proves: ['powers-mix-ridge-ship'], from: () => onDeck(42, { out: 60, wheel: true }), limit: 120,
    does: 'on the deck of a ship under way a ridge of ice, a ball of fire and a blow leave the sailor on their feet aboard her',
    async play(_p, _s, t) {
      if (!await takeWheel(t)) return;
      t.hands.move({ f: 1 }); await t.seconds(5); t.hands.move();
      await t.talk();
      if (!t.ok(await t.soon(() => S().shipState !== 'wheel', 3), 'the wheel cannot be let go')) return;
      const a = hull();
      t.look(hull().yaw, 0);
      let on = [];
      const paid = await t.spends(async () => { on = await t.during(() => aboard(), async () => { await t.cast('frost', 0.6); await t.seconds(1.2); await t.cast('fire'); await t.seconds(0.4); await t.strike(); await t.seconds(0.6); await t.jump(); }, 1.4); }, 0);
      t.ok(far(a, hull()) > 5, `she made only ${far(a, hull()).toFixed(1)} m meanwhile: this says nothing`);
      t.ok(paid > 30, `ice and fire on her deck took ${paid.toFixed(0)} mana`); // 26 for the ridge, 10 for the ball
      t.ok(on.every(Boolean), 'the hero was swept off her');
      t.is(S().playerHealth, t.was.health, 'health');
    },
  },
  // ---- the shore and the land
  {
    id: 'world-palm-stands', proves: ['world-sea-palm-solid'],
    from: () => { const { cove } = sea(42), all = palmSpots(sea(42)).filter((p) => far(p, cove) < 80), flat = (p) => Math.abs(landAt(p.x + 3, p.z).y - landAt(p.x, p.z).y) < 2 && !landAt(p.x + 3, p.z).wet && !all.some((q) => q !== p && far(q, { x: p.x + 1.5, z: p.z }) < 2.6), p = all.find(flat) ?? all[0]; return { at: { x: p.x + 3, z: p.z, yaw: Math.PI / 2 }, palm: p }; },
    does: 'a palm on the pirate shore stops whoever walks into it, as any tree does',
    async play(_p, _s, t) {
      await t.soon(() => eyes().ship.hull(), 10); await t.seconds(2); // their trunks come with the cove
      const p = palmSpots(sea(42)).sort((a, b) => far(a, t.spot) - far(b, t.spot))[0];
      t.between(far(p, body()), 1.5, 5, 'metres to the palm at first');
      t.lookAt({ x: p.x, y: body().y, z: p.z }); await t.step(2);
      t.hands.move({ f: 1 });
      const least = Math.min(...await t.watch(() => far(p, body()), 2.2));
      t.hands.move();
      t.ok(least < 1.6, `the hero never came to it: ${least.toFixed(1)} m`);
      t.ok(least > 0.42, `they walked through its trunk: ${least.toFixed(2)} m from its middle`);
    },
  },
  {
    id: 'world-room-prize', proves: ['world-room-reward'], from: {}, limit: 150,
    does: 'a sealed room under the land has guards, and once the last of them has fallen its altar gives up a crate, a relic and coins',
    async play(_p, _s, t) {
      const at = roomOf(42, t.spot.x, t.spot.z);
      await t.put({ x: at.x + 2, z: at.z + 4, y: DUNGEON_FLOOR_Y });
      if (!t.ok(Math.abs(body().feet - DUNGEON_FLOOR_Y) < 1.5, `the hero stands at ${body().feet.toFixed(1)}: not in the room`)) return;
      const guards = () => mobs().filter((m) => !m.isNPC && !m.isAlly && m.health > 0 && !m.dyingUntil && far(m.position, at) < 8 && Math.abs(m.position.y - DUNGEON_FLOOR_Y) < 5);
      if (!t.ok(await t.soon(() => guards().length > 0, 8), 'nobody guards it')) return;
      await t.seconds(2.5);
      let were = guards().length;
      const crates = () => (S().cratesOut ?? 0) + count('Weapon Crate'), had = crates(), won = () => Object.keys(S().missions.rooms ?? {}).length;
      t.is(won(), 0, 'rooms won before a blow');
      // The world lets in three monsters a second, whoever asks for them (src/systems/spawnMob.ts): one of the group may come after the first have fallen.
      for (let i = 0, quiet = 0; i < 90 && !won() && quiet < 12; i++) {
        const e = guards().sort((a, b) => far(a.position, body()) - far(b.position, body()))[0];
        if (!e) { quiet += 1; await t.seconds(0.5); continue; }
        quiet = 0; were = Math.max(were, guards().length);
        t.set({ playerHealth: S().maxHealth }); e.health = Math.min(e.health, 5);
        t.lookAt(t.chest(e));
        if (far(e.position, body()) > 2.4) await t.run({ f: 1 }, 0.25); else { await t.strike(); await t.seconds(0.4); }
      }
      if (!t.ok(!guards().length, `${guards().length} of ${were} guards stand after ninety steps and blows`)) return;
      t.ok(won() > 0, 'six seconds after the last of its guards the room is not won');
      t.ok(await t.soon(() => crates() > had, 4), 'its altar gave no crate');
      return { were };
    },
  },
  {
    id: 'world-walled-fire', proves: ['world-mix-siege-build', 'foes-night-stuck-marcher'], limit: 240,
    from: { at: { x: -50.5, z: -4.5, yaw: -Math.PI / 2 }, time: 640, night: 1, save: (d) => { for (let x = -7; x <= 7; x++) for (let z = -11; z <= 3; z++) { const m = Math.hypot(x, z + 4); if (m > 4.3 && m < 5.6) for (const y of [52, 53, 54]) d.world_data.blocks.push([`${x}_${y}_${z}`, BLOCK_ID.stone]); } } },
    does: 'a ring of blocks round the Hearth does not make the night harmless: who finds no way in to the fire comes for the hero, fifty metres off',
    async play(_p, _s, t) {
      const night = () => mobs().filter((m) => m.siegeRole && !m.isAlly && m.health > 0 && !m.dyingUntil), whole = () => t.set({ playerHealth: S().maxHealth });
      t.set({ siege: liveSiege({ night: 1, wave: 2, felled: [] }, S()) });
      const goes = () => night().filter((m) => !m.hunts);
      if (!t.ok(await t.soon(() => { whole(); return goes().length > 1; }, 16), 'in the first two waves nobody goes for the fire')) return;
      const two = goes().slice(0, 2);
      two.forEach((e, i) => { Object.assign(e.position, { x: -7.5, y: 52.5, z: -5 + i * 2 }); e.health = e.maxHealth = 9000; });
      // The night has just begun and the rest of it stands still: a lord comes soon after the last wave, or late in the night, and then all stand back for it.
      const rest = () => { whole(); for (const m of night()) if (!two.includes(m)) m.isStatic = true; };
      await t.watch(rest, 10);
      t.ok(two.every((e) => far(e.position, { x: 0.5, z: -3.9 }) > 4), 'one of them is through the wall and at the fire');
      t.is(S().hearthFlame, 1, 'the flame behind its wall');
      const came = await t.soon(() => { rest(); return two.some((e) => far(e.position, body()) < 6); }, 85);
      t.ok(came, `95 seconds later they stand ${two.map((e) => far(e.position, body()).toFixed(0)).join(' and ')} m from the hero: a wall ends the night`);
    },
  },
  {
    id: 'world-giant-in-a-room', proves: ['world-mix-giant-ladder'], limit: 90,
    from: { ...GIANT, at: 'floor', half: 14, build: (put) => { for (let x = -4; x <= 4; x++) for (let z = -4; z <= 4; z++) { put(x, 5, z); if (Math.max(Math.abs(x), Math.abs(z)) === 4 && !(z === -4 && Math.abs(x) < 2)) for (const y of [1, 2, 3, 4]) put(x, y, z); } } },
    does: 'a giant who wakes in a room four metres high goes through none of its walls, walks out by the door, and is no prisoner in it after',
    async play(_p, _s, t) {
      const y0 = body().feet;
      t.look(0, 0);
      await t.wake();
      if (!t.ok(await t.soon(() => t.hero().body === 'giant', 2), 'no giant came of a full fire')) return;
      await t.seconds(1);
      for (const way of [{ s: 1 }, { s: -1 }, { f: -1 }]) {
        await t.run(way, 1.3);
        t.ok(Math.abs(body().x - t.spot.x) < 4 && body().z - t.spot.z < 4, `pressing on a wall he stands at ${(body().x - t.spot.x).toFixed(1)}, ${(body().z - t.spot.z).toFixed(1)} of it`);
      }
      t.ok(Math.abs(body().feet - y0) < 0.7, `his soles are ${(body().feet - y0).toFixed(1)} m over the floor`);
      const c = { x: t.spot.x, y: body().y, z: t.spot.z };
      for (let i = 0; i < 12 && far(body(), c) > 0.6; i++) { t.lookAt(c); await t.run({ f: 1 }, 0.12); }
      t.look(0, 0); await t.run({ f: 1 }, 2);
      t.ok(body().z < t.spot.z - 5, `after two seconds through the door he is ${(t.spot.z - body().z).toFixed(1)} m on`);
    },
  },
  // ---- the kite, the hook and the wings
  {
    id: 'world-kite-film', proves: ['world-mix-film-in-flight'], from: { gear: KITE },
    does: 'a film that begins in flight holds the kite where it is, and the flight goes on after it',
    async play(_p, _s, t) {
      if (!t.ok(await fly(t, 45), 'the kite never opened')) return;
      const a = body(), eye = { x: a.x + 6, y: a.y + 2, z: a.z + 6 };
      t.set({ missionShot: { at: t.now(), cuts: [{ from: eye, look: { ...a }, ms: 3000 }], hero: true } });
      // The film is watched, or tapped away after a second, within this one step.
      const seen = (await t.during(() => (S().missionShot ? body() : null), () => t.step(1), 0)).filter(Boolean), b = seen.at(-1);
      t.is(S().missionShot, null, 'the film');
      t.ok(seen.length > 15, `the film was on for ${seen.length} frames: this says nothing`);
      t.ok(far(a, b) < 4 && Math.abs(a.y - b.y) < 3, `through the film the hero went ${far(a, b).toFixed(0)} m on and ${(a.y - b.y).toFixed(0)} m down`);
      t.hands.move({ f: 1 }); await t.seconds(0.3);
      t.ok(await flies(t), 'after the film the kite is folded');
      t.hands.move();
      t.is(S().playerHealth, t.was.health, 'health');
    },
  },
  {
    id: 'world-kite-storm-step', proves: ['world-mix-storm-kite'], from: { gear: KITE },
    does: 'the storm step under the kite throws the hero on through the air, and they come down unhurt and ready',
    async play(_p, _s, t) {
      if (!t.ok(await fly(t, 45), 'the kite never opened')) return;
      t.look(t.yaw(), 0);
      let at = [];
      const paid = await t.spends(async () => { at = await t.during(() => body(), () => t.cast('storm', 0.6), 0.5); }, 0);
      const leap = Math.max(...at.slice(12).map((b, i) => far(b, at[i]))); // in 0.4 s, in which the kite alone makes under 8 m
      t.ok(paid > 20, `the held press took ${paid.toFixed(0)} mana: no storm step`); // 12 for the bolt that begins it and 14 for the step
      t.ok(leap > 12, `the most the hero made in 0.4 s was ${leap.toFixed(1)} m`);
      t.hands.move();
      t.ok(await t.soon(() => t.hero().grounded || t.hero().doing === 'swim', 24), 'they never came down');
      t.is(S().playerHealth, t.was.health, 'health');
      t.ok(await t.soon(() => t.hero().ready, 3), 'on the ground they cannot fight');
    },
  },
  {
    id: 'world-kite-plunge', proves: ['fight-mix-kite-fold-plunge'], from: { gear: KITE },
    does: 'a press after the kite is folded is the plunge, and it lands the hero unhurt',
    async play(_p, _s, t) {
      if (!t.ok(await fly(t, 40), 'the kite never opened')) return;
      t.hands.move();
      await t.jump(); await t.seconds(0.3);
      t.hands.primary(true); await t.step(2); t.hands.primary(false);
      const did = (await t.watch(() => t.hero().move, 0.6)).filter((c, i, l) => c && c !== l[i - 1]);
      t.ok(did.some((c) => c.startsWith('fall')), `the press after the fold was ${did.join(', ') || 'nothing'}`);
      t.ok(await t.soon(() => t.hero().grounded || t.hero().doing === 'swim', 14), 'they never came down');
      t.is(S().playerHealth, t.was.health, 'health');
    },
  },
  {
    id: 'world-hook-twice', proves: ['world-hook-hang-again'],
    from: { gear: HOOK, at: 'floor', half: 18, build: (put) => { for (let y = 1; y <= 13; y++) { for (let x = -4; x <= 4; x++) put(x, y, -12); for (let z = -10; z <= 2; z++) put(13, y, z); } } },
    does: 'who hangs on the hook throws it again from there, and hangs at the next wall; a step back lets go',
    async play(_p, _s, t) {
      const y = body().feet;
      if (t.hands.kind === 'touch' && !t.ok(await t.soon(() => t.byId('touch-hook'), 2), 'no hook button on the screen')) return;
      const toss = async () => { t.hands.hook(true); await t.step(3); t.hands.hook(false); };
      t.lookAt({ x: t.spot.x, y: y + 6, z: Math.floor(t.spot.z) - 11 }); await t.seconds(0.3);
      await toss();
      if (!t.ok(await t.soon(() => t.hero().doing === 'hang' && body().feet > y + 2.5 && Math.abs(body().z - (Math.floor(t.spot.z) - 11)) < 1.6, 5), 'the first throw left the hero hanging nowhere')) return;
      await t.seconds(0.6);
      t.lookAt({ x: Math.floor(t.spot.x) + 13, y: y + 8, z: Math.floor(t.spot.z) - 4 }); await t.seconds(0.4);
      await toss();
      t.ok(await t.soon(() => t.hero().doing === 'hang' && body().x > t.spot.x + 10, 6), `after a second throw the hero is ${(body().x - t.spot.x).toFixed(1)} m along and ${t.hero().doing || 'on foot'}`);
      await t.seconds(0.5);
      await t.run({ f: -1 }, 0.4);
      t.ok(await t.soon(() => t.hero().grounded, 5), 'a step back does not let go');
      t.is(S().playerHealth, t.was.health, 'health');
    },
  },
  {
    id: 'world-hook-to-dragon', proves: ['powers-mix-dragon-hook'],
    from: { ...DRAGON, gear: HOOK, at: 'floor', half: 18, build: (put) => { for (let x = -4; x <= 4; x++) for (let y = 1; y <= 12; y++) put(x, y, -15); } },
    does: 'the Dragon woken while the hook hauls the hero is free of the line and flies',
    async play(_p, _s, t) {
      if (t.hands.kind === 'touch' && !t.ok(await t.soon(() => t.byId('touch-hook'), 2), 'no hook button on the screen')) return;
      t.lookAt({ x: t.spot.x, y: body().feet + 7, z: Math.floor(t.spot.z) - 14 }); await t.seconds(0.3);
      t.hands.hook(true); await t.seconds(0.25);
      await t.wake(); t.hands.hook(false);
      if (!t.ok(await t.soon(() => t.hero().body === 'dragon', 2), 'no dragon came of a full fire on the line')) return;
      await t.seconds(1);
      t.look(Math.PI, 0.1);
      const a = body();
      await t.run({ f: 1 }, 2);
      t.ok(far(a, body()) > 14, `in two seconds away from the wall the dragon came ${far(a, body()).toFixed(1)} m: the line holds it`);
    },
  },
  {
    id: 'world-dragon-outruns-land', proves: ['world-mix-dragon-unloaded', 'fight-dragon-fly', 'fight-dragon-end-high'], from: DRAGON, limit: 150,
    does: 'a dragon who flies one way till its time is up comes down unhurt on the land there, and not through it or at home',
    async play(_p, _s, t) {
      await t.wake();
      if (!t.ok(await t.soon(() => t.hero().body === 'dragon', 2), 'no dragon came of a full fire')) return;
      t.look(0, 0.45); t.hands.move({ f: 1 }); await t.seconds(3); t.look(0, 0.02);
      await t.soon(() => !t.hero().body, 26);
      t.hands.move();
      t.ok(await t.soon(() => t.hero().grounded || t.hero().doing === 'swim', 16), 'they never came down');
      await t.seconds(0.5);
      const land = t.landAt(body().x, body().z);
      t.ok(far(body(), t.spot) > 120, `the flight ended ${far(body(), t.spot).toFixed(0)} m from where it began`);
      t.ok(body().feet > Math.min(land.y, SEA_LEVEL) - 2.5, `they are ${(land.y - body().feet).toFixed(1)} m under the land`);
      t.is(S().isAlive, true, 'alive');
      t.is(S().playerHealth, t.was.health, 'health');
      return { m: Math.round(far(body(), t.spot)) };
    },
  },
];
