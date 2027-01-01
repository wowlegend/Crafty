// arms.js: what each weapon and relic is said to do, done; and the bag, the shops and the forge pressed as an impatient hand presses them.
import { tossHeight } from '../../../src/game/mobSlide.ts';
import { weaponByName } from '../../../src/game/weapons.ts';
import { S, body, count, far, mobs } from '../page/see.js';
import { fair } from './tools.js';

const post = (t, more = {}) => t.foe('zombie', { still: true, hp: 9000, d: 2.2, ...more });
const lost = (e) => e.maxHealth - e.health;
/** Set `e` down `d` metres ahead again, from wherever the last blow threw it. */
function back(t, e, d) { const p = t.ahead(d); e.slide = e.toss = null; e.position.x = p.x; e.position.z = p.z; }
const slowed = (t, e) => (e.spellSlowUntil ?? 0) > t.now() ? e.spellSlowMult ?? 1 : 1;
/** What a string of `n` light blows takes of `e`, one after another. */
async function string(t, e, n = 3, gap = 0.55) {
  const out = [];
  for (let i = 0; i < n; i++) { t.lookAt(t.chest(e)); const had = e.health; await t.strike(); await t.seconds(gap); out.push(Math.round(had - e.health)); }
  return out;
}
/** A tile of the bag pressed until it is worn or used: a thumb's first press only looks at it. */
async function wear(t, name) {
  await t.tap(`[data-item="${name}"]`, name); await t.seconds(0.2);
  if (t.hands.kind === 'touch') { await t.tap('[data-testid="item-act"]', 'the button on its card'); await t.seconds(0.2); }
}
const slotOf = (name) => Object.keys(S().equipment).find((k) => S().equipment[k] === name);

/** What each wonder of a weapon (game/wonders.ts) does that a blow without it does not: who stands where, what the hero does, and what came of it. Those of a parry and
 *  of the night are the unit tests' (powers/wonders.test.ts). */
const LAST = 'last', GREAT = 'great', KILL = 'kill';
const WONDERS = [
  ['moonfall', LAST, { at: { d: 3.4, side: 2.4 } }], ['longarm', LAST, { at: { d: 6 } }], ['shackle', LAST, { at: { d: 3.6, side: 2.6 }, again: true }], ['thunderhead', LAST, { on: true, s: 3 }], ['skyhook', LAST, { up: true }],
  ['riptide', GREAT, { at: { d: 7 } }], ['bellringer', GREAT, { at: { d: 0.8, side: 4.6 } }], ['dragonbreath', GREAT, { at: { d: 5.6 } }], ['broadside', GREAT, { at: { d: 8 }, s: 2.4 }], ['tickingbomb', GREAT, { on: true, s: 2.6 }], ['smallwonder', GREAT, { small: true }],
  ['irongarden', KILL, { at: { d: 3.2 }, s: 1.6 }], ['firework', KILL, { at: { d: 8 }, s: 2 }],
];
/** Whether wonder `id` was seen to do what it says. */
async function wonder(t, id, how, { at, on, up, small, again, s = 1.4 }) {
  t.alone(); t.set({ wonders: { known: { [id]: 1 }, on: { [S().equipment.weapon]: [id] } }, playerHealth: S().maxHealth });
  await t.put(t.spot); t.look(0); await t.seconds(0.6); // the last string is over, so that a held press is a great blow
  const e = post(t, how === KILL ? { hp: 6, d: 2.4 } : {}), other = at && t.foe('zombie', { still: true, hp: 9000, ...at });
  let high = 0, shrank = false;
  const watch = () => { high = Math.max(high, e.position.y - (S().getMobFloor?.(e.position.x, e.position.z, e.position.y) ?? e.position.y)); shrank ||= e.smallUntil > 0; };
  if (how === GREAT) { t.lookAt(t.chest(e)); await t.strike(0.75); await t.seconds(0.3); } else for (let i = 0; i < (how === KILL ? 1 : 3); i++) { if (e.health > 0) { back(t, e, 2.2); t.lookAt(t.chest(e)); } await t.strike(); await t.seconds(0.42); watch(); }
  const had = e.health;
  if (again) { back(t, e, 2.2); await t.strike(); }
  await t.watch(watch, s);
  return other ? lost(other) > 0 : on ? had > e.health : small ? shrank : up ? high > 1.2 || e.liftedUntil > 0 : false;
}

/** How many living weapons are drawn (render/BladeLife.tsx): in the player's own hands, which are a scene of their own, and in the world. */
const alive = () => { let n = 0; for (const s of [window.__threeScene, window.__craftyTest?.call('viewmodel')?.scene]) s?.traverse((o) => { if (o.name === 'blade-life') n++; }); return n; };

