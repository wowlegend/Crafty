// foes.js: monsters, creatures bound and wild, the pup, the dragon and the night, where a story does not lead.
import { blightHeartSite } from '../../../src/world/blightHeart.ts';
import { LANDED_Y } from '../../../src/dragon/flight.ts';
import { windUp } from '../../../src/game/dragonMoves.ts';
import { HEARTH_BRAZIER, HEARTH_Y } from '../../../src/world/homeAnchor.ts';
import { S, body, eyes, far, mobs } from '../page/see.js';
import { fair } from './tools.js';
import { landAt, levels, onDeck, shrineOf } from './places.js';
import { BLOCK_ID } from '../../../src/world/blockIds.ts';
import { liveSiege } from '../../../src/game/cutSiege.ts';
import { elementForBiome, pickCreature } from '../../../src/game/creatures.ts';
import { isLegend } from '../../../src/game/creatureIds.ts';
import { isRelic } from '../../../src/game/relics.ts';
import { riftSite } from '../../../src/missions/rift/site.ts';
import { climateNoise, seedClimate } from '../../../src/world/climate.ts';
import { landBeforeMissions } from '../../../src/world/heightAt.ts';
import { bitesAt } from '../../../src/drops/chestFind.ts';

const post = (t, more = {}) => t.foe('zombie', { still: true, hp: 9000, d: 4, ...more });
const lost = (e) => e.maxHealth - e.health;
/** Level grass in the land all scenes are played in, with a chest on it that bites (drops/chestFind.ts). */
let dens = null;
/** Two places of a Lockjaw, a play each: one that was woken lies still for a while. */
const sleeps = (n = 0) => (dens ??= levels(42).flatMap((m) => [-3, -2, -1, 0, 1, 2, 3].flatMap((i) => [-3, -2, -1, 0, 1, 2, 3].map((j) => ({ x: m.x + i, z: m.z + j })))).filter(({ x, z }) => bitesAt(x, z, 42) === 'lockjaw'))[n * 9];
const allies = () => mobs().filter((m) => m.isAlly && m.health > 0);
/** Bind held on whoever is in view for as long as a binding takes. */
async function bind(t, s = 1.5) { t.hands.bind(true); await t.seconds(s); t.hands.bind(false); await t.seconds(0.2); }
/** Beside the lair's tower, in the land all scenes are played in. */
const lair = () => { const l = blightHeartSite(), x = l.x - 14, z = l.z - 14; return { x, z, y: landAt(x, z).y + 1, yaw: Math.PI * 1.25 }; };

/** Close to one of the stones that stand round the lair, where it hides the head, the chest and the hips of a dragon from anywhere within a step and a half; it goes behind that,
 *  or as far off the other way with nothing between. */
const BY_STONE = () => { const l = blightHeartSite(); return { x: l.x - 34.1, z: l.z - 5.7 }; }, BEHIND = { x: -2.95, z: -5.79 };
/** The dragon stays where it is put, down on the ground, and begins nothing. */
async function dragonStays(t, x, z) {
  const { boss } = eyes(), at = S().getBossPosition();
  Object.assign(boss, { pinned: true, stance: 'ground', stanceUntil: 1e15, nextAt: 1e15, move: null, strike: null, windupUntil: 0, castUntil: 0, staggerUntil: 0, knockdownUntil: 0, strain: 0, heavyChain: 0 });
  Object.assign(at, [x, S().getMobGroundLevel(x, z) + LANDED_Y, z]);
  await t.step(3);
  return boss;
}
/** What `act(t)` takes off the dragon behind the stone, and off the one in the open. */
async function byStone(t, act) {
  const out = {}, here = BY_STONE();
  for (const [name, side] of [['open', -1], ['behind', 1]]) {
    await t.put(here);
    const boss = await dragonStays(t, here.x + BEHIND.x * side, here.z + BEHIND.z * side), a = body();
    whole(t); t.set({ bossHealth: 700 }); t.lookAt(boss.hitPoints[1]); await t.step(3);
    await fair(() => act(t)); await t.seconds(1);
    out[name] = Math.round(700 - S().bossHealth);
    if (side > 0 && out[name]) t.ok(far(a, body()) < 1.5, `SETUP: the blow took the hero ${far(a, body()).toFixed(1)} m, round the stone`);
  }
  return out;
}
/** Whoever comes to the lair wakes it. */
const awake = async (t) => t.ok(await t.soon(() => { whole(t); return eyes().boss.active; }, 12), 'no dragon came');

/** The first `waves` waves of tonight come now, all at once, as after a reload in the middle of them (night/siegeRun.ts); the night's last brings its captain first. */
const besiege = (t, waves) => t.set({ siege: liveSiege({ night: S().nightCount, wave: waves, felled: [] }, S()) });
const besiegers = () => mobs().filter((m) => m.siegeRole && !m.isAlly && m.health > 0 && !m.dyingUntil);
/** Whoever would fight, that is up. */
const hostile = () => mobs().filter((m) => !m.isNPC && !m.isAlly && !m.passive && m.health > 0 && !m.dyingUntil);
const whole = (t) => t.set({ playerHealth: S().maxHealth });
/** The hero lives through the next `s` seconds whatever comes, facing `at()`. */
const stands = (t, s, at) => t.watch(() => { whole(t); if (at) t.lookAt(at()); }, s);
/** Every relic there is of the hero's: worn, in the bag, and lying within ten metres. */
const relics = () => [S().equipment.relic, ...Object.entries(S().inventory.blocks).filter(([, n]) => n > 0).map(([k]) => k), ...[...eyes().loot.entities].filter((l) => far(l.position, body()) < 10).map((l) => l.item)].filter(isRelic).length;
/** Set down at a place, as whoever is put there by the game: its feet on the floor there. */
const stood = (e, x, z) => Object.assign(e.position, { x, y: landAt(x, z).y + 0.5, z });
/** The Husk that a new world begins with is met and felled; whether the Hearth lights at it. */
async function firstHusk(t) {
  const e = await t.soon(() => hostile()[0], 14);
  if (!t.ok(e, 'no Husk comes over the cold fire')) return false;
  for (let i = 0; i < 40 && t.up(e); i++) { whole(t); e.health = Math.min(e.health, 5); t.lookAt(t.chest(e)); if (far(e.position, body()) > 2.4) await t.run({ f: 1 }, 0.3); else { await t.strike(); await t.seconds(0.4); } }
  t.ok(!t.up(e), 'forty steps and blows did not fell it');
  return t.ok(await t.soon(() => S().hearthLit === true, 8), 'the fire did not light at its fall');
}
/** On the south side of the nearest shrine, off its stone and in reach of its crystal. */
const byShrine = (more = {}) => { const s = shrineOf(42); return { ...more, at: { x: s.x + 0.5, z: s.z + 7.5, yaw: 0 } }; };
/** The shrine beside the hero is woken by Talk; its key, or null. */
async function wakeShrine(t) {
  const act = await t.soon(() => t.byId('act-prompt')?.dataset.act, 4);
  await t.talk();
  return t.ok(await t.soon(() => S().shrineHold, 4), `Talk at a dark shrine (the prompt: ${act ?? 'none'}) woke nothing`) ? S().shrineHold.key : null;
}
const NOBODY = { hearth: 'cold', story: 0, night: 0, paid: 0, level: 1 };

/**
 * What a creature in the squad does to whoever is near, by itself (game/creatureSkills.ts), beside the blow that every one of them strikes at one foe: `did` reads it off
 * two foes, from what each lost in every frame. A slagrunner's fire is its own and no state of the foe's: both lose a little again, second after second, long before it runs again.
 */
const both = (lost) => lost.slice(-150).filter(([a, b]) => a > 0 && b > 0).length;
const SKILL = {
  slagrunner: { says: 'runs through both and leaves them burning', did: (_t, _es, lost) => both(lost) >= 3 },
  frostkit: { says: 'slows whom it bites', did: (t, es) => es.some((e) => t.holds(e, 'spellSlow') && e.spellSlowMult < 1) },
  jackalumen: { says: 'strikes one after the other in one leap', did: (_t, _es, lost) => both(lost) >= 1 },
};

