// foes.js: monsters, creatures bound and wild, the pup, the dragon and the night, where a story does not lead.
import { blightHeartSite } from '../../../src/world/blightHeart.ts';
import { HEARTH_BRAZIER, HEARTH_Y } from '../../../src/world/homeAnchor.ts';
import { S, body, eyes, far, mobs } from '../page/see.js';
import { landAt } from './places.js';

const post = (t, more = {}) => t.foe('zombie', { still: true, hp: 9000, d: 4, ...more });
const lost = (e) => e.maxHealth - e.health;
const allies = () => mobs().filter((m) => m.isAlly && m.health > 0);
/** Bind held on whoever is in view for as long as a binding takes. */
async function bind(t, s = 1.5) { t.hands.bind(true); await t.seconds(s); t.hands.bind(false); await t.seconds(0.2); }
/** Beside the lair's tower, in the land all scenes are played in. */
const lair = () => { const l = blightHeartSite(), x = l.x - 14, z = l.z - 14; return { x, z, y: landAt(x, z).y + 1, yaw: Math.PI * 1.25 }; };

/** What a creature in the squad does to whoever is near, by itself. */
const SKILL = { slagrunner: 'burn', frostkit: 'spellSlow', jackalumen: null };

export const foes = [
  {
    id: 'foes-husk-slam', proves: ['foes-husk-slam'], from: {}, limit: 120,
    does: 'a Husk has two blows: a swing, and a slam that costs far more and that a step back escapes',
    async play(_p, _s, t) {
      const e = t.foe('zombie', { d: 1.8, hp: 9000 }), acts = new Set(), falls = [];
      let hp = S().playerHealth;
      await t.watch(() => {
        t.lookAt(t.chest(e));
        if (e.act) acts.add(e.act);
        if (S().playerHealth < hp - 0.5) falls.push(Math.round((hp - S().playerHealth) * 10) / 10);
        if (S().playerHealth < S().maxHealth * 0.6) t.set({ playerHealth: S().maxHealth });
        hp = S().playerHealth;
      }, 28);
      t.ok(falls.length >= 3, `it struck ${falls.length} times in 28 s`);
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
    id: 'foes-bind-says-healthy', proves: ['foes-bind-too-healthy'], from: {}, known: 'foes-s-bind-silent',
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
    id: 'foes-bind-says-full', proves: ['foes-squad-let-go'], from: { level: 4, squad: ['zombie', 'zombie'] }, known: 'foes-s-squad-for-good',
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
    id: 'foes-fuse-unasked', proves: ['foes-fuse-by-accident', 'foes-mix-fuse-in-siege'], from: { squad: ['zombie', 'spider'], ember: 100 }, known: 'foes-s-fused-by-accident',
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
  ...Object.entries(SKILL).map(([type, leaves]) => ({
    id: `foes-skill-${type}`, proves: [`foes-${type}-skill`], from: { squad: [type] },
    does: `${type} in the squad goes at who is near with its own skill`,
    async play(_p, _s, t) {
      if (!t.ok(await t.soon(() => allies().some((a) => a.type === type), 10), 'it never came')) return;
      const es = [post(t, { d: 3 }), post(t, { d: 3, side: 2 })];
      t.ok(await t.soon(() => es.some((e) => lost(e) > 0), 16), 'in sixteen seconds it hurt nobody');
      if (leaves) t.ok(await t.soon(() => es.some((e) => t.holds(e, leaves)), 12), `nobody was left with ${leaves}`);
    },
  })),
  {
    id: 'foes-squad-spares-the-catch', proves: ['foes-mix-squad-calm-creature'], from: { squad: ['zombie', 'skeleton', 'spider'] }, known: 'foes-s-squad-kills-the-catch',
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
    id: 'foes-creature-at-home', proves: ['foes-mix-calm-turns-creature'], from: { at: 'home' }, known: 'foes-s-creature-cannot-fight-at-home',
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
    id: 'foes-lair-early', proves: ['foes-dragon-too-early'], from: () => ({ level: 4, at: lair() }), known: 'foes-s-lair-too-early', limit: 90,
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
      await t.seconds(4);
      for (let i = 0; i < 10; i++) {
        const el = i % 2 ? 'frost' : 'fire', hp = [];
        t.set({ playerHealth: S().maxHealth, mana: S().maxMana });
        t.look(...(() => { const c = S().gameCamera.position, p = boss.position, d = Math.hypot(p.x - c.x, p.z - c.z); return [Math.atan2(-(p.x - c.x), -(p.z - c.z)), Math.atan2(p.y + 1 - c.y, d)]; })());
        const look = (async () => { hp.push(...await t.watch(() => S().bossHealth, 1.6)); })();
        await t.cast(el); await look;
        const n = hp.slice(1).map((v, k) => hp[k] - v).filter((v) => v > 0.5);
        if (n.length) falls[el].push(n);
      }
      if (!t.ok(falls.fire.length && falls.frost.length, `of ten spells ${falls.fire.length} balls and ${falls.frost.length} spears met it`)) return;
      t.ok(falls.fire.every((n) => n.length === 1), `one ball hurt it ${Math.max(...falls.fire.map((n) => n.length))} times`);
      return falls;
    },
  },
  {
    id: 'foes-dragon-great-rune', proves: ['powers-cata-dragon', 'powers-who-dragon-runes'], from: () => ({ level: 12, at: lair(), night: 3, runes: { 'steel-great': 3 } }), known: 'powers-s-great-rune-dragon', limit: 120,
    does: 'the great rune the hero wears comes against the dragon alone as well',
    async play(_p, _s, t) {
      if (!t.ok(await t.soon(() => eyes().boss.active, 12), 'no dragon came')) return;
      const boss = eyes().boss;
      await t.seconds(4);
      for (let i = 0; i < 3; i++) {
        t.set({ playerHealth: S().maxHealth, mana: S().maxMana });
        const c = S().gameCamera.position, p = boss.position;
        t.look(Math.atan2(-(p.x - c.x), -(p.z - c.z)), Math.atan2(p.y + 1 - c.y, Math.hypot(p.x - c.x, p.z - c.z)));
        const mana = S().mana;
        await t.hands.spell(0, true, t.step); await t.seconds(1);
        // The stream is paid for as it burns; a rune's blade when it is let go.
        const streams = S().mana < mana - 14;
        await t.hands.spell(0, false, t.step); await t.seconds(0.8);
        if (!streams) return;
      }
      t.ok(false, 'three times the plain stream came and not the Great Blade');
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
      Object.assign(e, { speed: 0, damage: 0 }); e.health = e.maxHealth * 0.15;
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
    id: 'foes-relight', proves: ['foes-mix-fire-pup-talk'], from: { at: 'home', time: 'night' }, known: 'foes-s-relight-says-nobody',
    does: 'the fire is lit again by a press beside it, also with a Husk about',
    async play(_p, _s, t) {
      t.set({ hearthFlame: 0 }); await t.seconds(0.5);
      await t.put({ x: HEARTH_BRAZIER.x, z: HEARTH_BRAZIER.z + 2.2, y: HEARTH_Y + 1 });
      t.lookAt({ ...HEARTH_BRAZIER, y: HEARTH_Y + 2 }); await t.seconds(0.4);
      t.foe('zombie', { d: 0, side: 2.4, hp: 9000 });
      await t.seconds(0.6);
      const said = await t.heard(() => t.talk(), 1);
      t.ok(S().hearthFlame > 0, `the prompt "${t.prompt()}", the answer ${said.join(' | ') || 'nothing'}, and the fire is out`);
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
      t.ok(es.every((e) => far(e.position, body()) > 1.6), `one stands ${Math.min(...es.map((e) => far(e.position, body()))).toFixed(1)} m from the hero`);
    },
  },
];