export const arms = [
  {
    id: 'arms-wonders', proves: ['arms-wonders'], from: { weapon: 'Everfrost', at: 'floor', half: 24 }, limit: 170,
    does: 'each wonder in a weapon does what it says, and does it to whom the blade did not reach',
    async play(_p, _s, t) {
      const not = [];
      // Twice: a blow that lands on the hero as they gather a great one breaks it off.
      for (const [id, how, more] of WONDERS) if (!(await wonder(t, id, how, more)) && !(await wonder(t, id, how, more))) not.push(id);
      t.is(not, [], 'wonders that did nothing');
      return { n: WONDERS.length };
    },
  },
  {
    id: 'arms-alive', proves: ['arms-alive'], from: { weapon: 'Emberbrand', view: 'eyes' },
    does: 'a rare weapon burns in the player\'s own hands',
    async play(_p, _s, t) {
      t.ok(await t.soon(() => alive() > 0, 10), 'nothing burns on Emberbrand');
      await t.strike(); await t.seconds(0.2);
      await t.picture?.('ember-eyes');
      return { alive: alive() };
    },
  },
  {
    id: 'arms-alive-behind', proves: ['arms-alive'], from: { weapon: 'Everfrost', view: 'behind' },
    does: 'a rare weapon is alive in the hero\'s hand, and a swing drags its cold through the air',
    async play(_p, _s, t) {
      t.ok(await t.soon(() => alive() > 0, 10), 'nothing falls from Everfrost');
      await t.strike(); await t.seconds(0.2);
      await t.picture?.('frost-behind');
      return { alive: alive() };
    },
  },
  {
    id: 'arms-bramble', proves: ['arms-bramble'], from: { weapon: 'Bramble Blade' },
    does: 'Bramble Blade: the last cut of the string roots whom it hits',
    async play(_p, _s, t) {
      const e = post(t, {});
      await string(t, e, 2);
      const two = slowed(t, e);
      await string(t, e, 1);
      t.ok(slowed(t, e) <= 0.26, `after the third cut its pace is ${slowed(t, e)} (after two ${two})`);
    },
  },
  {
    id: 'arms-tidepiercer', proves: ['arms-tidepiercer'], from: { weapon: 'Tidepiercer' },
    does: 'Tidepiercer: any hit slows to under half pace',
    async play(_p, _s, t) {
      const e = post(t, { d: 2.6 });
      await string(t, e, 1);
      t.ok(slowed(t, e) <= 0.5, `after a hit its pace is ${slowed(t, e)}`);
    },
  },
  {
    id: 'arms-emberbrand', proves: ['arms-emberbrand'], from: { weapon: 'Emberbrand' },
    does: 'Emberbrand: the last cut sets whom it hits alight, and the fire goes on hurting',
    async play(_p, _s, t) {
      const e = post(t, {});
      await string(t, e, 3);
      const had = e.health;
      await t.seconds(2.5);
      t.ok(had - e.health >= 5, `in 2.5 s after the string it lost ${(had - e.health).toFixed(1)} more`);
      t.ok(t.holds(e, 'burn'), 'no flames are on it');
    },
  },
  {
    id: 'arms-reaver', proves: ['arms-reaver'], from: { weapon: 'Reaver' },
    does: 'the Reaver takes far more of who is under two fifths of their health',
    async play(_p, _s, t) {
      const e = post(t, {}), a = (await string(t, e, 1, 1.6))[0];
      e.health = e.maxHealth * 0.3;
      const b = (await string(t, e, 1, 1.6))[0];
      t.between(b / a, 1.3, 2.4, 'times as much of the weak one'); // a crit is half as much again
    },
  },
  {
    id: 'arms-maul', proves: ['arms-maul'], from: { weapon: "Mason's Maul" },
    does: 'Mason\'s Maul takes more of the big than of the small',
    async play(_p, _s, t) {
      const blows = (e) => fair(async () => { const took = []; for (let i = 0; i < 3; i++) { back(t, e, 2.2); took.push(...await string(t, e, 1, 2.2)); } return took; });
      const e = post(t, {}); // as much to take as the big one, and no more of a monster than 149 health make
      e.maxHealth = 149;
      const small = await blows(e);
      e.maxHealth = 9000;
      const big = await blows(e);
      t.ok([...small, ...big].every((n) => n > 0), 'a blow of it missed one 2 m off');
      t.between(Math.min(...big) / Math.min(...small), 1.3, 1.4, 'times as much of the big one'); // a third harder, as its card says; the least of each: one that sleeps by day takes the first at twice
      return { small, big };
    },
  },
  {
    id: 'arms-pike', proves: ['arms-pike'], from: { weapon: "Watchman's Pike" },
    does: 'Watchman\'s Pike reaches a metre farther than another spear',
    async play(_p, _s, t) {
      const reach = async () => {
        let most = 0;
        for (const d of [4, 4.4, 4.8, 5.2, 5.6]) { const e = post(t, { d }); t.lookAt(t.chest(e)); await t.strike(); await t.seconds(0.9); if (lost(e) > 0) most = d; t.alone(); await t.put(t.spot); t.look(0, 0); }
        return most;
      };
      const pike = await reach();
      S().addToInventory('Hunting Spear', 1); S().equipItem('weapon', 'Hunting Spear');
      await t.seconds(1.5);
      const spear = await reach();
      t.ok(pike >= spear + 0.7, `the pike reaches ${pike} m, a hunting spear ${spear}`);
      return { pike, spear };
    },
  },
  {
    id: 'arms-gravecleaver', proves: ['arms-gravecleaver'], from: { weapon: 'Gravecleaver', health: 60 },
    does: 'Gravecleaver: a kill with the blade gives back a twelfth of all health',
    async play(_p, _s, t) {
      const e = post(t, { hp: 5 }), had = S().playerHealth;
      t.lookAt(t.chest(e)); await t.strike(); await t.seconds(1.2);
      t.ok(!t.up(e), 'it stands');
      t.ok(S().playerHealth - had >= S().maxHealth * 0.07, `health went from ${had.toFixed(0)} to ${S().playerHealth.toFixed(0)} of ${S().maxHealth}`);
    },
  },
  {
    id: 'arms-gravecleaver-fire', proves: ['arms-gravecleaver'], from: { weapon: 'Gravecleaver', health: 60 },
    does: 'Gravecleaver heals for a kill by a spell too, as its words say of every kill',
    async play(_p, _s, t) {
      const e = post(t, { hp: 5, d: 7 }), had = S().playerHealth;
      t.lookAt(t.chest(e)); await t.step(2); await t.cast('fire'); await t.seconds(1);
      t.ok(!t.up(e), 'it stands');
      t.ok(S().playerHealth - had >= S().maxHealth * 0.07, `health went from ${had.toFixed(0)} to ${S().playerHealth.toFixed(0)} of ${S().maxHealth}`);
    },
  },
  {
    id: 'arms-sunsplitter', proves: ['arms-sunsplitter'], from: { weapon: 'Sunsplitter', at: 'floor', half: 22 },
    does: 'Sunsplitter: a great blow sends a wave of light on that cuts all in its way',
    async play(_p, _s, t) {
      const es = [post(t, { d: 2.4 }), post(t, { d: 8 }), post(t, { d: 14 })];
      t.lookAt(t.chest(es[0])); await t.step(2);
      await t.strike(1.4); await t.seconds(2);
      t.ok(es.every((e) => lost(e) > 10), `those at 2, 8 and 14 m took ${es.map((e) => lost(e).toFixed(0)).join(', ')}`);
    },
  },
  {
    id: 'arms-worldbreaker', proves: ['arms-worldbreaker'], from: { weapon: 'Worldbreaker', at: 'floor', half: 16 },
    does: 'Worldbreaker: its quake reaches past another hammer\'s and tosses whom it meets',
    async play(_p, _s, t) {
      const quake = async () => {
        const es = [2.2, 5, 10.6].map((d) => post(t, { d })), high = es.map(() => 0);
        t.lookAt(t.chest(es[0])); await t.step(2);
        await t.strike(1.4);
        await t.watch(() => es.forEach((e, i) => { high[i] = Math.max(high[i], tossHeight(e, t.now())); }), 2);
        const r = { took: es.map((e) => Math.round(lost(e))), high: Math.max(...high) };
        t.alone(); await t.put(t.spot); t.look(0, 0);
        return r;
      };
      const w = await quake();
      S().addToInventory("Mason's Maul", 1); S().equipItem('weapon', "Mason's Maul");
      await t.seconds(1.5);
      const m = await quake();
      t.ok(w.took.every((n) => n > 0) && !m.took[2], `of those at 2, 5 and 10.6 m it took ${w.took.join(', ')}; a maul ${m.took.join(', ')}`);
      t.ok(w.high > m.high + 0.3, `it tosses them ${w.high.toFixed(1)} m up, a maul ${m.high.toFixed(1)}`);
      return { w, m };
    },
  },
  {
    id: 'arms-everfrost-water', proves: ['arms-mix-frost-sea-ship', 'arms-mix-belt-sea'], from: { weapon: 'Everfrost', at: 'shore' },
    does: 'with Everfrost in hand the hero walks out over the sea on ice',
    async play(_p, _s, t) {
      const a = body();
      t.hands.move({ f: 1 });
      const swam = (await t.watch(() => t.hero().doing === 'swim', 4)).filter(Boolean).length;
      t.hands.move();
      t.ok(far(a, body()) > 12, `in four seconds the hero came ${far(a, body()).toFixed(1)} m out`);
      t.ok(swam < 4, `and swam for ${swam} frames of it`);
      await t.seconds(4);
      t.ok(t.hero().doing !== 'swim', 'standing still the ice under the feet melts');
    },
  },
  {
    id: 'arms-axe-flies', proves: ['arms-axe-call', 'arms-axe-hand', 'arms-mix-axe-swap'], from: { weapon: 'Wood Axe', bag: { 'Militia Sword': 1 } },
    does: 'a thrown axe hits one far off and comes home, also to a hand that holds a sword by then, and no weapon is lost',
    async play(player, _s, t) {
      const e = post(t, { d: 8 });
      t.lookAt(t.chest(e)); await t.step(2);
      await t.strike(1.3); await t.seconds(0.6);
      const had = lost(e);
      await t.page('bag'); await wear(t, 'Militia Sword'); await player.close();
      await t.seconds(2);
      t.ok(had > 0 || lost(e) > 0, 'the thrown axe never met one 8 m off');
      t.is(S().equipment.weapon, 'Militia Sword', 'in the hand');
      t.is(count('Wood Axe'), 1, 'Wood Axes owned');
      e.health = e.maxHealth; e.position.x = body().x; e.position.z = body().z - 2;
      const [cut] = await string(t, e, 1);
      t.ok(cut > 0, 'the sword does not cut after it');
    },
  },
  {
    id: 'arms-bare-hand', proves: ['arms-bare-hand'], from: {},
    does: 'with no weapon worn a blow still lands, for little',
    async play(player, _s, t) {
      const e = post(t, { d: 1.9 }), [armed] = await string(t, e, 1, 1);
      await t.page('bag'); await t.tap('[data-testid="weapon-slot"]', 'the weapon worn'); await t.seconds(0.2);
      if (S().equipment.weapon) { await t.tap('[data-testid="item-act"]', 'Take off'); await t.seconds(0.2); }
      t.is(S().equipment.weapon, null, 'in the hand');
      await player.close(); await t.seconds(0.8);
      const [bare] = await string(t, e, 1, 1);
      t.ok(bare > 0, 'a bare hand does nothing');
      t.ok(bare < armed, `a bare hand took ${bare}, an iron sword ${armed}`);
    },
  },
  {
    id: 'arms-swim-swing', proves: ['arms-water-saddle'], from: { weapon: 'Tidepiercer', pup: { stage: 3 } },
    does: 'in the saddle a weapon keeps its art',
    async play(_p, _s, t) {
      if (!t.ok(await t.mountUp(), 'nobody got into the saddle')) return;
      const e = post(t, { d: 3 });
      for (let i = 0; i < 3 && !lost(e); i++) { t.lookAt(t.chest(e)); await t.strike(); await t.seconds(0.8); }
      t.ok(lost(e) > 0, 'three thrusts from the saddle touched nobody');
      t.ok(slowed(t, e) <= 0.5, 'Tidepiercer does not slow from the saddle');
    },
  },
  // ---- the relics
  {
    id: 'arms-lodestone', proves: ['arms-lodestone', 'powers-relic-lodestone'], from: { relic: 'Lodestone' },
    does: 'Lodestone: whoever falls leaves a stone round the hero, and a great blow sends them',
    async play(_p, _s, t) {
      for (let i = 0; i < 2; i++) { const e = post(t, { hp: 5 }); t.lookAt(t.chest(e)); await t.strike(); await t.soon(() => !t.up(e), 1.5); await t.seconds(0.5); }
      const f = post(t, { d: 9 });
      t.lookAt(t.chest(f)); await t.step(2);
      await t.strike(1.1); await t.seconds(1.4);
      t.ok(lost(f) > 5, 'after two kills a great blow sends no stone at one 9 m off');
    },
  },
  {
    id: 'arms-prism-shard', proves: ['arms-prism-shard'], from: { relic: 'Prism Shard' },
    does: 'Prism Shard: the fire of one that dies jumps to those near it',
    async play(_p, _s, t) {
      const e = post(t, { hp: 400 }), near = [1.6, -1.6, 3].map((side) => post(t, { d: 3.4, side }));
      e.burnUntil = t.now() + 6000; e.burnBy = 'player'; e.health = 3;
      t.lookAt(t.chest(e)); await t.strike(); await t.seconds(1);
      t.ok(!t.up(e), 'it stands');
      const lit = near.filter((n) => t.holds(n, 'burn')).length;
      t.ok(lit >= 2, `${lit} of three beside it caught its fire`);
    },
  },
  {
    id: 'arms-thorn-heart', proves: ['arms-thorn-heart'], from: { relic: 'Thorn Heart' }, limit: 90,
    does: 'Thorn Heart: what strikes the hero takes it back',
    async play(_p, _s, t) {
      const e = t.foe('zombie', { d: 1.7, hp: 9000 });
      t.lookAt(t.chest(e));
      const hit = await t.soon(() => S().playerHealth < t.was.health - 0.5, 14);
      if (!t.ok(hit, 'the Husk never struck')) return;
      await t.seconds(0.4);
      t.ok(lost(e) >= (t.was.health - S().playerHealth) * 1.5, `the hero lost ${(t.was.health - S().playerHealth).toFixed(1)}, the Husk ${lost(e).toFixed(1)}`);
    },
  },
  {
    id: 'arms-thorn-heart-stomp', proves: ['arms-thorn-heart'], from: { relic: 'Thorn Heart' }, limit: 90,
    does: 'Thorn Heart answers a brute\'s stomp as well',
    async play(_p, _s, t) {
      const e = t.foe('moss_brute', { d: 2.4, hp: 9000 });
      const falls = [];
      let hp = S().playerHealth, eh = e.health;
      for (let i = 0; i < 3; i++) {
        t.lookAt(t.chest(e));
        if (!await t.soon(() => S().playerHealth < hp - 0.5, 12)) break;
        await t.seconds(0.4);
        falls.push([hp - S().playerHealth, eh - e.health]);
        t.set({ playerHealth: S().maxHealth }); hp = S().playerHealth; eh = e.health;
      }
      if (!t.ok(falls.length, 'the brute never struck')) return;
      t.ok(falls.every(([, back]) => back > 0), `blows taken and given back: ${falls.map((f) => f.map((n) => n.toFixed(0)).join(' and ')).join('; ')}`);
    },
  },
  {
    id: 'arms-ghost-tame', proves: ['arms-mix-ghost-tame'], from: { relic: 'Ghost Blades' },
    does: 'Ghost Blades let a foe that is weak enough to bind live while it is bound',
    async play(_p, _s, t) {
      const e = post(t, { d: 5, hp: 60 });
      e.health = 14;
      t.lookAt(t.chest(e)); await t.step(2);
      // The thread is on it, and it comes on through the blades, which go round 2.4 m off.
      t.hands.bind(true); await t.seconds(0.3); back(t, e, 2); t.lookAt(t.chest(e)); await t.seconds(1.5); t.hands.bind(false);
      t.ok(e.isAlly, e.health > 0 ? 'it was not bound' : 'the blades killed it in the middle of the binding');
    },
  },
  {
    id: 'arms-last-word-chain', proves: ['arms-mix-lastword-frozen'], from: { relic: 'Last Word', relicTier: 3 },
    does: 'Last Word: one kill in a pack of weak ones ends them one after another, and each is paid for once',
    async play(_p, _s, t) {
      const es = Array.from({ length: 9 }, (_, i) => post(t, { d: 2 + Math.floor(i / 3) * 1.3, side: ((i % 3) - 1) * 1.3, hp: 100 }));
      for (const e of es.slice(1)) e.health = 12;
      es[0].health = 5;
      const xp = S().totalXP;
      t.lookAt(t.chest(es[0])); await t.step(2);
      await t.strike(); await t.seconds(2.5);
      const down = es.filter((e) => !t.up(e)).length;
      t.ok(down >= 6, `${down} of nine fell`);
      await t.seconds(2);
      t.ok(S().totalXP - xp <= down * 26 * 2.2, `${down} Husks paid ${S().totalXP - xp} XP`);
      return { down, xp: S().totalXP - xp };
    },
  },
  {
    id: 'arms-blood-cup-beast', proves: ['arms-mix-relic-form'], from: { relic: 'Blood Cup', ember: 100, heart: 'beast', health: 60 },
    does: 'Blood Cup goes on healing in a beast\'s body',
    async play(_p, _s, t) {
      await t.wake();
      if (!t.ok(await t.soon(() => S().beastFormActive, 4), 'no beast came of a full fire')) return;
      const e = post(t, { d: 2.4, hp: 5 });
      t.lookAt(t.chest(e)); await t.seconds(0.4);
      const had = S().playerHealth;
      for (let i = 0; i < 3 && t.up(e); i++) { await t.strike(); await t.seconds(0.6); }
      t.ok(!t.up(e), 'the beast did not fell it');
      t.ok(S().playerHealth - had >= S().maxHealth * 0.06, `health went from ${had.toFixed(0)} to ${S().playerHealth.toFixed(0)}`);
    },
  },
  // ---- the bag, the shops
  {
    id: 'arms-wear-twice', proves: ['arms-bag-shelves'], from: { bag: { 'Iron Helmet': 1 } },
    does: 'two quick presses on Wear leave the thing on',
    async play(player, _s, t) {
      await t.page('bag');
      const tile = document.querySelector('[data-item="Iron Helmet"]');
      if (!t.ok(tile, 'no Iron Helmet in the bag')) return;
      tile.focus(); await t.seconds(0.2);
      // A controller wears what the ring is on; on the way to the card's button it would look at other things.
      if (t.hands.kind === 'pad') for (let i = 0; i < 2; i++) { t.hands.press('south'); await t.step(4); }
      else for (let i = 0; i < 2; i++) { const b = t.byId('item-act'); if (b) t.hands.tap(b, 'Wear'); await t.step(4); while (t.hands.busy?.()) await t.step(); }
      await t.seconds(0.3);
      t.is(slotOf('Iron Helmet'), 'head', 'the helmet is on the');
      await player.close();
    },
  },
  {
    id: 'arms-sell-twice', proves: ['arms-trade-open'], from: { bag: { Everfrost: 1, 'Militia Sword': 1 } },
    does: 'two quick presses on Sell at Bram\'s sell one weapon, never the next one as well',
    async play(player, _s, t) {
      await t.page('trade');
      const button = () => document.querySelector('[role="dialog"] button[aria-label*="Militia Sword"]');
      if (!t.ok(button(), 'no Sell for the Militia Sword')) return;
      const { x, y } = (({ left, top, width, height }) => ({ x: left + width / 2, y: top + height / 2 }))(button().getBoundingClientRect());
      t.hands.tap(button(), 'Sell'); await t.step(3); while (t.hands.busy?.()) await t.step();
      const under = document.elementFromPoint(x, y)?.closest('button');
      if (under && under.closest('[role="dialog"]')) { t.hands.tap(under, 'Sell again'); await t.step(3); while (t.hands.busy?.()) await t.step(); }
      await t.seconds(0.4);
      t.is([count('Everfrost'), count('Militia Sword')], [1, 0], 'Everfrosts and Militia Swords left');
      t.ok(S().coins > t.was.coins, 'it was not paid for');
      await player.close();
    },
  },
  {
    id: 'arms-potion', proves: ['arms-mix-potion-form'], from: { health: 40, bag: { 'Health Potion': 3 } },
    does: 'a potion in the bag heals and is spent; a full hero keeps it',
    async play(player, _s, t) {
      const had = S().playerHealth;
      await t.page('bag'); await wear(t, 'Health Potion');
      t.ok(S().playerHealth >= had + 25, `health went from ${had.toFixed(0)} to ${S().playerHealth.toFixed(0)}`);
      t.is(count('Health Potion'), 2, 'potions left');
      t.set({ playerHealth: S().maxHealth }); await t.seconds(0.3);
      await wear(t, 'Health Potion').catch(() => {});
      t.is(count('Health Potion'), 2, 'potions left of a hero who is whole');
      await player.close();
    },
  },
  {
    id: 'arms-pad-ring', proves: ['arms-bag-pad-place'], hands: ['pad'], from: { bag: { 'Iron Helmet': 1, 'Iron Chestplate': 1, 'Iron Boots': 1, 'Health Potion': 1 }, health: 50 },
    does: 'with a controller, using the last of a thing leaves the next one in hand and not the top of the page',
    async play(player, _s, t) {
      await t.page('bag');
      await t.tap('[data-item="Health Potion"]', 'Health Potion'); await t.seconds(0.4);
      t.is(count('Health Potion'), 0, 'potions left');
      const on = document.activeElement;
      t.ok(on && on !== document.body && on.closest('[role="dialog"]'), `after it the ring is on ${on === document.body ? 'nothing' : on?.tagName}`);
      await player.close();
    },
  },
  {
    id: 'arms-crate-escape', proves: ['arms-crate-safe', 'arms-crate-from-bag'], from: { save: (d) => { d.progression.crates = { ...d.progression.crates, gift: false }; }, bag: { 'Weapon Crate': 1 } },
    does: 'a crate opened and the page closed while its reel turns still gives its weapon',
    async play(player, _s, t) {
      const own = () => Object.entries(S().inventory.blocks).reduce((n, [, v]) => n + (v || 0), 0), had = own();
      await t.page('crates');
      const open = t.byId('crate-open');
      if (!t.ok(open && !open.disabled, 'the crate cannot be opened')) return;
      await player.tap('crate-open'); await t.seconds(0.6);
      await player.close(); await t.seconds(0.4);
      t.ok(S().showCrates === false, 'the page is still open');
      t.ok(own() >= had, `things owned went from ${had} to ${own()}: the crate is gone and nothing came of it`);
      t.is(t.hero().ready, true, 'ready to fight after it');
    },
  },
  {
    id: 'arms-crate-blows', proves: ['arms-crate-blows'], from: { save: (d) => { d.progression.crates = { ...d.progression.crates, gift: false }; }, bag: { 'Weapon Crate': 3 }, at: 'floor', half: 24 }, limit: 90,
    does: 'the bag\'s crates laid out before the player are broken open by blows, and each gives a weapon that is told',
    async play(player, see, t) {
      const lie = () => [...see.eyes().loot.entities].filter((l) => l.crate), won = () => Object.entries(S().inventory.blocks).filter(([k]) => weaponByName(k)).reduce((n, [, v]) => n + (v || 0), 0), had = won();
      await t.page('crates');
      await player.tap('crate-lay'); await t.seconds(2);
      t.is([lie().length, S().inventory.blocks['Weapon Crate'] ?? 0, S().showCrates], [3, 0, false], 'crates that lie there, left in the bag, page open');
      let blows = 0, told = false;
      while (lie().some((c) => c.strike?.burstAt === undefined) && blows < 24) {
        const c = lie().find((o) => o.strike?.burstAt === undefined);
        t.lookAt({ x: c.position.x, y: c.position.y + 0.4, z: c.position.z });
        await t.strike(); await t.seconds(0.5); blows += 1;
        told ||= !!t.byId('crate-card');
      }
      await t.seconds(1.2);
      told ||= !!t.byId('crate-card');
      t.is(won() - had, 3, 'weapons they gave');
      t.ok(told, 'no card told what was in them');
      return { blows };
    },
  },
  {
    id: 'arms-drops-at-shore', proves: ['arms-drop-water'], from: { at: 'shore' },
    does: 'what falls out of a monster over the sea can still be picked up',
    async play(player, see, t) {
      const e = post(t, { d: 5, hp: 5 }), had = S().coins + S().totalXP;
      t.lookAt(t.chest(e)); await t.cast('fire'); await t.seconds(1.5);
      t.ok(!t.up(e), 'it stands');
      t.ok(S().coins + S().totalXP > had, 'its kill paid nothing');
      const lies = [...see.eyes().loot.entities].filter((l) => far(l.position, body()) < 20);
      for (const l of lies) { const y = t.landAt(l.position.x, l.position.z).y; t.ok(l.position.y > y - 1.5, `${l.itemKey ?? l.item ?? 'something'} lies ${(y - l.position.y).toFixed(1)} m under the ground`); }
      t.ok(!mobs().includes(e) || e.dyingUntil, 'its body is still about');
      return { lies: lies.length };
    },
  },
  // ---- in the middle of a fight
  {
    id: 'arms-potion-in-a-fight', proves: ['arms-potion-key'], from: { health: 40, flasks: 1, bag: { 'Health Potion': 3 } },
    does: 'one press drinks in the middle of a fight, the flask first and then a potion: no page opens, a hasty second press wastes none, and the next blow lands',
    async play(_p, _s, t) {
      const e = post(t, {});
      t.lookAt(t.chest(e)); await t.strike(); await t.seconds(0.3);
      for (const [flasks, potions] of [[0, 3], [0, 2]]) {
        t.set({ playerHealth: 40 });
        t.hands.drink(); await t.step(3); t.hands.drink();
        t.ok(await t.soon(() => S().playerHealth >= 65, 1.4), `health went from 40 to ${S().playerHealth.toFixed(0)}`);
        t.is([S().flasks, count('Health Potion')], [flasks, potions], 'flasks and potions left');
        await t.seconds(0.4);
      }
      t.is(t.openPanel(), [], 'pages open');
      const was = e.health;
      t.lookAt(t.chest(e)); await t.strike(); await t.seconds(0.5);
      t.ok(e.health < was, 'the blow after the draught hit nobody');
    },
  },
  {
    id: 'arms-falls-with-axe-out', proves: ['arms-mix-axe-death'], from: { weapon: 'Wood Axe' }, limit: 120,
    does: 'a hero who falls while their axe is in the air rises with it in hand, and can throw it again',
    async play(player, _s, t) {
      const e = post(t, { d: 8 });
      t.lookAt(t.chest(e)); await t.step(2);
      await t.strike(1.3);
      if (!t.ok(await t.soon(() => lost(e) > 0, 1.5), 'the thrown axe never met one 8 m off')) return;
      t.set({ _spawnTime: 0 }); S().damagePlayer(99999, 'corner');
      if (!t.ok(await t.soon(() => !S().isAlive, 1), 'the blow did not kill')) return;
      await t.seconds(1.5);
      await player.rise();
      t.is(S().equipment.weapon, 'Wood Axe', 'worn after it');
      t.is(count('Wood Axe'), 0, 'Wood Axes in the bag beside it');
      await t.soon(() => t.hero().ready, 5);
      const near = post(t, {});
      t.ok((await string(t, near, 2)).some((n) => n > 0), 'two blows with it hit nobody');
      t.alone();
      // They rise at home, and six metres before them stand the horns of the Hearth's fire (src/render/villageGeometry.ts): whoever is put down there stands in its stones,
      // once the village is solid. The throw is over open land.
      await t.put(t.spot); t.look(0, 0); await t.step(2);
      const e2 = post(t, { d: 6 });
      await t.seconds(0.6); t.lookAt(t.chest(e2)); await t.step(2);
      await t.strike(1.3); await t.seconds(1.2);
      t.ok(lost(e2) > 0, 'thrown again it did not reach one 6 m off');
    },
  },
  {
    id: 'arms-level-while-fallen', proves: ['arms-mix-level-dead'], from: { level: 6 }, limit: 120,
    does: 'a level that comes to a fallen hero is kept, and neither fills their bar nor stands them up: they rise with it by Respawn',
    async play(player, _s, t) {
      const most = S().maxHealth;
      t.set({ _spawnTime: 0 }); S().damagePlayer(99999, 'corner');
      if (!t.ok(await t.soon(() => !S().isAlive, 1), 'the blow did not kill')) return;
      S().grantXP(3000);
      await t.seconds(1.5);
      t.ok(S().level > 6, `level ${S().level} after 3000 XP`);
      t.is(S().playerHealth, 0, 'health behind the death screen');
      t.is(S().isAlive, false, 'alive without Respawn');
      const level = S().level;
      await player.rise();
      t.is(S().level, level, 'level after the rise');
      t.ok(S().playerHealth > most, `risen with ${S().playerHealth.toFixed(0)} health, before it the most was ${most}`);
      if (t.openPanel().length) await player.close();
    },
  },
  {
    id: 'arms-changed-and-swung', proves: ['fight-mix-weapon-change'], from: { bag: { "Mason's Maul": 1 } },
    does: 'a hammer put on in the bag strikes at the first press after it, and its great blow gathers and lands',
    async play(player, _s, t) {
      const e = post(t, {});
      t.lookAt(t.chest(e)); await t.strike(); await t.seconds(0.4);
      t.ok(lost(e) > 0, 'the sword hit nobody');
      await t.page('bag'); await wear(t, "Mason's Maul"); await player.close();
      t.is(S().equipment.weapon, "Mason's Maul", 'worn');
      e.health = e.maxHealth;
      t.lookAt(t.chest(e)); await t.strike();
      t.ok(await t.soon(() => lost(e) > 0, 1.2), `the first press with it hit nobody: the hero was at ${t.hero().move || 'nothing'}`);
      const light = lost(e);
      await t.seconds(1.5);
      e.health = e.maxHealth; t.lookAt(t.chest(e));
      t.hands.primary(true); await t.seconds(1.3);
      const stage = t.hero().stage;
      t.hands.primary(false); await t.seconds(1);
      t.ok(stage >= 1, 'a press held 1.3 s gathered nothing');
      t.ok(lost(e) > light, `the great blow took ${lost(e).toFixed(0)}, a light one ${light.toFixed(0)}`);
      return { light, great: lost(e) };
    },
  },
];