export const foes = [
  {
    id: 'foes-settler-answers', proves: ['foes-settler-answers'], from: {}, limit: 90,
    does: 'nobody can hurt a settler: three blows get three answers, and the fourth a few coins',
    async play(_p, _s, t) {
      const e = t.foe('villager', { d: 1.8, still: true, hp: 120 }), coins = S().coins, said = new Set(), dirt = () => JSON.stringify(S().inventory?.blocks ?? null), dug = dirt();
      let shot = false;
      for (let i = 0; i < 12 && S().coins === coins; i++) {
        t.lookAt(t.chest(e)); await t.strike(); await t.seconds(0.9);
        for (const el of document.querySelectorAll('.pointer-events-none .text-sm')) if (/sword|hat|dark get|coins|nothing left/.test(el.textContent)) said.add(el.textContent);
        if (said.size === 1 && !shot) shot = await t.picture?.('settler') ?? true;
      }
      t.ok(e.health === 120, `it was hurt: ${e.health}`);
      t.ok(S().coins === coins + 5, `${S().coins - coins} coins`);
      t.ok(dirt() === dug, 'the blows dug the ground');
      t.ok(said.size >= 3, `it said ${[...said].join(' | ')}`);
    },
  },
  {
    id: 'foes-light-goes-home', proves: ['foes-light-goes-home'], from: { at: 'home', time: 'night' },
    does: 'the light that was in a Husk rises out of it as it falls, and is gone into the last fire some seconds later',
    async play(_p, _s, t) {
      const flying = () => { let n = 0; window.__threeScene?.traverse((o) => { n += o.userData.freed?.length ?? 0; }); return n; };
      const e = t.foe('zombie', { still: true, hp: 1, d: 2.4 });
      t.lookAt(t.chest(e)); await t.strike();
      t.ok(await t.soon(() => flying() > 0, 4), 'no light came out of it');
      t.ok(await t.soon(() => flying() === 0, 8), 'its light never came home');
    },
  },
  {
    id: 'foes-husk-slam', proves: ['foes-husk-slam'], from: {}, limit: 120,
    does: 'a Husk has two blows: a swing, and a slam that costs far more and that a step back escapes',
    async play(_p, _s, t) {
      const e = t.foe('zombie', { d: 1.8, hp: 9000 }), acts = new Set(), falls = [];
      let hp = S().playerHealth;
      // Which of the two it does is a throw of dice, one slam in three where it stands near enough for one: half a minute without a slam is one in eight.
      const seen = () => falls.length >= 3 && acts.has('slam') && Math.max(...falls) > Math.min(...falls) * 1.4;
      await t.soon(() => {
        t.lookAt(t.chest(e));
        if (e.act) acts.add(e.act);
        if (S().playerHealth < hp - 0.5) falls.push(Math.round((hp - S().playerHealth) * 10) / 10);
        if (S().playerHealth < S().maxHealth * 0.6) t.set({ playerHealth: S().maxHealth });
        hp = S().playerHealth;
        return seen();
      }, 80);
      t.ok(falls.length >= 3, `it struck ${falls.length} times`);
      t.ok(acts.has('slam'), `it did ${[...acts].join(', ') || 'one thing only'}`);
      t.ok(Math.max(...falls) > Math.min(...falls) * 1.4, `its blows cost ${falls.join(', ')}`);
      return { falls, acts: [...acts] };
    },
  },
  {
    id: 'foes-bind', proves: ['foes-bind-pad-hold'], from: {},
    does: 'a weak Husk is bound by holding Bind on it, follows and fights',
    async play(_p, _s, t) {
      const e = post(t, { d: 3, hp: 100 });
      e.health = 20;
      t.lookAt(t.chest(e)); await t.seconds(0.4);
      const had = S().squad.length;
      await bind(t);
      if (!t.ok(S().squad.length === had + 1, 'it did not join')) return;
      const f = post(t, { d: 6 });
      t.ok(await t.soon(() => lost(f) > 0, 14), 'in fourteen seconds it never struck the one before it');
    },
  },
  {
    id: 'foes-bind-starlit', proves: ['foes-starlit'], from: { level: 8 }, limit: 120,
    does: 'a starlit creature is told of as it comes near, outlives the blow that would have felled it, and once bound its card, its name, the save and the Field Guide say that it is starlit',
    async play(player, _s, t) {
      if (!t.ok(await t.soon(() => S().creaturesReady, 20), 'the creatures never came')) return;
      const e = t.foe('frostkit', { still: true, d: 2.6, starlit: true });
      const said = await t.heard(() => t.seconds(3), 2);
      t.ok(said.some((n) => n.startsWith('notice.starlit')), `nothing is said of it: ${said}`);
      e.health = 1;
      t.lookAt(t.chest(e, 0.2)); await t.strike(); await t.seconds(0.4);
      if (!t.ok(t.up(e), 'a blow felled it')) return;
      t.lookAt(t.chest(e, 0.2)); await t.seconds(0.4);
      await bind(t);
      if (!t.ok(S().squad.some((m) => m.type === 'frostkit' && m.starlit), `it did not join: ${JSON.stringify(S().squad)}`)) return;
      t.ok(await t.soon(() => /starlit/i.test(t.byId('friend-card')?.textContent ?? ''), 30), 'no card of a starlit one'); // it waits until every other line has gone
      t.ok(S().fieldGuide.starlit.includes('frostkit'), 'not in the guide');
      await t.page('guide');
      t.ok(await t.soon(() => /starlit/i.test(t.byId('squad-card-0')?.textContent ?? ''), 8), 'the Squad page does not call it starlit');
      await player.close();
    },
  },
  {
    id: 'foes-bind-says-healthy', proves: ['foes-bind-too-healthy'], from: {},
    does: 'Bind on a monster that is too healthy says why nothing comes of it',
    async play(_p, _s, t) {
      const e = post(t, { d: 3, hp: 100 });
      t.lookAt(t.chest(e)); await t.seconds(0.4);
      if (t.hands.kind === 'touch' && !t.byId('touch-bind')) { t.ok(false, 'no Bind button by a fresh Husk, and no word'); return; }
      const said = await t.heard(() => bind(t), 1);
      t.ok(said.length > 0, 'no thread, no word');
      return { said };
    },
  },
  {
    id: 'foes-bind-says-full', proves: ['foes-squad-let-go'], from: { level: 4, squad: ['zombie', 'zombie'] },
    does: 'Bind with a full squad says so, and there is a way to let one go',
    async play(_p, _s, t) {
      await t.soon(() => allies().length >= 2, 6);
      t.is(S().squad.length, 2, 'the squad');
      const e = post(t, { d: 3, hp: 100 });
      e.health = 20;
      t.lookAt(t.chest(e)); await t.seconds(0.3);
      if (t.hands.kind === 'touch' && !t.byId('touch-bind')) { t.ok(false, 'no Bind button by a weak Husk, and no word'); return; }
      const said = await t.heard(() => bind(t), 1);
      t.ok(said.length > 0 || S().squad.some((a) => a === e), 'a weak Husk is not bound and nothing says that the squad is full');
      return { said };
    },
  },
  {
    id: 'foes-fuse-unasked', proves: ['foes-fuse-by-accident', 'foes-mix-fuse-in-siege'], from: { squad: ['zombie', 'spider'], ember: 100 },
    does: 'a tap of Bind at a Husk that is too healthy leaves the two who follow the hero as they are',
    async play(_p, _s, t) {
      if (!t.ok(await t.soon(() => allies().length >= 2, 8), 'the squad never came')) return;
      const e = post(t, { d: 3, hp: 9000 });
      t.lookAt(t.chest(e)); await t.seconds(0.6);
      if (t.hands.kind === 'touch' && !t.byId('touch-bind')) return;
      t.hands.bind(true); await t.step(2); t.hands.bind(false);
      await t.seconds(2.4);
      t.is(allies().map((a) => a.type).sort(), ['spider', 'zombie'], 'who follows the hero');
    },
  },
  ...Object.entries(SKILL).map(([type, { says, did }]) => ({
    id: `foes-skill-${type}`, proves: [`foes-${type}-skill`], from: { squad: [type] },
    does: `a ${type} in the squad goes at who is near and ${says}`,
    async play(_p, _s, t) {
      if (!t.ok(await t.soon(() => allies().some((a) => a.type === type), 10), 'it never came')) return;
      const es = [post(t, { d: 3 }), post(t, { d: 3, side: 2 })], falls = [];
      let had = es.map((e) => e.health);
      const done = await t.soon(() => { falls.push(es.map((e, i) => had[i] - e.health)); had = es.map((e) => e.health); return did(t, es, falls); }, 16);
      t.ok(es.some((e) => lost(e) > 0), 'in sixteen seconds it hurt nobody');
      t.ok(done, `it struck like any other: ${falls.filter((f) => f.some(Boolean)).map((f) => f.map((n) => n.toFixed(0)).join('/')).join(' ')}`);
    },
  })),
  {
    id: 'foes-squad-spares-the-catch', proves: ['foes-mix-squad-calm-creature'], from: { squad: ['zombie', 'skeleton', 'spider'] },
    does: 'a wild creature struck once is still there to be bound a few seconds later, whoever is in the squad',
    async play(_p, _s, t) {
      if (!t.ok(await t.soon(() => allies().length >= 3, 10), 'the squad never came')) return;
      const e = t.foe('frostkit', { d: 2.2 });
      t.lookAt(t.chest(e, 0.4)); await t.step(2);
      await t.strike(); await t.seconds(6);
      t.ok(t.up(e), 'the squad killed it within six seconds of the first blow');
    },
  },
  {
    id: 'foes-creature-at-home', proves: ['foes-mix-calm-turns-creature'], from: { at: 'home' },
    does: 'a wild creature struck near the fire by day fights back and does not walk off to be cut down',
    async play(_p, _s, t) {
      const e = t.foe('frostkit', { d: 2.2, hp: 4000 });
      t.lookAt(t.chest(e, 0.4)); await t.step(2);
      await t.strike(); await t.strike();
      t.ok(await t.soon(() => S().playerHealth < t.was.health - 0.5, 14), `after fourteen seconds it is ${far(e.position, body()).toFixed(0)} m off and has struck nobody`);
    },
  },
  {
    id: 'foes-settler-trade', proves: ['foes-settler-trade', 'world-village-settler-talk'], from: {},
    does: 'a settler met in the wild trades',
    async play(player, _s, t) {
      const e = t.foe('villager', { d: 2 });
      t.lookAt(t.chest(e, 1)); await t.seconds(0.6);
      await t.talk(); await t.seconds(0.6);
      t.ok(S().showTradingInterface, `Talk beside a settler ("${t.prompt()}") opened ${t.openPanel().join() || 'nothing'}`);
      if (t.openPanel().length) await player.close();
      t.is(t.hero().ready, true, 'ready after it');
    },
  },
  {
    id: 'foes-pup-howl', proves: ['foes-pup-howl'], from: { pup: { stage: 3 } },
    does: 'a grown pup howls lightning down on those round it',
    async play(_p, _s, t) {
      const es = [0, 1, 2, 3, 4].map((i) => post(t, { d: 4 + (i % 2) * 1.5, side: (i - 2) * 1.6 }));
      const many = await t.soon(() => es.filter((e) => lost(e) >= 25).length >= 3, 24);
      t.ok(many, `after 24 s ${es.filter((e) => lost(e) >= 25).length} of five were struck: ${es.map((e) => lost(e).toFixed(0)).join(', ')}`);
    },
  },
  {
    id: 'foes-pup-swims', proves: ['foes-mix-pup-water'], from: { at: 'shore', pup: { stage: 3 } },
    does: 'the pup is ridden into the sea and out again without losing its rider',
    async play(_p, _s, t) {
      if (!t.ok(await t.mountUp(), 'nobody got into the saddle')) return;
      const out = t.spot.yaw;
      t.look(out, 0); t.hands.move({ f: 1 }); await t.seconds(4); t.hands.move();
      t.is(t.hero().doing, 'ride', 'in the water the hero is');
      const deep = body();
      t.ok(far(deep, t.spot) > 6, `in four seconds they came ${far(deep, t.spot).toFixed(0)} m`);
      t.look(out + Math.PI, 0); t.hands.move({ f: 1 }); await t.seconds(7); t.hands.move();
      t.is(t.hero().doing, 'ride', 'ashore again the hero is');
      t.is(S().playerHealth, t.was.health, 'health');
    },
  },
  {
    id: 'foes-lair-early', proves: ['foes-dragon-too-early'], from: () => ({ level: 4, at: lair() }), limit: 90,
    does: 'the lair says something to who comes there too early',
    async play(_p, _s, t) {
      const said = await t.heard(() => t.seconds(6), 4);
      t.is(eyes().boss.active, false, 'the dragon awake at level 4');
      t.ok(said.length > 0, 'ten seconds at the tower: no dragon, no word');
      return { said };
    },
  },
  {
    id: 'foes-dragon-one-ball', proves: ['powers-who-dragon-runes', 'foes-dragon-balance'], from: () => ({ level: 12, at: lair(), night: 3 }), limit: 150,
    does: 'the dragon wakes for who comes to the lair, and a fireball hurts it once, as an ice spear does',
    async play(_p, _s, t) {
      if (!t.ok(await t.soon(() => eyes().boss.active, 12), 'no dragon came')) return;
      const boss = eyes().boss, falls = { fire: [], frost: [] };
      // It flies on while a spell is on its way, a ball at 30 m/s and a spear at 52 (src/powers/spells.ts QUICK), and nothing turns after it: whoever throws leads it.
      const ahead = async (mps) => {
        const was = { ...boss.position }; await t.step(3);
        const p = boss.position, c = S().gameCamera.position, k = Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z) / mps / 0.099;
        return { x: p.x + (p.x - was.x) * k, y: p.y + (p.y - was.y) * k, z: p.z + (p.z - was.z) * k };
      };
      await t.seconds(4);
      for (let i = 0; i < 10 || (i < 20 && !(falls.fire.length && falls.frost.length)); i++) {
        const el = i % 2 ? 'frost' : 'fire';
        t.set({ playerHealth: S().maxHealth, mana: S().maxMana });
        t.lookAt(await ahead(el === 'fire' ? 30 : 52), 1);
        const hp = await t.during(() => S().bossHealth, () => t.cast(el), 1.5);
        const n = hp.slice(1).map((v, k) => hp[k] - v).filter((v) => v > 0.5);
        if (n.length) falls[el].push(n);
      }
      if (!t.ok(falls.fire.length && falls.frost.length, `of all that were thrown ${falls.fire.length} balls and ${falls.frost.length} spears met it`)) return;
      t.ok(falls.fire.every((n) => n.length === 1), `one ball hurt it ${Math.max(...falls.fire.map((n) => n.length))} times`);
      return falls;
    },
  },
  {
    id: 'foes-dragon-great-rune', proves: ['powers-cata-dragon', 'powers-who-dragon-runes'], from: () => ({ level: 12, at: lair(), night: 3, runes: { 'steel-great': 3 } }), limit: 120,
    does: 'the great rune the hero wears comes against the dragon alone as well',
    async play(_p, _s, t) {
      if (!t.ok(await t.soon(() => eyes().boss.active, 12), 'no dragon came')) return;
      const boss = eyes().boss;
      await t.seconds(4);
      for (let i = 0; i < 3; i++) {
        t.set({ playerHealth: S().maxHealth, mana: S().maxMana });
        const c = S().gameCamera.position, p = boss.position;
        t.look(Math.atan2(-(p.x - c.x), -(p.z - c.z)), Math.atan2(p.y + 1 - c.y, Math.hypot(p.x - c.x, p.z - c.z)));
        // The stream is paid for as it burns; a rune's blade when it is let go.
        const streams = await t.spends(async () => { await t.hands.spell(0, true, t.step); await t.seconds(1); }, 0) > 14;
        await t.hands.spell(0, false, t.step); await t.seconds(0.8);
        if (!streams) return;
      }
      t.ok(false, 'three times the plain stream came and not the Great Blade');
    },
  },
  {
    id: 'foes-dragon-behind-stone', proves: ['foes-dragon-stones'], from: () => ({ level: 12, at: lair(), night: 3 }), limit: 240,
    does: 'an old stone between them stops the great blow of every kind of weapon, and in the open each hurts the dragon',
    async play(_p, _s, t) {
      if (!await awake(t)) return null;
      const out = {};
      for (const weapon of ['Militia Sword', 'Hunting Spear', 'Wood Axe', "Mason's Maul", 'Sunsplitter', 'Everfrost']) {
        S().addToInventory(weapon, 1); S().equipItem('weapon', weapon); await t.seconds(0.4);
        out[weapon] = await byStone(t, async () => { if (weapon === 'Everfrost') t.set({ frostCharge: 1 }); await t.strike(1.2); await t.seconds(0.6); });
        t.ok(out[weapon].open > 0, `SETUP: ${weapon} does nothing to the dragon in the open`);
        t.is(out[weapon].behind, 0, `what ${weapon} took off it through the stone`);
      }
      return out;
    },
  },
  ...[
    ['giant', { heart: 'giant' }, 'the great blow of a giant', async (t) => { if (!eyes().hero()?.body) { t.set({ ember: 100 }); await t.wake(); await t.seconds(1.4); } t.lookAt(eyes().boss.hitPoints[1]); t.set({ bossHealth: 700 }); await t.strike(1.4); await t.seconds(1); }],
    ['stream', {}, 'a stream of fire', async (t) => { t.set({ mana: 100 }); await t.cast('fire', 1.2); }],
    ['meteor', { runes: { 'weave-great': 1 } }, 'a meteor', async (t) => { t.set({ mana: 100 }); await t.cast('fire', 0.6); await t.seconds(1.5); }],
  ].map(([id, more, what, act]) => ({
    id: `foes-dragon-behind-stone-${id}`, proves: ['foes-dragon-stones'], from: () => ({ level: 12, at: lair(), night: 3, ember: 100, ...more }), limit: 150,
    does: `an old stone between them stops ${what}, and in the open it hurts the dragon`,
    async play(_p, _s, t) {
      if (!await awake(t)) return null;
      const out = await byStone(t, act);
      t.ok(out.open > 0, 'SETUP: it does nothing to the dragon in the open');
      t.is(out.behind, 0, 'what it took off the dragon through the stone');
      return out;
    },
  })),
  {
    id: 'foes-dragon-behind-stone-golem', proves: ['foes-dragon-stones'], from: () => ({ level: 12, at: lair(), night: 3, ember: 100, heart: 'beast' }), limit: 150,
    does: 'an old stone between them stops what a golem\'s blow sends out, and in the open it hurts the dragon',
    async play(_p, _s, t) {
      if (!await awake(t)) return null;
      const out = await byStone(t, async () => {
        if (S().beastFormActive) S().exitBeastForm();
        t.set({ activeSpell: 'arcane', ember: 100 }); await t.wake(); await t.seconds(1.6);
        t.ok(S().beastFormActive, 'no beast came of a full fire');
        t.lookAt(eyes().boss.hitPoints[1]); t.set({ bossHealth: 700 });
        await t.strike(1); await t.seconds(0.8);
      });
      t.ok(out.open > 0, 'SETUP: its blow does nothing to the dragon in the open');
      t.is(out.behind, 0, 'what it took off the dragon through the stone');
      return out;
    },
  },
  {
    id: 'foes-dragon-strikes-stone', proves: ['foes-dragon-stones'], from: () => ({ level: 12, at: lair(), night: 3 }), limit: 240,
    does: 'an old stone between them stops the dragon\'s bite, tail, breath, roar and fireballs, and in the open each hurts the hero',
    async play(_p, _s, t) {
      if (!await awake(t)) return null;
      const out = {}, here = BY_STONE(), { damagePlayer } = S();
      let took = 0; // by the dragon alone: monsters of the land may come by
      t.set({ damagePlayer: (n, source, ...more) => { const had = S().playerHealth; damagePlayer(n, source, ...more); if (/Dragon/.test(source)) took += had - S().playerHealth; } });
      for (const move of ['bite', 'tailSweep', 'breath', 'roar', 'fireball']) {
        out[move] = {};
        for (const [name, side] of [['open', -1], ['behind', 1]]) {
          await t.put(here);
          const boss = await dragonStays(t, here.x + BEHIND.x * side, here.z + BEHIND.z * side);
          whole(t); await t.seconds(0.6); whole(t);
          const b = body(), feet = { x: b.x, y: b.y - 0.95, z: b.z }, now = eyes().now();
          if (move === 'tailSweep') boss.yaw += Math.PI; // it strikes behind it
          windUp(move, boss, feet, now + 700, now);
          took = 0; await t.seconds(3.4);
          out[move][name] = Math.round(took);
        }
        t.ok(out[move].open > 0, `SETUP: its ${move} does nothing to the hero in the open`);
        t.is(out[move].behind, 0, `what its ${move} took off the hero through the stone`);
      }
      return out;
    },
  },
  // ---- the night
  {
    id: 'foes-dusk', proves: ['foes-bind-marcher'], from: { at: 'home', time: 594, night: 1, paid: 1 }, limit: 150,
    does: 'dusk falls, the night comes with its monsters, and one of them that is weak can be bound',
    async play(_p, _s, t) {
      if (!t.ok(await t.soon(() => !S().isDay, 8), 'it never grew dark')) return;
      t.is(S().nightCount, 2, 'nights begun');
      const theirs = () => mobs().filter((m) => m.siegeRole && !m.isAlly && m.health > 0);
      if (!t.ok(await t.soon(() => theirs().length > 0, 50), 'fifty seconds into the night nobody came')) return;
      const e = theirs().sort((a, b) => far(a.position, body()) - far(b.position, body()))[0];
      await t.put({ x: e.position.x, z: e.position.z + 3 });
      Object.assign(e, { speed: 0, damage: 0, readyAt: 1e15, againAt: 1e15 }); e.health = e.maxHealth * 0.15; // a hound that only cannot walk still leaps out of the aim
      for (const m of theirs()) if (m !== e) m.isStatic = true; // a blow breaks the binding
      const had = S().squad.length;
      for (let i = 0; i < 3 && S().squad.length === had && t.up(e); i++) {
        await t.put({ x: e.position.x, z: e.position.z + 2.6 });
        t.lookAt(t.chest(e)); await t.seconds(0.2); e.health = Math.max(1, e.maxHealth * 0.15);
        await bind(t, 1.4);
      }
      t.ok(S().squad.length > had, `a ${e.type} of the night could not be bound`);
      return { came: theirs().length };
    },
  },
  {
    id: 'foes-relight', proves: ['foes-mix-fire-pup-talk'], from: { at: 'home', time: 'night' },
    does: 'with a Husk at the hero the press beside a fire that is out says why it stays out, and lights it once the Husk is gone',
    async play(_p, _s, t) {
      t.set({ hearthFlame: 0 }); await t.seconds(0.5);
      await t.put({ x: HEARTH_BRAZIER.x, z: HEARTH_BRAZIER.z + 2.2, y: HEARTH_Y + 1 });
      t.lookAt({ ...HEARTH_BRAZIER, y: HEARTH_Y + 2 }); await t.seconds(0.4);
      const e = t.foe('zombie', { d: 0, side: 2.4, hp: 9000 });
      await t.seconds(0.6);
      // Not with the siege still on the brazier (input/talk.ts kindleIfNear): a fight is had or left first.
      const said = await t.heard(() => t.talk(), 1);
      t.is(S().hearthFlame, 0, 'the flame, lit in the middle of a fight');
      t.ok(said.length > 0, `the prompt "${t.prompt()}", a press, and no word why the fire is out`);
      eyes().mobs.world.remove(e);
      for (let i = 0; i < 6 && !(S().hearthFlame > 0); i++) { await t.seconds(2); await t.talk(); }
      t.ok(S().hearthFlame > 0, `twelve seconds after the fight the prompt is "${t.prompt()}", and the fire is out`);
    },
  },
  {
    id: 'foes-boxed-in', proves: ['world-build-monsters-wall'],
    from: { at: 'floor', half: 12, build: (put) => { for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) { put(x, 4, z); if (Math.max(Math.abs(x), Math.abs(z)) === 2) for (const y of [1, 2, 3]) put(x, y, z); } } },
    does: 'a closed box of blocks keeps monsters and arrows out',
    async play(_p, _s, t) {
      const es = [t.foe('zombie', { d: 5 }), t.foe('spider', { d: 5, side: 4 }), t.foe('skeleton', { d: 9 }), t.foe('zombie', { d: -5 })];
      await t.seconds(20);
      t.is(S().playerHealth, t.was.health, 'health after twenty seconds in the box');
      // The box is three wide within, and a Spider sits on its roof: that one is kept out as well.
      const within = es.filter((e) => Math.abs(e.position.x - t.spot.x) < 1.6 && Math.abs(e.position.z - t.spot.z) < 1.6 && e.position.y < t.spot.y + 3);
      t.is(within.map((e) => `${e.type} ${far(e.position, body()).toFixed(1)} m off, ${(e.position.y - t.spot.y).toFixed(1)} up`), [], 'in the box with the hero');
    },
  },
  // ---- who gets the prize
  {
    id: 'foes-captain-by-ally', proves: ['foes-kill-relic-ally', 'foes-mix-captain-by-ally'], from: { time: 'night', night: 2, squad: ['zombie', 'zombie'] }, limit: 150,
    does: 'the night\'s captain is worn down by the hero\'s own creatures and not felled by them: the last blow is left to the hero who stands near, pays its XP and its relic, and the sun rises',
    async play(_p, _s, t) {
      if (!t.ok(await t.soon(() => allies().length >= 2, 10), 'the squad never came')) return;
      besiege(t, 99);
      const e = await t.soon(() => mobs().find((m) => m.siegeRole === 'captain'), 12);
      if (!t.ok(e, 'no captain came with the last wave')) return;
      // Alone with it, and it stands there.
      const only = () => { for (const m of besiegers()) if (m !== e) eyes().mobs.world.remove(m); };
      Object.assign(e, { speed: 0, damage: 0, readyAt: 1e15, againAt: 1e15 });
      const p = t.ahead(2.3); Object.assign(e.position, { x: p.x, y: p.y + 0.5, z: p.z });
      const had = e.health;
      for (let i = 0; i < 4 && e.health >= had; i++) { only(); t.lookAt(t.chest(e)); await t.strike(); await t.seconds(0.5); }
      if (!t.ok(e.health < had, 'the hero\'s own blow did not land on it')) return;
      const xp = S().totalXP, of = relics();
      const left = Math.ceil(e.maxHealth * 0.12) + 1; // CombatSystem's LEFT_TO_THEM
      e.health = left + 4;
      t.look(t.yaw() + Math.PI, 0);
      const worn = await t.soon(() => { only(); return e.health <= left || !t.up(e); }, 20);
      if (!t.ok(worn, 'in twenty seconds no creature of the hero\'s struck it')) return;
      await t.seconds(2);
      if (!t.ok(t.up(e), 'a creature took the last blow, with the hero beside it')) return;
      // What is left is made one blow's worth, and it is put back before the hero: the squad had shoved it about.
      e.health = 5;
      for (let i = 0; i < 6 && t.up(e); i++) { only(); const q = t.ahead(2.1); Object.assign(e.position, { x: q.x, y: q.y + 0.5, z: q.z }); t.lookAt(t.chest(e)); await t.strike(); await t.seconds(0.5); }
      if (!t.ok(!t.up(e), 'the hero\'s own blows did not fell what was left of it')) return;
      t.ok(await t.soon(() => S().totalXP > xp, 4), 'its fall paid no XP');
      t.ok(await t.soon(() => relics() > of, 4), 'it left no relic');
      t.ok(await t.soon(() => S().isDay, 14), 'the sun did not rise on its fall');
    },
  },
  {
    id: 'foes-two-made-one', proves: ['foes-fuse-taught'], from: { squad: ['zombie', 'spider'] }, limit: 120,
    does: 'the Squad page says that a Husk and a Spider can become one, asks once more, and then one creature follows in place of two',
    async play(player, _s, t) {
      if (!t.ok(await t.soon(() => allies().length >= 2, 8), 'the squad never came')) return;
      await t.page('guide');
      if (!await t.soon(() => t.byId('field-guide-squad'), 8)) { t.ok(false, 'no Squad in the book of creatures'); return; }
      await player.tap('field-guide-squad'); await t.seconds(0.3);
      if (!t.ok(document.querySelector('.squad-half'), 'beside the Husk nothing says whom it can be made one with')) return;
      await t.tap('.squad-half', 'what the two would become'); await t.seconds(0.3);
      if (!t.ok(t.byId('squad-fuse'), 'both are here, and no button makes them one')) return;
      await player.tap('squad-fuse'); await t.seconds(0.2);
      t.is(S().squad.length, 2, 'in the squad before the second yes');
      await player.tap('squad-fuse-yes'); await t.seconds(0.3);
      await player.close();
      t.ok(await t.soon(() => S().squad.length === 1 && allies().length === 1, 10), `${S().squad.map((a) => a.type).join(', ')} follow the hero`);
      t.ok(!['zombie', 'spider'].includes(S().squad[0]?.type), `who follows is a ${S().squad[0]?.type} as before`);
    },
  },
  {
    id: 'foes-creature-grows', proves: ['foes-creature-grows'], from: { squad: ['scorchnewt'] }, limit: 120,
    does: 'the victory that makes a creature grow is followed, once nobody is left to fight, by its change: filmed, all of it light for a moment, and then the next of its line walks there',
    async play(player, _s, t) {
      if (!t.ok(await t.soon(() => allies().length === 1, 8), 'the squad never came')) return;
      allies()[0].creatureWins = 9;
      const films = player.tally.films;
      const e = t.foe('zombie', { still: true, hp: 1, d: 2.4 });
      t.lookAt(t.chest(e)); await t.strike();
      // The film begins with its light, and the player stops for a film and sees it to its end: it is counted, not caught.
      const grew = await t.soon(() => {
        const [a] = allies();
        return a?.type === 'slagrunner' && !a.change;
      }, 25);
      t.ok(grew, `it is a ${allies()[0]?.type} with ${allies()[0]?.creatureWins} victories`);
      t.ok(player.tally.films > films, 'no film of it');
      t.is(S().squad[0]?.type, 'slagrunner', 'in the squad');
      t.ok(!allies()[0]?.missionSize, 'it never came to its size');
    },
  },
  // ---- the first minutes
  {
    id: 'foes-first-day-waits', proves: ['foes-mix-first-night-first-fight'], from: { ...NOBODY, at: 'home', time: 470 }, page: true, limit: 150,
    does: 'the first day waits for a player who takes their time: no night falls on a Hearth never lit, and once it burns the day goes on',
    async play(_p, _s, t) {
      await t.seconds(12);
      t.is(S().isDay, true, 'day still');
      t.ok(S().gameTime < 500, `after twelve seconds by the cold fire the clock stands at ${S().gameTime.toFixed(0)}, and 600 is night`);
      if (!await firstHusk(t)) return;
      const had = S().gameTime;
      await stands(t, 6);
      t.ok(S().gameTime > had + 8, `with the fire lit the clock went from ${had.toFixed(0)} to ${S().gameTime.toFixed(0)} in six seconds: the day stands still for ever`);
    },
  },
  {
    id: 'foes-first-fight-reload', proves: ['foes-ff-reload-after'], from: { ...NOBODY, at: 'home', time: 60 }, reload: true, limit: 150,
    does: 'a page closed in the middle of the first fight opens on the rest of it: the pack comes, and the crate is still to be won',
    async play(_p, _s, t) {
      if (!await firstHusk(t)) return null;
      const pack = await t.soon(() => { whole(t); return hostile().length >= 2; }, 14);
      t.ok(pack, 'no pack came over the ridge once the fire was lit');
      whole(t);
      return { opened: S().crates.opened ?? 0 };
    },
    async after(_p, _s, t, was) {
      t.is(S().hearthLit, true, 'the Hearth lit');
      t.is(S().crates.opened ?? 0, was.opened, 'crates opened');
      const came = await t.soon(() => { whole(t); return hostile().length >= 3; }, 20);
      t.ok(came, `twenty seconds after the page opened again ${hostile().length} of the pack are there: the fight, its Brute and its crate are lost`);
    },
  },
  // ---- the night, where it meets something else
  {
    id: 'foes-dusk-at-the-dragon', proves: ['foes-mix-siege-dragon'], from: () => ({ at: lair(), time: 583, night: 2, paid: 2 }), limit: 150,
    does: 'night falls on a fight with the dragon: it fights on with the wounds it has, and the night\'s monsters come as on any night',
    async play(_p, _s, t) {
      if (!t.ok(await t.soon(() => { whole(t); return eyes().boss.active; }, 12), 'no dragon came')) return;
      const boss = eyes().boss, eye = () => ({ x: boss.position.x, y: boss.position.y + 1, z: boss.position.z });
      await stands(t, 3, eye);
      S().damageBoss(120, 'player'); await t.step(2);
      const hp = S().bossHealth;
      if (!t.ok(await t.soon(() => { whole(t); return !S().isDay; }, 14), 'it never grew dark')) return;
      let came = 0;
      await t.watch(() => { whole(t); t.lookAt(eye()); came = Math.max(came, besiegers().length); }, 16);
      t.ok(boss.active, 'the dragon left as the night fell');
      t.ok(S().bossHealth <= hp, `its health went from ${hp} to ${S().bossHealth}`);
      t.ok(came > 0, 'sixteen seconds into the night none of its monsters came');
      const had = S().bossHealth;
      for (let i = 0; i < 6 && S().bossHealth >= had; i++) { whole(t); t.set({ mana: S().maxMana }); t.lookAt(eye()); await t.cast('fire'); await t.seconds(0.9); }
      t.ok(S().bossHealth < had, 'six balls of fire thrown at the dragon among them, and none of them met it');
      return { came };
    },
  },
  {
    id: 'foes-dragon-left', proves: ['foes-dragon-you-leave', 'fight-mix-dragon-two-views'], from: () => ({ at: lair(), night: 3, view: 'eyes' }), limit: 180,
    does: 'the dragon that is left alone goes home with its wounds, and fights on from there with whoever comes back, seen through the hero\'s own eyes',
    async play(_p, _s, t) {
      if (!t.ok(await t.soon(() => { whole(t); return eyes().boss.active; }, 12), 'no dragon came')) return;
      const boss = eyes().boss;
      await stands(t, 4, () => ({ ...boss.position }));
      S().damageBoss(200, 'player'); await t.step(2);
      const hp = S().bossHealth;
      await t.put({ x: t.spot.x - 110, z: t.spot.z - 110 });
      if (!t.ok(await t.soon(() => !boss.active, 18), 'with nobody at its lair it is still awake after eighteen seconds')) return;
      t.is(S().bossHealth, hp, 'its health as it sleeps');
      await t.seconds(2);
      await t.put(t.spot);
      if (!t.ok(await t.soon(() => { whole(t); return boss.active; }, 16), 'back at the lair, it does not wake')) return;
      t.ok(S().bossHealth <= hp, `it woke with ${S().bossHealth} health, and was left with ${hp}`);
      t.is(t.hero().behind, false, 'seen from behind');
      for (let i = 0; i < 10 && S().bossHealth >= hp; i++) { whole(t); t.set({ mana: S().maxMana }); t.lookAt(boss.position, 1); await t.cast('fire'); await t.seconds(0.9); }
      t.ok(S().bossHealth < hp, 'ten balls of fire thrown through the hero\'s own eyes, and none of them met it');
    },
  },
  {
    id: 'foes-night-at-sea', proves: ['foes-mix-siege-sea', 'world-mix-night-at-sea'], from: () => onDeck(42, { out: 150, time: 'night', night: 3 }), limit: 150,
    does: 'a night out at sea sends nobody after the ship: nobody is put on the sea bed under the ship, and its monsters come once the hero is ashore',
    async play(_p, _s, t) {
      if (!t.ok(await t.soon(() => eyes().ship.aboard(), 12), 'the hero is not aboard her')) return;
      besiege(t, 0); await t.step(40);
      const came = new Set();
      await t.watch(() => { for (const m of besiegers()) came.add(m); }, 14);
      t.ok(S().siege && !S().siege.cut, 'the night was not taken up: this says nothing');
      t.is([...came].map((m) => `${m.type} at ${m.position.y.toFixed(0)}`), [], 'came for a ship 400 m from the shore');
      t.is(S().playerHealth, t.was.health, 'health');
      const m = levels(42)[0];
      await t.put({ x: m.x, z: m.z });
      t.ok(await t.soon(() => { whole(t); return besiegers().length > 0; }, 20), 'ashore again, twenty seconds of the night bring nobody');
    },
  },
  {
    id: 'foes-night-in-the-rift', proves: ['foes-mix-siege-rift'], limit: 120,
    from: () => { seedClimate(42); const noise = climateNoise(), r = riftSite(noise, landBeforeMissions(noise)); return { at: { x: r.x + 8.5, z: r.z + 8.5, y: r.y, yaw: 0 }, time: 'night', night: 3 }; },
    does: 'while the hero is up on the Ember Rift\'s island the night sends nobody there, nor under it',
    async play(_p, _s, t) {
      if (!t.ok(Math.abs(body().feet - t.spot.y) < 2, `the hero stands at ${body().feet.toFixed(0)} and the island at ${t.spot.y}`)) return;
      besiege(t, 0); await t.step(40);
      const came = new Set();
      await t.watch(() => { for (const m of besiegers()) came.add(m); }, 14);
      t.ok(S().siege && !S().siege.cut, 'the night was not taken up: this says nothing');
      t.is([...came].map((m) => `${m.type} at ${m.position.y.toFixed(0)}`), [], 'came for a hero on the island');
      const m = levels(42)[0];
      await t.put({ x: m.x, z: m.z });
      t.ok(await t.soon(() => { whole(t); return besiegers().length > 0; }, 20), 'down on the land again, twenty seconds of the night bring nobody');
    },
  },
  {
    id: 'foes-hold-at-night', proves: ['foes-mix-hold-at-night', 'foes-mix-hold-lit-marchers'], from: () => byShrine({ time: 'night', night: 2 }), limit: 240,
    does: 'a shrine fought for in the middle of a night, with the night\'s own monsters in the ring as well, lights when its keeper falls, and its own go',
    async play(player, _s, t) {
      const at = { x: t.spot.x, z: t.spot.z - 7.5 };
      besiege(t, 1); await t.step(30);
      const key = await wakeShrine(t);
      if (!key) return;
      let both = 0;
      const lit = () => S().litShrines.includes(key), until = t.now() + 170_000;
      while (t.now() < until && !lit() && S().shrineHold) {
        whole(t);
        both = Math.max(both, Math.min(hostile().filter((m) => m.holdKey).length, besiegers().length));
        if (far(body(), at) > 9) { t.lookAt({ ...at, y: body().y }); await t.run({ f: 1 }, 0.35); } else await player.fight({ m: 14, limit: 1.5, home: at, leash: 9, done: () => lit() || !S().shrineHold });
      }
      t.ok(both > 0, 'the shrine\'s own and the night\'s were never there together: this says nothing');
      const left = hostile().find((m) => m.great);
      if (!t.ok(lit(), S().shrineHold ? `the shrine is dark after 170 seconds, at wave ${S().shrineHold.wave}, ${left ? `its keeper at ${Math.round(left.health)} of ${left.maxHealth}` : 'no keeper'}` : 'the fight for it was lost with the hero alive and in the ring')) return;
      await stands(t, 3);
      t.is(hostile().filter((m) => m.holdKey).length, 0, 'of the shrine\'s own still there three seconds after its light');
      return { both };
    },
  },
  {
    id: 'foes-light-carried-home', proves: ['foes-hearth-light-home'], limit: 180,
    from: () => byShrine({ time: 'night', night: 3, lit: [shrineOf(42).key] }),
    does: 'when the last fire goes out by night the screen says so and leads to a shrine that burns; its light is taken there, lost by a fall, and carried to the brazier makes the fire whole and burns what stands round it',
    async play(player, _s, t) {
      t.set({ hearthFlame: 0 });
      t.ok(await t.soon(() => t.byId('fire-says')?.dataset.out === 'true', 3), 'nothing on the screen says that the fire is out');
      t.is(S().fireOutOn, 3, 'the night it went out in');
      t.ok(await t.soon(() => t.byId('road-line')?.dataset.road === 'road.light.fetch', 3), `the line says ${t.byId('road-line')?.dataset.road ?? 'nothing'}`);
      const take = async () => {
        t.is(await t.soon(() => t.byId('act-prompt')?.dataset.act, 4), 'light', 'what Talk would do at the shrine');
        await t.talk();
        return t.ok(await t.soon(() => S().lightCarried, 3), 'Talk at the shrine gave no light');
      };
      if (!await take()) return;
      await t.seconds(1); 
      S().damagePlayer(99999, 'corner'); await t.seconds(2);
      t.is(S().lightCarried, false, 'whoever fell still carries it');
      await player.rise(); await t.put(t.spot); await t.seconds(1);
      if (!await take()) return;
      await t.put({ x: HEARTH_BRAZIER.x, y: HEARTH_Y + 0.4, z: HEARTH_BRAZIER.z + 15 }); t.lookAt({ x: HEARTH_BRAZIER.x, y: HEARTH_Y + 1.5, z: HEARTH_BRAZIER.z }); await t.seconds(0.6);
      const e = t.foe('zombie', { still: true, hp: 1000, d: 9, side: 2 }); // beside the way, not on it
      await t.seconds(2.5);
      t.is(S().hearthFlame, 0, 'the flame before the light is there');
      for (let i = 0; i < 30 && S().hearthFlame === 0; i++) { whole(t); t.lookAt({ x: HEARTH_BRAZIER.x, y: body().y, z: HEARTH_BRAZIER.z }); await t.run({ f: 1 }, 0.3); }
      await t.soon(() => !S().lightCarried, 2);
      t.is([S().hearthFlame, S().lightCarried], [1, false], 'the flame, and whether the light is still in the hand, at the brazier');
      t.ok(lost(e) >= 500, `what stood by the fire lost ${lost(e)} of 1000`);
      t.ok(await t.soon(() => t.byId('fire-says')?.dataset.out === 'false', 2), 'nothing says that the fire is home');
    },
  },
  {
    id: 'foes-lockjaw-bites', proves: ['foes-lockjaw'], from: () => ({ night: 3, at: { ...sleeps(), z: sleeps().z + 2.2, yaw: 0 } }),
    does: 'a chest that is none snaps at the hand that opens it, comes after the hero, and when it falls lets go of all it ate',
    async play(player, _s, t) {
      const { x, z } = sleeps();
      eyes().chest(x, z); await t.seconds(2);
      const it = () => S().treasureChestsList.find((c) => c.position[0] === x && c.position[2] === z), snap = () => mobs().find((m) => m.type === 'lockjaw');
      if (!t.ok(it()?.bites, 'no Lockjaw sits there')) return;
      t.lookAt({ x, y: body().feet + 0.5, z }); await t.seconds(0.6);
      await t.talk();
      if (!t.ok(await t.soon(snap, 2), 'a press on it woke nothing')) return;
      t.ok(!it(), 'the chest is still there');
      const was = S().playerHealth;
      t.ok(await t.soon(() => S().playerHealth < was, 9), 'it never bit');
      const purse = S().coins, crates = S().inventory.blocks['Weapon Crate'] ?? 0;
      for (let i = 0; i < 14 && snap()?.health > 0 && snap().beatenUntil === undefined; i++) { whole(t); snap().health = Math.min(snap().health, 2); t.lookAt(snap().position); await t.strike(); await t.seconds(0.5); }
      t.ok(!(snap()?.health > 1), 'it cannot be beaten');
      t.ok(await t.soon(() => S().coins > purse + 20 || (S().inventory.blocks['Weapon Crate'] ?? 0) > crates || S().cratesOut > 0, 6), 'it let go of nothing');
    },
  },
  {
    id: 'foes-lockjaw-caught', proves: ['foes-lockjaw-struck'], from: () => ({ night: 3, at: { ...sleeps(1), z: sleeps(1).z + 2, yaw: 0 } }),
    does: 'a blow at a chest that is none finds it asleep: it reels, and has lost a part of itself',
    async play(_p, _s, t) {
      const { x, z } = sleeps(1);
      eyes().chest(x, z); await t.seconds(2);
      const snap = () => mobs().find((m) => m.type === 'lockjaw');
      t.lookAt({ x, y: body().feet + 0.5, z }); await t.seconds(0.3); await t.strike();
      if (!t.ok(await t.soon(snap, 2), 'a blow at it woke nothing')) return;
      t.ok(snap().health < snap().maxHealth * 0.75, `it has ${snap().health} of ${snap().maxHealth}`);
      const was = S().playerHealth;
      await t.seconds(1.8);
      t.is(S().playerHealth, was, 'health while it reels');
    },
  },
  {
    id: 'foes-dark-hour', proves: ['foes-hearth-dark-hour'], limit: 150,
    from: () => ({ time: 'night', night: 3, lit: [shrineOf(42).key], at: { x: HEARTH_BRAZIER.x, y: HEARTH_Y + 0.4, z: HEARTH_BRAZIER.z + 4, yaw: 0 } }),
    does: 'when a lord of the dark has drunk the last of the fire, the night waits: the brazier cannot be struck, and a light from a shrine brings the fire and the morning',
    async play(player, _s, t) {
      besiege(t, 99);
      const lord = () => mobs().find((m) => m.missionLord && m.health > 0);
      if (!t.ok(await t.soon(() => { whole(t); return lord(); }, 40), 'no lord came')) return;
      t.set({ hearthFlame: 0 });
      // It stays for twelve seconds after the last blow, for whoever is at it (FINISH_MS, night/lords/run.ts).
      t.ok(await t.soon(() => { whole(t); return !lord() && S().siege?.broken; }, 16), 'the lord that put the fire out is still there');
      await t.watch(() => whole(t), 12);
      t.is([S().isDay, S().dawnRush], [false, null], 'whether it is day, or about to be');
      await t.put({ x: HEARTH_BRAZIER.x, y: HEARTH_Y + 0.4, z: HEARTH_BRAZIER.z + 2.4 }); // a fight pushes
      await t.talk(); await t.seconds(1);
      t.is(S().hearthFlame, 0, 'the flame after a press at the brazier');
      t.set({ lightCarried: true });
      t.ok(await t.soon(() => { whole(t); return S().hearthFlame === 1; }, 5), 'the light in hand at the brazier did not light it');
      t.ok(await t.soon(() => { whole(t); return S().isDay; }, 25), 'the morning did not come with the light');
    },
  },
  {
    id: 'foes-dark-deeper', proves: ['foes-dark-pick'], limit: 120,
    from: () => ({ night: 3, save: (d) => { d.game_state.dark = { step: 0, open: 2, held: [0, 1] }; }, at: { x: HEARTH_BRAZIER.x, y: HEARTH_Y + 0.4, z: HEARTH_BRAZIER.z + 3, yaw: 0 } }),
    does: 'by day at the fire a page asks how deep the night goes: a step that is open is taken at once, one that is not can be read and is not, and the night can be called from it',
    async play(_p, _s, t) {
      t.is(await t.soon(() => t.byId('act-prompt')?.dataset.act === 'deep', 6), true, 'the fire offers the choice');
      await t.talk();
      if (!t.ok(await t.soon(() => t.byId('dark-page') && t.byId('dark-down'), 8), 'no page at the fire')) return;
      const down = '[data-testid="dark-down"]', at = () => Number(t.byId('dark-step').dataset.step);
      for (const n of [1, 2]) { await t.tap(down, 'one step deeper'); await t.seconds(0.4); t.is([at(), S().dark.step], [n, n], 'the step shown and the step picked'); }
      await t.tap(down, 'one step deeper'); await t.seconds(0.4);
      t.is([at(), S().dark.step, !!t.byId('dark-shut'), t.byId('dark-call').disabled], [3, 2, true, true], 'the step shown, the one picked, that it is shut, that no night can be called there');
      await t.tap('[data-testid="dark-up"]', 'one step up'); await t.seconds(0.4);
      await t.tap('[data-testid="dark-call"]', 'call the night');
      t.ok(await t.soon(() => !S().showDark && S().dawnRush, 5), 'the night was not called');
      t.ok(await t.soon(() => !S().isDay && S().siege, 25), 'it did not come');
      t.is([S().dark.step, S().siege.waves > 0], [2, true], 'the step it came on, and that it has waves');
    },
  },
  {
    id: 'foes-dark-held', proves: ['foes-dark-opens'], limit: 200,
    from: () => ({ time: 'night', night: 3, level: 9, save: (d) => { d.game_state.dark = { step: 5, open: 5, held: [4] }; }, at: { x: HEARTH_BRAZIER.x, y: HEARTH_Y + 0.4, z: HEARTH_BRAZIER.z + 5, yaw: 0 } }),
    does: 'a lord beaten while the fire burns opens the next step, and the fifth one held leaves a weapon crate and a new flame',
    async play(_p, _s, t) {
      besiege(t, 99); t.set({ hearthFlame: 0.7 }); // one that hardly touched the fire opens three (game/dark.ts EASILY)
      const lord = () => mobs().find((m) => m.missionLord && m.health > 0), crates = S().cratesOut;
      if (!t.ok(await t.soon(() => { whole(t); return lord(); }, 40), 'no lord came')) return;
      t.ok(lord().missionLord.split(',').length >= 2, `from the third step on it has one nature more: ${lord().missionLord}`);
      const carries = () => { let n = 0; window.__threeScene?.traverse((o) => { if (o.name === 'lord-gear') o.traverse((m) => { if (m.isMesh) n++; }); }); return n; };
      t.ok(await t.soon(() => { whole(t); return carries() > 0; }, 12), 'it stands there with nothing on it that says what it is');
      await t.seconds(4);
      for (const end = t.now() + 70_000; S().dark.open === 5 && t.now() < end;) {
        whole(t);
        const l = lord();
        if (!l) { await t.seconds(0.3); continue; }
        l.health = 1; // its own answers stand: it is struck down by hand, however often it rises
        await t.put({ x: l.position.x, z: l.position.z + 3.4 });
        t.lookAt({ x: l.position.x, y: body().feet + 1, z: l.position.z });
        await t.strike(); await t.seconds(0.5);
      }
      t.ok(!lord(), 'the lord does not fall');
      t.is(S().dark, { step: 5, open: 6, held: [4, 5] }, 'how deep the dark may go now');
      t.is([S().cratesOut > crates, S().crates.owed], [true, ['legendary']], 'a crate in the world, and what the next one holds');
      const said = await t.heard(() => t.seconds(7), 1);
      t.ok(said.some((w) => /new flame|新的火焰/.test(w)), `nothing says that the fire burns otherwise: ${said.join(' | ')}`);
      t.ok(await t.soon(() => { whole(t); return S().isDay; }, 30), 'no morning came');
    },
  },
  {
    id: 'foes-falls-to-the-keeper', proves: ['foes-hold-fell', 'world-shrine-hold-fall'], from: () => byShrine(), limit: 180,
    does: 'a hero who falls with the shrine\'s keeper before them has not lit it; it waits for them, and they are told',
    async play(player, _s, t) {
      const key = await wakeShrine(t);
      if (!key) return;
      for (const end = t.now() + 90_000; S().shrineHold && !hostile().some((m) => m.great) && t.now() < end;) { whole(t); for (const m of hostile()) if (!m.great) eyes().mobs.world.remove(m); await t.step(3); }
      if (!t.ok(hostile().some((m) => m.great), S().shrineHold ? `no keeper came, at wave ${S().shrineHold.wave}` : 'it was over before its keeper came')) return;
      S().damagePlayer(99999, 'corner'); await t.step(2);
      t.is(S().isAlive, false, 'alive after a deadly blow');
      await t.seconds(2);
      t.is(S().litShrines.includes(key), false, 'lit by whoever fell before its end');
      t.is(S().shrineHold, null, 'the fight for it');
      // Nothing is said over the fallen: what came meanwhile waits till they are up (src/ui/useNotices.ts).
      const said = await t.heard(() => player.rise(), 6);
      t.ok(said.some((w) => /shrine|神龛/i.test(w)), `back on their feet nothing says that the light was lost: ${said.join(' | ') || 'no word'}`);
      await t.put(t.spot); t.look(0, 0); await t.seconds(0.5);
      await wakeShrine(t);
    },
  },
  {
    id: 'foes-lantern-lures', proves: ['foes-mix-lantern-mid-siege', 'foes-night-lantern-draws'], limit: 200,
    // From here half the ground round the Hearth is loaded on the lowest setting (two chunks each way), and those who go for the fire can be stood on it.
    from: { at: { x: -47.5, z: -3.5, yaw: -Math.PI / 2 }, time: 'night', night: 1, save: (d) => { d.world_data.blocks.push([`-30_${landAt(-29.5, -3.5).y}_-4`, BLOCK_ID.lantern]); } },
    does: 'a lantern holds those who go for the fire for some twenty seconds, and then they go on to it: it buys the Hearth time and no more',
    async play(_p, _s, t) {
      const light = { x: -29.5, z: -3.5 }, fire = HEARTH_BRAZIER;
      t.is(S().lanterns.length, 1, 'lanterns in the world');
      besiege(t, 2);
      const goes = () => besiegers().filter((m) => !m.hunts);
      // Whoever hunts the hero is taken away as they come: their blows drove them back, and past sixty metres from the Hearth, twelve from here, the whole night comes for the hero
      // and nobody for the fire (src/night/siegeRun.ts ROAM.away).
      if (!t.ok(await t.soon(() => { whole(t); for (const m of besiegers()) if (m.hunts) eyes().mobs.world.remove(m); return goes().length > 1; }, 16), `nobody goes for the fire of a night that ${far(body(), { x: 0, z: 0 }).toFixed(1)} m from it has the hero`)) return;
      const two = goes().slice(0, 2);
      two.forEach((e, i) => { stood(e, light.x + 2, light.z + i * 2 - 1); e.health = e.maxHealth = 9000; });
      await t.watch(() => { for (const m of besiegers()) if (!two.includes(m)) eyes().mobs.world.remove(m); whole(t); }, 13);
      t.ok(two.every((e) => far(e.position, light) < 10), `thirteen seconds later they stand ${two.map((e) => far(e.position, light).toFixed(0)).join(' and ')} m from the lantern: it holds nobody`);
      const on = await t.soon(() => { for (const m of besiegers()) if (!two.includes(m)) eyes().mobs.world.remove(m); return two.some((e) => far(e.position, fire) < 18 && far(e.position, light) > 10); }, 34);
      t.ok(on, `47 seconds later they stand ${two.map((e) => far(e.position, light).toFixed(0)).join(' and ')} m from the lantern and ${two.map((e) => far(e.position, fire).toFixed(0)).join(' and ')} from the fire: one lantern keeps it safe all night`);
    },
  },
  {
    id: 'foes-blood-moon-reload', proves: ['foes-night-reload', 'foes-blood-when'], from: { time: 'night', night: 4 }, reload: true, limit: 150,
    does: 'a page closed under the blood moon opens under it: the same night goes on, and who has fallen in it does not come again',
    async play(_p, _s, t) {
      besiege(t, 1);
      if (!t.ok(await t.soon(() => { whole(t); return besiegers().length >= 3; }, 14), 'the red night brings nobody')) return null;
      t.is(S().siege.blood, true, 'a blood moon on the fourth night');
      let down = 0;
      for (let i = 0; i < 30 && down < 2; i++) {
        whole(t); t.set({ mana: S().maxMana });
        const e = besiegers().sort((a, b) => far(a.position, body()) - far(b.position, body()))[0];
        if (!e) { await t.seconds(0.5); continue; }
        e.health = 1; t.lookAt(t.chest(e));
        if (far(e.position, body()) < 3) await t.strike(); else await t.cast('fire');
        if (await t.soon(() => !t.up(e), 1.2)) down += 1;
      }
      t.ok(S().siege.felled.length >= 2, `two of them felled, and the night counts ${S().siege.felled.length}`);
      whole(t);
      return { felled: S().siege.felled, coins: S().coins, xp: S().totalXP };
    },
    async after(_p, _s, t, was) {
      whole(t);
      t.is(S().isDay, false, 'day');
      if (!t.ok(await t.soon(() => S().siege && !S().siege.cut, 12), 'the night is over for whoever opens the page again')) return;
      t.is(S().siege.blood, true, 'a blood moon still');
      t.ok(was.felled.every((n) => S().siege.felled.includes(n)), `felled before ${was.felled.join(', ')}, and now ${S().siege.felled.join(', ')}`);
      t.ok(S().totalXP >= was.xp && S().coins >= was.coins, 'what was won in it is gone');
      t.ok(await t.soon(() => { whole(t); return besiegers().length > 0; }, 16), 'nobody of it comes after the reload');
    },
  },
  {
    id: 'foes-legend-walks', proves: ['foes-mix-guide-legend-night'], limit: 150,
    from: () => { const all = levels(42), at = all.find((p) => pickCreature(elementForBiome(p.biome), 0, { night: true }) && Math.hypot(p.x, p.z) > 120) ?? all[0]; return { at: { ...at, yaw: 0 }, time: 'night', night: 7 }; },
    does: 'whoever waits out in an element\'s lands by night, as the Guide says, sees its legendary come by, calm, and is told',
    async play(_p, _s, t) {
      const said = await t.heard(() => t.soon(() => { whole(t); return mobs().some((m) => isLegend(m.type)); }, 60), 1.5);
      const e = mobs().find((m) => isLegend(m.type));
      if (!t.ok(e, 'a minute of the night in its lands, and no legendary')) return;
      t.ok(far(e.position, body()) < 60, `it walks ${far(e.position, body()).toFixed(0)} m off`);
      t.ok(said.length > 0, 'and nothing says so');
      t.is(S().playerHealth, t.was.health, 'health before it was struck');
      return { it: e.type, said };
    },
  },
  {
    id: 'foes-ride-to-sea-at-night', proves: ['world-mix-pup-water', 'foes-mix-siege-sea'], from: { at: 'shore', time: 'night', night: 3, pup: { stage: 3 } }, limit: 150,
    does: 'the grown pup is ridden into the sea away from the night\'s monsters: it swims with its rider, and none of them stands on the bed',
    async play(_p, _s, t) {
      if (!t.ok(await t.mountUp(), 'nobody got into the saddle')) return;
      besiege(t, 2);
      await t.soon(() => { whole(t); return besiegers().length > 2; }, 12);
      const came = besiegers().length;
      t.look(t.spot.yaw, 0); t.hands.move({ f: 1 }); await t.watch(() => whole(t), 5); t.hands.move();
      t.ok(landAt(body().x, body().z).wet, `in five seconds they came ${far(body(), t.spot).toFixed(0)} m and are on land`);
      const under = new Set(), doing = new Set();
      await t.watch(() => { whole(t); doing.add(t.hero().doing); for (const m of besiegers()) if (landAt(m.position.x, m.position.z).y < 25) under.add(`${m.type} at ${m.position.y.toFixed(0)}`); }, 8);
      t.is([...doing], ['ride'], 'in the water at night the hero is');
      t.is([...under], [], 'of the night\'s monsters on the sea\'s bed');
      return { came };
    },
  },
];
