// powers.js: spells, runes, Hearts and forms, each once, in the ways a story never brings together.
import { S, body, eyes, far, mobs } from '../page/see.js';
import { HUB_BUILDINGS, standsAt } from '../../../src/world/hubLayout.ts';
import { fair } from './tools.js';

/** Somebody who stands there and takes it, for whatever is counted. */
const post = (t, more = {}) => t.foe('zombie', { still: true, hp: 9000, d: 4, ...more });
const lost = (e) => e.maxHealth - e.health;
/** What one of them is awake with, a fire full. */
const heart = (h, more = {}) => ({ ember: 100, heart: h, ...(h === 'dragon' || h === 'giant' ? { won: [h] } : { runes: { ...Object.fromEntries({ blade: ['steel-guard', 'steel-kill', 'steel-dodge'], prism: ['weave-guard', 'weave-kill', 'weave-dodge'], void: ['pull-guard', 'pull-kill', 'pull-dodge'], pack: ['many-guard', 'many-kill', 'many-dodge'], beast: [] }[h].map((r) => [r, 1])) } }), ...more });
/** The most `look()` gains from one frame to the next. */
const leap = (all) => Math.max(0, ...all.slice(1).map((v, i) => v - all[i]));
/** The mana that `act` and the `s` seconds after it took, whatever came back meanwhile: ten a second do by themselves, all at once, and that is a fireball. */
async function paid(t, act, s = 0.5) {
  let n = 0;
  const off = window.useGameStore.subscribe((now, was) => { n += Math.max(0, was.mana - now.mana); });
  try { await act(); await t.seconds(s); } finally { off(); }
  return n;
}
/** The mana a blow gives within `s` seconds of `act`. It begins just after the ten that come by themselves once a second, and leaves out the next ones. */
async function fed(t, act, s) {
  t.set({ mana: 10 });
  await t.soon(() => S().mana > 12, 1.5);
  const had = S().mana, since = performance.now();
  await act();
  await t.seconds(s - (performance.now() - since) / 1000);
  return S().mana - had - 10 * Math.floor(s);
}
/** A floor with a wall four high all along it, a step to the hero's right. */
const WALLED = { at: 'floor', half: 20, build: (put) => { for (let z = -20; z <= 20; z++) for (let y = 1; y <= 4; y++) put(1, y, z); } };
/** The same, higher than a dragon hangs. */
const HIGH_WALLED = { ...WALLED, build: (put) => { for (let z = -20; z <= 20; z++) for (let y = 1; y <= 24; y++) put(1, y, z); } };
/** From the middle of a hero who keeps to that wall to a body close behind it. */
const BEHIND_M = 2.05;
/** The hero beside the wall as the beast of `spell`, looking along it. */
async function beastByWall(t, spell) {
  await t.put({ ...t.spot, x: t.spot.x - 0.25 });
  t.look(0); t.set({ activeSpell: spell });
  await t.wake(); await t.seconds(1.6);
  t.look(0);
  return t.ok(S().beastFormActive, 'no beast came of a full fire');
}
/** What a power made of whoever stood in the open, and of whoever the wall hid: `took` what each lost and how far it was moved. */
function hidden(t, open, behind, was, more = () => false) {
  const took = (all) => all.map((e) => ({ lost: Math.round(lost(e)), moved: Math.round(far(e.position, was.get(e)) * 10) / 10, held: more(e) }));
  const out = { open: took(open), behind: took(behind) };
  t.ok(out.open.every((o) => o.lost > 0), `SETUP: it did not hurt all in the open: ${JSON.stringify(out)}`);
  t.ok(out.behind.every((o) => !o.lost && o.moved < 0.2 && !o.held), `it went through the wall: ${JSON.stringify(out)}`);
  return out;
}
const places = (...all) => new Map(all.flat().map((e) => [e, { x: e.position.x, z: e.position.z }]));
/** A place by the smith's forge, `x` to its left and `z` before its middle: its back wall, half a metre thick, stands at -2.3. */
const byForge = (x, z) => { const b = HUB_BUILDINGS.find((o) => o.kind === 'forge'), c = standsAt(b), si = Math.sin(b.rot), co = Math.cos(b.rot); return { x: c.x + x * co + z * si, z: c.z - x * si + z * co }; };
/** The ground `d` metres ahead as it lies there, for a spell that is to end on it: the meadow goes up and down by a metre. */
const ground = (t, d) => { const p = t.ahead(d); return { ...p, y: S().getMobFloor?.(p.x, p.z, p.y + 1.5) ?? p.y }; };

/** On a page that has just opened the title's camera may still turn the view after it was set, and everybody would be stood on the hero's side of the wall. */
const straight = (scene) => (!scene.id.startsWith('powers-wall-') ? scene : { ...scene, async play(p, s, t) {
  for (let i = 0; i < 5; i++) { t.look(0, 0); await t.step(4); if (Math.abs(t.yaw()) < 0.01) break; }
  return scene.play(p, s, t);
} });

export const powers = [
  // ---- the four
  {
    id: 'powers-step-level', proves: ['powers-storm-held-free'], from: { at: 'floor', half: 24 },
    does: 'held Storm with nobody in view throws the hero 17 m the way they look',
    async play(_p, _s, t) {
      const a = body();
      await t.cast('storm', 0.6); await t.seconds(0.6);
      const m = far(a, body());
      t.between(m, 15, 18.5, 'metres thrown, looking level');
      t.ok(body().feet > a.feet - 0.4 && body().feet < a.feet + 0.6, `set down ${(body().feet - a.feet).toFixed(2)} m off the floor`);
      return { m };
    },
  },
  {
    id: 'powers-step-down', proves: ['powers-storm-held-free', 'powers-storm-held-mark'], from: { at: 'floor', half: 24 },
    does: 'the storm step goes as far when the eye is on the ground ahead, as a player looks who runs',
    async play(_p, _s, t) {
      const out = {};
      for (const deg of [3, 6, 12]) {
        await t.put(t.spot);
        t.look(0, -deg * Math.PI / 180);
        const a = body();
        await t.cast('storm', 0.6); await t.seconds(0.6);
        out[deg] = Math.round(far(a, body()) * 10) / 10;
        t.ok(out[deg] >= Math.min(12, 1.6 / Math.tan(deg * Math.PI / 180) - 1.5), `looking ${deg} degrees down it goes ${out[deg]} m`);
      }
      return out;
    },
  },
  {
    id: 'powers-step-onto', proves: ['powers-storm-held-free'], from: { at: 'floor', half: 20 },
    does: 'the storm step at a monster ends an arm before it and hurts it',
    async play(_p, _s, t) {
      const e = post(t, { d: 13 });
      t.lookAt(t.chest(e)); await t.step(2);
      await t.cast('storm', 0.6); await t.seconds(0.6);
      t.between(far(body(), e.position), 0.8, 4, 'metres from it when the step is over');
      t.ok(lost(e) > 5, 'whoever is stepped at takes nothing');
    },
  },
  {
    id: 'powers-step-air', proves: ['powers-storm-held-air'], from: { at: 'floor', half: 24 },
    does: 'a storm step straight on from a jump stays up there, and the hero falls and lands from it',
    async play(_p, _s, t) {
      const a = body();
      t.look(0, 0.7);
      await t.jump(); await t.cast('storm', 0.4);
      const ys = await t.watch(() => body().y - a.y, 0.6);
      t.ok(Math.max(...ys) > 5, `looking 40 degrees up it rose only ${Math.max(...ys).toFixed(1)} m`);
      t.ok(await t.soon(() => t.hero().grounded, 8), 'the hero never came down again');
      t.is(S().isAlive, true, 'alive after the fall');
      return { up: Math.max(...ys), hurt: t.was.health - S().playerHealth };
    },
  },
  {
    id: 'powers-fire-patch', proves: ['powers-fire-quick-patch'], from: {},
    does: 'the ground burns where a fireball burst, and lights who comes to stand in it',
    async play(_p, _s, t) {
      const p = ground(t, 4.5);
      t.lookAt(p); await t.step(2);
      await t.cast('fire'); await t.seconds(1);
      const e = post(t, { at: p });
      t.ok(await t.soon(() => t.holds(e, 'burn'), 2.5), 'whoever stands in the burning patch does not catch fire');
      await t.seconds(4);
      t.alone(); // who burns lights whoever is beside them
      const late = post(t, { at: p });
      t.ok(!await t.soon(() => t.holds(late, 'burn'), 1.5), 'the patch burns on after its five seconds');
    },
  },
  {
    id: 'powers-frost-patch', proves: ['powers-frost-quick-patch'], from: {},
    does: 'the ground is frozen where the spear ends, and chills who stands on it',
    async play(_p, _s, t) {
      const p = ground(t, 4.5);
      t.lookAt(p); await t.step(2);
      await t.cast('frost'); await t.seconds(0.4);
      const e = post(t, { at: p });
      t.ok(await t.soon(() => (e.chill ?? 0) > 0.3 || t.holds(e, 'frozen'), 4), `chill ${e.chill ?? 0} after four seconds on the ice`);
      t.ok((e.spellSlowMult ?? 1) < 1, 'the cold does not slow it');
    },
  },
  {
    id: 'powers-bridge', proves: ['powers-frost-held-bridge'], from: { at: 'shore' },
    does: 'held Frost at the shore freezes a lane of sea to run along',
    async play(_p, _s, t) {
      await t.cast('frost', 0.7); await t.seconds(0.8);
      const a = body();
      t.hands.move({ f: 1 });
      const way = await t.watch(() => ({ m: far(a, body()), swims: t.hero().doing === 'swim' }), 1.6), fell = way.find((w) => w.swims)?.m ?? null, { m } = way.at(-1);
      t.hands.move();
      t.ok(m > 10, `ran only ${m.toFixed(1)} m out`);
      t.ok(fell === null || fell > 10, `the hero fell in ${fell?.toFixed(1)} m out, and the ice goes on for 12`);
      return { m, fell };
    },
  },
  {
    id: 'powers-storm-leap', proves: ['powers-storm-quick-leap'], from: {},
    does: 'lightning leaps on to one more monster near for half as much',
    async play(_p, _s, t) {
      const a = post(t, { d: 6 }), b = post(t, { d: 6, side: 4.5 });
      t.lookAt(t.chest(a)); await t.step(2);
      await t.cast('storm'); await t.seconds(0.5);
      t.ok(lost(a) > 3, 'the bolt did not hurt whom it was thrown at');
      t.between(lost(b) / lost(a), 0.3, 0.75, 'share of it the second one takes');
    },
  },
  {
    id: 'powers-hand-carry', proves: ['powers-void-held-carry'], from: {},
    does: 'who is held in the void hand hangs before the hero while they turn, and is thrown when let go',
    async play(_p, _s, t) {
      const e = post(t, { d: 5 });
      t.lookAt(t.chest(e)); await t.step(2);
      await t.hands.spell(3, true, t.step); await t.seconds(0.7);
      const ds = [];
      for (let i = 0; i < 40; i++) { t.look(t.yaw() + 0.08, 0); await t.step(); ds.push(far(e.position, body())); }
      await t.seconds(0.4);
      const f = t.ahead(3.4);
      t.between(far(e.position, body()), 2, 5.5, 'metres off the held one is');
      t.ok(far(e.position, f) < 2, `after half a turn it hangs ${far(e.position, f).toFixed(1)} m from where the hero looks`);
      const a = { ...body() };
      await t.hands.spell(3, false, t.step); await t.seconds(0.6);
      t.ok(far(e.position, a) > 6, `thrown only ${far(e.position, a).toFixed(1)} m`);
    },
  },
  {
    id: 'powers-hand-slam', proves: ['powers-void-held-slam'], from: {},
    does: 'let go while looking down, the held one is slammed into the ground at the feet',
    async play(_p, _s, t) {
      const e = post(t, { d: 5 });
      t.lookAt(t.chest(e)); await t.step(2);
      await t.hands.spell(3, true, t.step); await t.seconds(0.7);
      t.look(t.yaw(), -1); await t.seconds(0.3);
      const had = e.health;
      await t.hands.spell(3, false, t.step); await t.seconds(0.8);
      t.ok(had - e.health > 10, `the slam took only ${(had - e.health).toFixed(0)}`);
      t.ok(far(e.position, body()) < 7, `it lies ${far(e.position, body()).toFixed(1)} m off`);
    },
  },
  {
    id: 'powers-hand-dies', proves: ['powers-void-held-dies'], from: {},
    does: 'when the held one dies in the hand, the hand is empty and takes no more mana for itself',
    async play(_p, _s, t) {
      const e = post(t, { d: 5 });
      t.lookAt(t.chest(e)); await t.step(2);
      await t.hands.spell(3, true, t.step); await t.seconds(2); // until the star that went before has closed: it lifts whoever is there
      t.ok(t.holds(e, 'lifted') && far(e.position, body()) < 5.5, 'the hand took nobody');
      const other = post(t, { d: 6, side: 0.5 }), mana = S().mana;
      e.health = 1; e.burnUntil = t.now() + 3000; e.burnBy = 'player'; // it burns to its end
      t.ok(await t.soon(() => !t.up(e), 4), 'it does not burn in the hand');
      const all = await t.watch(() => ({ mana: S().mana, up: t.holds(other, 'lifted') }), 1), least = Math.min(...all.map((a) => a.mana));
      t.ok(least > mana - 3, `mana went from ${mana.toFixed(0)} to ${least.toFixed(0)} by itself`);
      t.ok(!all.some((a) => a.up), 'the hand took the next one by itself');
      await t.hands.spell(3, false, t.step);
    },
  },
  {
    id: 'powers-mana-back', proves: ['powers-mana-back'], from: {},
    does: 'a blow that lands gives mana back at once, and one that bursts what a monster holds gives more',
    async play(_p, _s, t) {
      const e = post(t, { d: 2.2 });
      t.lookAt(t.chest(e)); await t.step(2);
      await t.cast('fire'); await t.seconds(0.6);
      t.between(await fed(t, () => t.strike(), 0.8), 3, 6.5, 'mana from a light blow');
      if (!t.holds(e, 'burn')) { await t.cast('fire'); await t.seconds(0.6); }
      t.hands.primary(true); await t.seconds(1.3);
      t.between(await fed(t, async () => { t.hands.primary(false); }, 1.6), 8, 14, 'mana from a heavy that bursts the fire');
      t.ok(t.met('burst:fire') > 0, 'the heavy did not burst the fire');
    },
  },
  {
    id: 'powers-gather-hurt', proves: ['powers-gather-hurt'], from: {},
    does: 'a blow taken while a great spell gathers does not break it',
    async play(_p, _s, t) {
      const e = t.foe('zombie', { d: 1.6, hp: 9000 });
      t.lookAt(t.chest(e)); await t.step(2);
      await t.hands.spell(1, true, t.step); await t.seconds(0.4); // till it gathers: a press let go sooner is the spear alone
      const had = S().playerHealth, hurt = await t.soon(() => S().playerHealth < had - 1, 9);
      const took = await paid(t, () => t.hands.spell(1, false, t.step), 0.6);
      if (!t.ok(hurt, 'nobody struck the hero in nine seconds')) return;
      t.ok(took > 12, `after a blow the held ice never came: it took ${took} mana`);
    },
  },
  {
    id: 'powers-second-button', proves: ['powers-mouse-right', 'powers-mix-guard-cast'], hands: ['keys'], from: {},
    does: 'the right button throws the spell in hand at one far off, and is the guard against one at arm\'s length',
    async play(_p, _s, t) {
      const e = post(t, { d: 8 });
      t.lookAt(t.chest(e)); await t.seconds(0.2);
      const took = await paid(t, async () => { t.hands.second(true); await t.step(2); t.hands.second(false); }, 0.8);
      t.ok(took > 5 && lost(e) > 0, `the right button threw nothing at a monster 8 m off: it took ${took} mana, and ${lost(e).toFixed(0)} of its health`);
      const near = post(t, { d: 2.2 });
      t.lookAt(t.chest(near)); await t.seconds(0.3);
      const cost = await paid(t, async () => {
        t.hands.second(true); await t.seconds(0.4);
        t.is(t.hero().guard, true, 'the guard up against one near');
        t.hands.second(false);
      }, 0.3);
      t.is(cost, 0, 'mana it cost to raise the guard');
    },
  },
  {
    id: 'powers-in-the-sea', proves: ['powers-spell-swimming'], from: { at: 'shore' },
    does: 'a swimmer can cast',
    async play(_p, _s, t) {
      t.hands.move({ f: 1 });
      const swims = await t.soon(() => t.hero().doing === 'swim', 14);
      t.hands.move();
      if (!t.ok(swims, 'the hero never got to swim')) return;
      t.ok(await paid(t, () => t.cast('fire'), 0.3) > 5, 'no spell comes of the press in the water, and nothing says why');
    },
  },
  // ---- how they meet
  {
    id: 'powers-thaw', proves: ['powers-meet-thaw'], from: {},
    does: 'fire on a frozen one melts its ice and leaves it wet for the lightning',
    async play(_p, _s, t) {
      const e = post(t, { d: 6 }), other = post(t, { d: 6, side: 5 });
      t.lookAt(t.chest(e)); await t.step(2);
      for (let i = 0; i < 4 && !t.holds(e, 'frozen'); i++) { await t.cast('frost'); await t.seconds(0.6); }
      if (!t.ok(t.holds(e, 'frozen'), 'four spears did not freeze it')) return;
      await t.cast('fire'); await t.seconds(0.5);
      t.ok(t.met('thaw') > 0, 'no thaw came of it');
      t.ok(t.holds(e, 'wet'), `it is not wet after (${t.holds(e, 'burn') ? 'it burns' : 'it is dry'})`);
      other.wetUntil = t.now() + 9000;
      await t.cast('storm'); await t.seconds(0.6);
      t.ok(t.met('run') > 0, 'lightning does not run through the wet');
    },
  },
  {
    id: 'powers-ice-breaks', proves: ['powers-burst-frost-light', 'powers-burst-pieces'], from: {},
    does: 'one light blow shatters a frozen one, and one that dies of it falls in pieces and still leaves its due',
    async play(_p, _s, t) {
      const e = post(t, { d: 2.3, hp: 3000 });
      t.lookAt(t.chest(e)); await t.step(2);
      for (let i = 0; i < 4 && !t.holds(e, 'frozen'); i++) { await t.cast('frost'); await t.seconds(0.6); }
      if (!t.ok(t.holds(e, 'frozen'), 'four spears did not freeze it')) return;
      e.health = 30;
      const xp = S().totalXP;
      await t.strike(); await t.seconds(0.8);
      t.ok(!t.up(e), 'it stands');
      t.ok(e.inPieces, 'its body is not in pieces');
      t.ok(await t.soon(() => S().totalXP > xp, 4), 'a kill by shattering pays nothing');
    },
  },
  {
    id: 'powers-hang-light', proves: ['powers-light-on-hanging'], from: {},
    does: 'a light blow sends a hanging one flying',
    async play(_p, _s, t) {
      const e = post(t, { d: 2.4 });
      t.lookAt(t.chest(e)); await t.step(2);
      await t.cast('void');
      if (!t.ok(await t.soon(() => t.holds(e, 'lifted'), 3), 'the star did not lift it')) return;
      t.hands.move({ f: 1 }); // the star took it along, eight metres off
      const near = await t.soon(() => { t.lookAt(e.position); return far(e.position, body()) < 1.9; }, 2);
      t.hands.move();
      if (!t.ok(near && t.holds(e, 'lifted'), `it came down before the hero was there, ${far(e.position, body()).toFixed(1)} m off`)) return;
      const a = { x: e.position.x, z: e.position.z };
      await t.strike(); await t.seconds(0.7);
      t.ok(far(a, e.position) > 3, `it went only ${far(a, e.position).toFixed(1)} m`);
    },
  },
  {
    id: 'powers-unleashed', proves: ['powers-unleashed-fire', 'powers-unleashed-frost'], from: { at: 'floor', half: 18 },
    does: 'a great blow held to its last light sends what the blade holds along the ground',
    async play(_p, _s, t) {
      for (const [el, holds, words] of [['fire', (e) => t.holds(e, 'burn'), 'fire'], ['frost', (e) => (e.chill ?? 0) > 0 || t.holds(e, 'frozen'), 'ice']]) {
        t.alone();
        t.look(Math.PI, -0.9); await t.step(2); await t.cast(el); await t.seconds(0.5); // into the ground behind: what it leaves there is far from whom the blow goes for
        t.look(0, 0);
        const e = post(t, { d: 5.8 });
        await t.strike(2.3);
        t.ok(await t.soon(() => holds(e), 1.8), `the ${words} along the ground does not reach 6 m`);
      }
    },
  },
  {
    id: 'powers-ember-meetings', proves: ['powers-ember-meetings'], from: {},
    does: 'a meeting fills the fire, another kind of one fills it more, and the same again less',
    async play(_p, _s, t) {
      const e = post(t, { d: 6 }), gains = [];
      t.lookAt(t.chest(e)); await t.step(2);
      const gain = async (act) => { const had = S().ember; await act(); await t.seconds(0.6); gains.push(S().ember - had); };
      e.wetUntil = t.now() + 9000;
      await gain(() => t.cast('fire')); // steam
      for (let i = 0; i < 3; i++) { Object.assign(e, { burnUntil: 0, chill: 0, wetUntil: t.now() + 9000, frozenUntil: 0, steadyUntil: 0 }); await gain(() => t.cast('frost')); }
      t.ok(gains[0] > 0, `steam gave ${gains[0]}`);
      t.ok(gains[1] >= gains[2] && gains[2] >= gains[3], `ice, ice, ice gave ${gains.slice(1).join(', ')}`);
      t.ok(gains[1] > 0, 'a second kind of meeting gave nothing');
      return { gains };
    },
  },
  // ---- the runes
  {
    id: 'powers-rune-crescent', proves: ['powers-steel-blow'], from: { runes: { 'steel-blow': 1 } },
    does: 'Crescent: the last blow of a string flies on and cuts one far off',
    async play(_p, _s, t) {
      const e = post(t, { d: 9 });
      t.lookAt(t.chest(e)); await t.step(2);
      for (let i = 0; i < 8 && !lost(e); i++) { await t.strike(); await t.seconds(0.33); }
      t.ok(await t.soon(() => lost(e) > 0, 1), 'eight swings on end sent nothing to one 9 m off');
    },
  },
  {
    id: 'powers-rune-sheathe', proves: ['powers-steel-spell'], from: { runes: { 'steel-spell': 1 } },
    does: 'Sheathe: a spell goes into the blade, and the next swings throw it',
    async play(_p, _s, t) {
      const e = post(t, { d: 8 });
      t.lookAt(t.chest(e)); await t.step(2);
      const least = Math.min(...await t.during(() => S().mana, () => t.cast('fire'), 1)); // ten a second come back by themselves
      t.is(lost(e), 0, 'lost to the cast itself');
      t.ok(least < t.was.mana - 5, 'the spell cost nothing');
      const each = [];
      for (let i = 0; i < 4; i++) { const had = e.health; e.burnUntil = 0; await t.strike(); await t.seconds(0.7); each.push(Math.round(had - e.health)); }
      t.ok(each.slice(0, 3).every((n) => n > 5), `the three swings threw ${each.slice(0, 3).join(', ')}`);
      t.ok(each[3] < each[0] / 2, `the fourth threw ${each[3]} as well`);
    },
  },
  {
    id: 'powers-rune-great-blade', proves: ['powers-steel-great'], from: { runes: { 'steel-great': 1 } },
    does: 'Great Blade: the held spell is swung right across all before the hero',
    async play(_p, _s, t) {
      const es = [post(t, { d: 5 }), post(t, { d: 5, side: 3 }), post(t, { d: 5, side: -3 })];
      t.lookAt(t.chest(es[0])); await t.step(2);
      await t.cast('fire', 0.6); await t.seconds(1);
      for (const [i, e] of es.entries()) t.ok(lost(e) > 10, `number ${i + 1} of three took ${lost(e).toFixed(0)}`);
    },
  },
  {
    id: 'powers-rune-through', proves: ['powers-steel-dodge'], from: { runes: { 'steel-dodge': 1 } },
    does: 'Through: a roll goes through a monster and cuts it',
    async play(_p, _s, t) {
      const e = post(t, { d: 2 });
      t.lookAt({ ...t.chest(e) }); await t.step(2);
      const a = body();
      await t.dodge({ f: 1 }); await t.seconds(0.4);
      t.ok(lost(e) > 3, 'the roll through it cut nothing');
      t.ok(far(a, body()) > 2.4, `the hero came only ${far(a, body()).toFixed(1)} m: it stood in the way`);
    },
  },
  {
    id: 'powers-rune-undertow', proves: ['powers-pull-blow'], from: { runes: { 'pull-blow': 1 } },
    does: 'Undertow: each blow that lands draws the others near in',
    async play(_p, _s, t) {
      const e = post(t, { d: 2.2 }), b = post(t, { d: 4.5, side: 3 });
      t.lookAt(t.chest(e)); await t.step(2);
      const had = far(b.position, body());
      for (let i = 0; i < 4; i++) { await t.strike(); await t.seconds(0.35); }
      t.ok(far(b.position, body()) < had - 1, `the other one went from ${had.toFixed(1)} to ${far(b.position, body()).toFixed(1)} m`);
    },
  },
  {
    id: 'powers-rune-orbit', proves: ['powers-pull-spell', 'powers-pull-spell-stays'], from: { runes: { 'pull-spell': 1 } },
    does: 'Orbit: a spell circles the hero and lights whom it meets, and is still there half a minute later',
    async play(_p, _s, t) {
      await t.cast('fire'); await t.seconds(0.6); await t.cast('fire');
      await t.seconds(25);
      const e = post(t, { d: 1.9 });
      t.ok(await t.soon(() => t.holds(e, 'burn'), 4), 'after half a minute the fire that circled lights nobody');
    },
  },
  {
    id: 'powers-rune-bite', proves: ['powers-wild-blow'], from: { runes: { 'wild-blow': 1 }, health: 60 },
    does: 'Bite: the fourth blow in a row bites hard and heals',
    async play(_p, _s, t) {
      const e = post(t, { d: 2.2 });
      t.lookAt(t.chest(e)); await t.step(2);
      const blows = [], hp = [];
      for (let i = 0; i < 5; i++) { const had = e.health, me = S().playerHealth; t.lookAt(t.chest(e)); await t.strike(); await t.seconds(0.6); blows.push(Math.round(had - e.health)); hp.push(Math.round(S().playerHealth - me)); }
      t.ok(Math.max(...hp) >= Math.round(S().maxHealth * 0.05), `healed ${hp.join(', ')} of ${S().maxHealth}`);
      t.ok(Math.max(...blows.slice(3)) > 1.5 * blows[0], `the blows took ${blows.join(', ')}`);
    },
  },
  {
    id: 'powers-rune-pounce', proves: ['powers-wild-heavy'], from: { runes: { 'wild-heavy': 1 } },
    does: 'Pounce: a heavy at one 8 m off leaps onto them',
    async play(_p, _s, t) {
      const e = post(t, { d: 8 }), stood = { ...t.chest(e) }; // the leap throws it on
      t.lookAt(t.chest(e)); await t.step(2);
      await t.strike(1.1); await t.seconds(1);
      t.ok(far(body(), stood) < 3, `the hero is still ${far(body(), stood).toFixed(1)} m from where it stood`);
      t.ok(lost(e) > 10, `it took ${lost(e).toFixed(0)}`);
    },
  },
  {
    id: 'powers-rune-stampede', proves: ['powers-wild-great'], from: { runes: { 'wild-great': 1 } },
    does: 'Stampede: four beasts run on through all before the hero',
    async play(_p, _s, t) {
      const es = [post(t, { d: 5 }), post(t, { d: 7.5, side: 1.5 }), post(t, { d: 7.5, side: -1.5 })];
      t.lookAt(t.chest(es[0])); await t.step(2);
      await t.cast('fire', 0.6); await t.seconds(1.4);
      t.ok(es.filter((e) => lost(e) > 10).length >= 2, `the three took ${es.map((e) => lost(e).toFixed(0)).join(', ')}`);
    },
  },
  {
    id: 'powers-rune-blood-rush', proves: ['powers-wild-kill'], from: { runes: { 'wild-kill': 1 } },
    does: 'Blood Rush: after a kill a dodge toward the next monster flies to it, and one away from it gets the hero away',
    async play(_p, _s, t) {
      const e = post(t, { d: 2.2, hp: 5 }), b = post(t, { d: 8 });
      t.lookAt(t.chest(e)); await t.step(2);
      await t.strike(); t.ok(await t.soon(() => !t.up(e), 1), 'the first one did not fall');
      await t.seconds(0.5);
      await t.dodge({ f: 1 }); await t.seconds(0.4);
      t.ok(far(body(), b.position) < 4, `the rush ended ${far(body(), b.position).toFixed(1)} m from the next one`);
      t.ok(lost(b) > 5, 'and did not claw it');
    },
  },
  {
    id: 'powers-rune-rush-away', proves: ['powers-wild-kill'], from: { runes: { 'wild-kill': 1 } },
    does: 'Blood Rush leaves a player who dodges away from the next monster alone',
    async play(_p, _s, t) {
      const e = post(t, { d: 2.2, hp: 5 }), b = post(t, { d: 8 });
      t.lookAt(t.chest(e)); await t.step(2);
      await t.strike(); await t.soon(() => !t.up(e), 1); await t.seconds(0.5);
      const had = far(body(), b.position);
      await t.dodge({ f: -1 }); await t.seconds(0.4);
      t.ok(far(body(), b.position) >= had, `a dodge back went from ${had.toFixed(1)} to ${far(body(), b.position).toFixed(1)} m of it`);
    },
  },
  {
    id: 'powers-rune-rise', proves: ['powers-many-kill'], from: { runes: { 'many-kill': 1 } },
    does: 'Rise: who falls to the hero gets up and stands on their side a while',
    async play(_p, _s, t) {
      const e = post(t, { d: 2.2, hp: 5 }), all = () => mobs().filter((m) => m.isAlly && m.health > 0).length;
      const had = all();
      t.lookAt(t.chest(e)); await t.step(2);
      await t.strike();
      t.ok(await t.soon(() => all() > had, 3), 'nobody got up');
      t.ok(await t.soon(() => all() === had, 16), 'whoever got up stays for ever');
    },
  },
  {
    id: 'powers-relic-echo-bell', proves: ['powers-relic-echo'], from: { relic: 'Echo Bell' },
    does: 'Echo Bell: a heavy that lands strikes once more by itself',
    async play(_p, _s, t) {
      const e = post(t, { d: 2.2 });
      t.lookAt(t.chest(e)); await t.step(2);
      const hp = await t.during(() => e.health, () => t.strike(1), 2.4);
      const falls = hp.slice(1).map((v, i) => hp[i] - v).filter((v) => v > 2);
      t.ok(falls.length >= 2, `its health fell ${falls.length} times: ${falls.map((v) => v.toFixed(0)).join(', ')}`);
    },
  },
  {
    id: 'powers-relic-runes', proves: ['powers-relic-lodestone', 'powers-relic-prism'], from: { relic: 'Prism Shard' },
    does: 'Prism Shard: what a fallen monster held passes to those near it',
    async play(_p, _s, t) {
      const e = post(t, { d: 4 }), near = [2, -2, 3.5].map((side) => post(t, { d: 5, side }));
      e.burnUntil = t.now() + 6000; e.burnBy = 'player'; e.health = 5;
      t.lookAt(t.chest(e)); await t.step(2);
      await t.cast('storm'); await t.seconds(1);
      t.ok(!t.up(e), 'it did not fall');
      t.ok(near.some((n) => t.holds(n, 'burn') || t.holds(n, 'charged')), 'nobody near it caught anything');
      return { caught: near.filter((n) => t.holds(n, 'burn') || t.holds(n, 'charged')).length };
    },
  },
  // ---- the Hearts
  {
    id: 'powers-heart-blade', proves: ['powers-heart-blade', 'powers-heart-free-spells'], from: heart('blade'),
    does: 'the Blade awake: every swing cuts one far off, and spells are free',
    async play(_p, _s, t) {
      await t.wake();
      t.ok(S().ember < 5, `the fire is still at ${S().ember}`);
      const e = post(t, { d: 8 });
      t.lookAt(t.chest(e)); await t.step(2);
      for (let i = 0; i < 2; i++) { const had = e.health; await t.strike(); await t.seconds(0.6); t.ok(e.health < had, `swing ${i + 1} sent no crescent`); }
      t.set({ mana: 5 });
      const had = e.health;
      await t.cast('fire'); await t.seconds(0.5);
      t.ok(S().mana >= 5, `a spell took mana to ${S().mana.toFixed(0)}`);
      t.ok(e.health < had, 'no spell came with 5 mana left');
    },
  },
  {
    id: 'powers-heart-prism', proves: ['powers-heart-prism-spell', 'powers-heart-prism-ring'], from: heart('prism'),
    does: 'the Prism awake: rings touch who is near, and one spell brings two more',
    async play(_p, _s, t) {
      await t.wake();
      const e = post(t, { d: 3 }); // after the wave of the waking, which strikes all near by itself
      await t.seconds(1.5);
      t.ok(lost(e) > 0, 'the rings touch nobody 3 m off');
      t.alone();
      const f = post(t, { d: 8 }); // out of the rings, with nobody in the way
      t.lookAt(t.chest(f)); await t.step(2);
      const blasts = t.met('blast');
      await t.cast('fire');
      t.ok(await t.soon(() => t.met('blast') > blasts, 1.2), 'no lightning came with the fire to go up in it');
      t.ok(await t.soon(() => t.holds(f, 'lifted'), 2.5), 'no star came after them to lift it');
    },
  },
  {
    id: 'powers-heart-void', proves: ['powers-heart-void-circle', 'powers-heart-void-throw'], from: heart('void', { at: 'floor', half: 24 }), // up the meadow's slope who is thrown comes down sooner
    does: 'the Void awake: who is near is taken up and circles the hero, and a swing throws one',
    async play(_p, _s, t) {
      const e = post(t, { d: 5 }), f = post(t, { d: 5, side: 4 });
      await t.wake(); await t.seconds(1);
      t.ok([e, f].some((m) => m.position.y > t.spot.y + 1.1), 'nobody was taken up');
      t.look(0, 0);
      await t.strike(); await t.seconds(0.7);
      t.ok([e, f].some((m) => far(m.position, body()) > 7), 'the swing threw nobody');
    },
  },
  {
    id: 'powers-heart-time', proves: ['powers-heart-time', 'powers-heart-again'], from: heart('giant'), limit: 90,
    does: 'a giant stays one for 20 s of the world\'s time: a page that is open does not eat it, and R does not end it',
    async play(_p, _s, t) {
      await t.wake();
      const was = () => t.hero().body;
      t.is(was(), 'giant', 'the body');
      await t.wake();
      t.is(was(), 'giant', 'the body after a second R');
      t.set({ showPowers: true }); await t.seconds(12); await t.player.close();
      t.is(was(), 'giant', 'the body after 12 s of an open page');
      await t.seconds(10);
      t.is(was(), 'giant', 'the body 14 s in');
      t.ok(await t.soon(() => !t.hero().body, 12), 'the giant never ended');
    },
  },
  {
    id: 'powers-giant-blows', proves: ['powers-giant-heavy', 'powers-giant-no-dig'], from: heart('giant', { block: 'dirt', bag: { dirt: 20 } }),
    does: 'a giant\'s great blow opens the ground a long way ahead, and he digs and builds nothing',
    async play(_p, _s, t) {
      const e = post(t, { d: 11 });
      await t.wake(); await t.seconds(1.2);
      e.health = e.maxHealth;
      t.look(0, -0.1);
      await t.strike(1.4); await t.seconds(1.4);
      t.ok(lost(e) > 20, `one 11 m off took ${lost(e).toFixed(0)}`);
      const blocks = S().worldBlocks.size;
      t.look(0, -1.2); await t.strike(); await t.seconds(0.6);
      t.is(S().worldBlocks.size, blocks, 'blocks changed by a giant\'s blow at the ground');
    },
  },
  {
    id: 'powers-dragon-flies', proves: ['powers-dragon-wake', 'powers-dragon-breath', 'powers-dragon-gust'], from: heart('dragon'),
    does: 'as a dragon the hero is in the air, breathes fire on who is below, and beats them away with the wings',
    async play(_p, _s, t) {
      const e = post(t, { d: 10 });
      await t.wake(); await t.seconds(1.4);
      t.is(t.hero().body, 'dragon', 'the body');
      t.ok(body().feet > t.spot.y + 2, `only ${(body().feet - t.spot.y).toFixed(1)} m off the ground`);
      e.health = e.maxHealth; t.lookAt(t.chest(e)); await t.step(2);
      await t.strike(1.2); await t.seconds(0.4);
      t.ok(lost(e) > 10, `the breath took ${lost(e).toFixed(0)}`);
      t.ok(t.holds(e, 'burn'), 'and lit nobody');
      const f = post(t, { at: { x: body().x + 2, y: t.spot.y, z: body().z } });
      await t.step(3);
      const a = { x: f.position.x, z: f.position.z };
      await t.dodge({ f: 0 }); await t.seconds(0.6);
      t.ok(far(a, f.position) > 2, `the wings moved it ${far(a, f.position).toFixed(1)} m`);
    },
  },
  {
    id: 'powers-dragon-over-sea', proves: ['powers-mix-dragon-over-sea'], from: heart('dragon', { at: 'shore' }), limit: 90,
    does: 'a dragon whose time ends over deep water becomes a swimmer, unhurt',
    async play(_p, _s, t) {
      await t.wake(); t.is(t.hero().body, 'dragon', 'the body');
      t.hands.move({ f: 1 });
      await t.soon(() => !t.hero().body, 26);
      t.hands.move();
      t.ok(await t.soon(() => t.hero().doing === 'swim' || t.hero().grounded, 14), 'the hero hangs over the sea');
      t.ok(S().playerHealth > t.was.health - 5, `it cost ${(t.was.health - S().playerHealth).toFixed(0)} health`);
      t.is(S().isAlive, true, 'alive');
    },
  },
  {
    id: 'powers-heart-dies', proves: ['powers-mix-death-dragon'], from: heart('dragon'),
    does: 'one who falls as a dragon in the air wakes at the Hearth as themselves',
    async play(player, _s, t) {
      await t.wake(); await t.seconds(1);
      t.set({ playerHealth: 1 }); S().damagePlayer?.(50, 'zombie');
      if (!t.ok(await t.soon(() => !S().isAlive, 3), 'a blow of 50 did not fell one with 1 health left')) return;
      await player.rise(); await t.seconds(1);
      t.ok(!t.hero().body, `still a ${t.hero().body}`);
      t.ok(t.hero().grounded, 'and in the air');
    },
  },
  // ---- the beast
  {
    id: 'powers-beast-spells', proves: ['powers-beast-spells', 'powers-beast-saddle'], from: { ember: 100, heart: 'beast' },
    does: 'a beast\'s held flame reaches as far as the hero\'s does',
    async play(_p, _s, t) {
      const e = post(t, { d: 6 });
      await t.wake(); await t.seconds(1.6);
      if (!t.ok(S().beastFormActive, 'no beast came of a full fire')) return;
      e.health = e.maxHealth; e.burnUntil = 0; t.lookAt(t.chest(e)); await t.step(2);
      const d = far(body(), e.position);
      const paid = await t.spends(() => t.cast('fire', 1));
      t.ok(paid > 3, `the flame costs a beast ${paid.toFixed(1)} mana`);
      t.ok(lost(e) > 3, `the flame does not reach one ${d.toFixed(1)} m ahead`);
    },
  },
  {
    id: 'powers-beast-told', proves: ['powers-beast-power-told', 'powers-feat-roar'], from: { ember: 100, heart: 'beast' },
    does: 'the first turn into a beast says what it can do, in the words for these hands, and counts in the Journal',
    async play(_p, _s, t) {
      const said = await t.heard(() => t.wake(), 3);
      t.ok(S().beastFormActive, 'no beast came of a full fire');
      t.ok(said.length > 0, 'nothing tells what the form can do');
      const wrong = { pad: /mouse|click|\bE\b|LMB/i, touch: /mouse|click|\bkey\b|LMB/i, keys: /tap|thumb/i }[t.hands.kind];
      t.ok(!said.some((s) => wrong.test(s)), `words for other hands: ${said.join(' | ')}`);
      return { said };
    },
  },
  {
    id: 'powers-beast-saddle', proves: ['powers-beast-saddle'], from: { ember: 100, heart: 'beast', pup: { stage: 3 } },
    does: 'R in the saddle answers: with the beast, or with words',
    async play(_p, _s, t) {
      if (!t.ok(await t.mountUp(), 'nobody got into the pup\'s saddle')) return;
      const said = await t.heard(() => t.wake(), 2);
      t.ok(S().beastFormActive || said.length, 'R in the saddle with a full fire does nothing and says nothing');
    },
  },
  // ---- a wall between
  {
    id: 'powers-wall-comet', proves: ['powers-walls'], from: { ...WALLED, ember: 100, heart: 'beast' },
    does: 'a comet that dashes along a wall hurts and lights who is in the open, and nobody behind the wall',
    async play(_p, _s, t) {
      if (!await beastByWall(t, 'fireball')) return;
      const open = [post(t, { d: 6, side: -BEHIND_M })], behind = [post(t, { d: 6, side: BEHIND_M })], was = places(open, behind);
      await fair(() => t.strike(1)); await t.seconds(0.8);
      return hidden(t, open, behind, was, (e) => t.holds(e, 'burn'));
    },
  },
  {
    id: 'powers-wall-bull', proves: ['powers-walls'], from: { ...WALLED, ember: 100, heart: 'beast' },
    does: 'a bull that charges along a wall carries off and freezes who is in the open, and nobody behind the wall',
    async play(_p, _s, t) {
      if (!await beastByWall(t, 'iceball')) return;
      const open = [post(t, { d: 5, side: -BEHIND_M })], behind = [post(t, { d: 5, side: BEHIND_M }), post(t, { d: 9, side: BEHIND_M })], was = places(open, behind);
      await fair(() => t.strike(1)); await t.seconds(1.2);
      return hidden(t, open, behind, was, (e) => t.holds(e, 'frozen'));
    },
  },
  {
    id: 'powers-wall-hawk', proves: ['powers-walls'], from: { ...WALLED, ember: 100, heart: 'beast' },
    does: 'a hawk that comes down beside a wall strikes who is in the open, near with its landing and far with lightning, and nobody behind the wall',
    async play(_p, _s, t) {
      if (!await beastByWall(t, 'lightning')) return;
      const open = [post(t, { d: 7, side: -1 }), post(t, { d: 13, side: -5 })], behind = [post(t, { d: 7, side: BEHIND_M }), post(t, { d: 13, side: 5 })], was = places(open, behind);
      await fair(() => t.strike(1)); await t.seconds(1.4);
      return hidden(t, open, behind, was);
    },
  },
  {
    id: 'powers-wall-golem', proves: ['powers-walls'], from: { ...WALLED, ember: 100, heart: 'beast' },
    does: 'a golem beside a wall draws in and strikes who is in the open, and nobody behind the wall',
    async play(_p, _s, t) {
      if (!await beastByWall(t, 'arcane')) return;
      const open = [post(t, { d: 0, side: -5 })], behind = [post(t, { d: 0, side: BEHIND_M }), post(t, { d: 3, side: 5 })], was = places(open, behind);
      await fair(() => t.strike(1)); await t.seconds(1.2);
      return hidden(t, open, behind, was);
    },
  },
  {
    id: 'powers-wall-pillar', proves: ['powers-walls'], from: { ...WALLED, runes: { 'weave-heavy': 1 } },
    does: 'a pillar of fire beside a wall burns who is in the open, and nobody behind the wall',
    async play(_p, _s, t) {
      const lit = post(t, { d: 1.8 });
      Object.assign(lit, { burnUntil: t.now() + 9000, burnBy: 'player' });
      await t.strike(1); await t.seconds(0.6);
      if (!t.ok(t.met('burst:fire') > 0, 'SETUP: the heavy did not burst the fire')) return;
      // Out of the fire that the burst left on the ground, which is no pillar.
      const open = [post(t, { d: 1.8, side: -3 })], behind = [post(t, { d: 1.8, side: BEHIND_M + 0.25 })], was = places(open, behind);
      await t.seconds(2.5);
      return hidden(t, open, behind, was, (e) => t.holds(e, 'burn'));
    },
  },
  {
    id: 'powers-wall-whirlwind', proves: ['powers-walls'], from: { ...WALLED, runes: { 'weave-guard': 1, 'weave-dodge': 1, 'pull-kill': 1, 'pull-great': 1 } },
    does: 'a whirlwind beside a wall goes to whom it can reach, and neither waits at the wall for who is behind it nor takes them up',
    async play(_p, _s, t) {
      const lit = post(t, { d: 1.8 });
      Object.assign(lit, { burnUntil: t.now() + 9000, burnBy: 'player' });
      await t.strike(1); await t.seconds(0.3);
      if (!t.ok(t.met('burst:fire') > 0, 'SETUP: the heavy did not burst the fire')) return;
      t.alone(); // and so it looks for another
      const open = [post(t, { d: 8, side: -4 })], behind = [post(t, { d: 1.8, side: BEHIND_M + 0.25 })], was = places(open, behind);
      await t.seconds(4);
      return hidden(t, open, behind, was, (e) => t.holds(e, 'burn') || e.gripped);
    },
  },
  {
    id: 'powers-wall-hole', proves: ['powers-walls'], from: { ...WALLED, runes: { 'pull-heavy': 1 } },
    does: 'the hole a heavy leaves beside a wall draws in and hurts who is in the open, and nobody behind the wall',
    async play(_p, _s, t) {
      await t.strike(1); await t.seconds(0.4); // the blow itself meets nobody
      const open = [post(t, { d: 3.6, side: -3 })], behind = [post(t, { d: 3.6, side: BEHIND_M + 0.25 }), post(t, { d: 5, side: 4.5 })], was = places(open, behind);
      await t.seconds(3);
      return hidden(t, open, behind, was, (e) => t.holds(e, 'lifted'));
    },
  },
  {
    id: 'powers-wall-orbs', proves: ['powers-walls'], from: { ...WALLED, runes: { 'pull-spell': 1 } },
    does: 'the spells that circle a hero beside a wall burn who is in the open, and nobody behind the wall',
    async play(_p, _s, t) {
      for (let i = 0; i < 3; i++) { await t.cast('fire'); await t.seconds(0.4); }
      const open = [post(t, { d: 0, side: -BEHIND_M - 0.25 })], behind = [post(t, { d: 0, side: BEHIND_M + 0.25 })], was = places(open, behind);
      await t.seconds(3);
      return hidden(t, open, behind, was, (e) => t.holds(e, 'burn'));
    },
  },
  {
    id: 'powers-wall-mantle', proves: ['powers-walls'], from: { ...WALLED, runes: { 'pull-great': 1 } },
    does: 'the mantle of fire of a hero beside a wall burns who is in the open, and nobody behind the wall',
    async play(_p, _s, t) {
      await t.cast('fire', 0.6); await t.seconds(0.3);
      const open = [post(t, { d: 0, side: -BEHIND_M - 0.25 })], behind = [post(t, { d: 0, side: BEHIND_M + 0.25 })], was = places(open, behind);
      await t.seconds(2);
      return hidden(t, open, behind, was, (e) => t.holds(e, 'burn'));
    },
  },
  ...[['fire', 'meteor', 2.6], ['frost', 'blizzard', 2], ['storm', 'thunderstorm', 6.8], ['void', 'black hole', 4.2]].map(([el, name, s]) => ({
    id: `powers-wall-cataclysm-${el}`, proves: ['powers-walls'], from: { ...WALLED, runes: { 'weave-great': 3 } },
    does: `a ${name} called down beside a wall strikes who is in the open, and nobody behind the wall`,
    async play(_p, _s, t) {
      const open = [post(t, { d: 6, side: -1 }), post(t, { d: 5, side: -4 })], behind = [post(t, { d: 6, side: BEHIND_M + 0.25 }), post(t, { d: 4, side: 3 })], was = places(open, behind);
      t.lookAt(t.chest(open[0])); await t.step(2);
      await t.cast(el, 0.6); await t.seconds(s);
      return hidden(t, open, behind, was, (e) => ['burn', 'frozen', 'charged', 'lifted'].some((h) => t.holds(e, h)) || (e.chill ?? 0) > 0);
    },
  })),
  ...[
    ['fire', 'a break bursts the fire out of a body', 'burst:fire', (t, e) => { e.burnUntil = t.now() + 9000; e.burnBy = 'player'; }, (t) => t.strike(1)],
    ['frost', 'a blow breaks a frozen body and its shards fly', null, (t, e) => { e.frozenUntil = t.now() + 9000; }, (t) => t.strike(1)],
    ['storm', 'a break bursts the lightning out of a body', 'burst:storm', (t, e) => { e.chargedUntil = t.now() + 9000; }, (t) => t.strike(1)],
    ['blast', 'fire and lightning meet in a body', 'blast', (t, e) => { e.chargedUntil = t.now() + 9000; }, (t) => t.cast('fire')],
    ['run', 'lightning runs from one wet body to the next', 'run', (t, e, all) => { for (const o of [e, ...all]) o.wetUntil = t.now() + 9000; }, (t) => t.cast('storm')],
    ['leap', 'a charge leaps off the body that a light blow lands on', 'grow', (t, e) => { e.chargedUntil = t.now() + 9000; }, (t) => t.strike()],
  ].map(([id, what, meets, sets, act]) => ({
    id: `powers-wall-burst-${id}`, proves: ['powers-walls'], from: WALLED,
    does: `beside a wall ${what}: it reaches who is in the open, and nobody behind the wall`,
    async play(_p, _s, t) {
      const lit = post(t, { d: 2 }), open = [post(t, { d: 4.6, side: -2.4 })], behind = [post(t, { d: 2, side: BEHIND_M + 0.25 }), post(t, { d: 4.5, side: BEHIND_M + 0.25 })], was = places(open, behind);
      sets(t, lit, [...open, ...behind]);
      t.lookAt(t.chest(lit)); await t.step(2);
      await act(t); await t.seconds(1.2);
      if (!t.ok(meets ? t.met(meets) > 0 : lost(lit) > 0, `SETUP: ${meets ?? 'a broken body'} never came of it`)) return null;
      return hidden(t, open, behind, was, (e) => ['burn', 'frozen', 'charged'].some((h) => t.holds(e, h)));
    },
  })),
  {
    id: 'powers-wall-thrown', proves: ['powers-walls'], from: { ...WALLED, ...heart('void') },
    does: 'one whom the Void throws against a wall strikes those about it as it ends there, and nobody behind the wall',
    async play(_p, _s, t) {
      await t.put({ ...t.spot, x: t.spot.x - 5 });
      const stone = post(t, { d: 4 });
      await t.wake(); await t.seconds(1.2);
      if (!t.ok(stone.gripped, 'SETUP: nobody was taken up')) return null;
      t.look(-Math.PI / 2, 0); await t.step(2);
      // It is thrown from wherever it circles just then, so along the wall somebody is near where it ends.
      const row = (d) => [-6, -4.5, -3, -1.5, 0, 1.5, 3, 4.5, 6].map((side) => post(t, { d, side })), open = row(4.7), behind = row(7.3), was = places(open, behind);
      await t.strike(); await t.seconds(1.2);
      return hidden(t, open.filter((e) => lost(e) > 0).concat(open.every((e) => !lost(e)) ? open : []), behind, was);
    },
  },
  {
    id: 'powers-wall-prism', proves: ['powers-walls'], from: { ...WALLED, ...heart('prism') },
    does: 'the Prism that wakes beside a wall strikes who is in the open with its wave and its rings, and nobody behind the wall',
    async play(_p, _s, t) {
      const open = [post(t, { d: 0, side: -4 })], behind = [post(t, { d: 0, side: BEHIND_M + 0.25 }), post(t, { d: 2, side: 3 })], was = places(open, behind);
      await t.wake(); await t.seconds(0.1);
      const wave = hidden(t, open, behind, was);
      await t.seconds(2.2);
      return { wave, rings: hidden(t, open, behind, was, (e) => ['burn', 'frozen', 'charged', 'lifted'].some((h) => t.holds(e, h))) };
    },
  },
  {
    id: 'powers-wall-void', proves: ['powers-walls'], from: { ...WALLED, ...heart('void') },
    does: 'the Void that wakes beside a wall takes up who is in the open, and nobody behind the wall',
    async play(_p, _s, t) {
      const open = [post(t, { d: 0, side: -4 })], behind = [post(t, { d: 0, side: BEHIND_M + 0.25 }), post(t, { d: 5, side: 4 })], was = places(open, behind);
      await t.wake(); await t.seconds(1.5);
      t.ok(open[0].gripped, 'SETUP: it did not take up the one in the open');
      return hidden(t, open, behind, was, (e) => !!e.gripped);
    },
  },
  ...[['shades', {}], ['pack', { squad: ['zombie', 'wolf'] }]].map(([id, more]) => ({
    id: `powers-wall-${id}`, proves: ['powers-walls'], from: { ...WALLED, ...heart('pack', more) },
    does: `the ${id === 'pack' ? 'giants of the Pack come down on' : 'shades of the Pack strike'} who is in the open, and nobody behind the wall`,
    async play(_p, _s, t) {
      await t.wake(); await t.seconds(0.3);
      for (const a of mobs()) if (a.isAlly) a.position.x = Math.min(a.position.x, body().x - 1); // all on the hero's side of it
      const open = [post(t, { d: 6, side: -4 })], behind = [post(t, { d: 2, side: BEHIND_M + 0.25 }), post(t, { d: 7, side: 4 })], was = places(open, behind);
      await t.seconds(4);
      return hidden(t, open, behind, was);
    },
  })),
  {
    id: 'powers-wall-giant', proves: ['powers-walls'], from: { ...WALLED, ...heart('giant') },
    does: 'the feet and the blade of a giant beside a wall strike who is in the open, and nobody behind the wall',
    async play(_p, _s, t) {
      const fresh = () => { t.alone(); const open = [post(t, { d: 4, side: -2 })], behind = [post(t, { d: 2, side: BEHIND_M + 0.25 }), post(t, { d: 5, side: 3 })]; return [open, behind, places(open, behind)]; };
      await t.wake();
      const a = fresh(); await t.seconds(1);
      const lands = hidden(t, ...a);
      const b = fresh(); await fair(() => t.strike()); await t.seconds(1);
      return { lands, blade: hidden(t, ...b) };
    },
  },
  {
    id: 'powers-wall-giant-ground', proves: ['powers-walls'], from: { ...WALLED, ...heart('giant') },
    does: 'the ground that a giant\'s great blow opens ends at a wall, and strikes nobody behind it',
    async play(_p, _s, t) {
      await t.put({ ...t.spot, x: t.spot.x - 6 });
      await t.wake(); await t.seconds(1);
      t.look(-Math.PI / 2, 0); await t.step(2);
      const open = [post(t, { d: 4 })], behind = [post(t, { d: 8.4 }), post(t, { d: 12 })], was = places(open, behind);
      await fair(() => t.strike(1.4)); await t.seconds(1.4);
      return hidden(t, open, behind, was);
    },
  },
  {
    id: 'powers-wall-dragon', proves: ['powers-walls'], from: { ...HIGH_WALLED, ...heart('dragon') },
    does: 'a dragon beside a high wall breathes on and beats away who is on its own side, and nobody behind the wall',
    async play(_p, _s, t) {
      await t.wake(); await t.seconds(1.4);
      const open = [post(t, { at: { ...t.ahead(12, -0.6), y: t.spot.y } })], behind = [post(t, { at: { ...t.ahead(12, BEHIND_M + 0.25), y: t.spot.y } })], was = places(open, behind);
      t.lookAt(t.chest(open[0])); await t.step(2);
      await t.strike(1.2); await t.seconds(0.4);
      const breath = hidden(t, open, behind, was, (e) => t.holds(e, 'burn'));
      t.alone(); t.look(0, 0);
      const near = [post(t, { at: { ...t.ahead(1, -3), y: t.spot.y } })], beyond = [post(t, { at: { ...t.ahead(1, BEHIND_M + 0.25), y: t.spot.y } })], were = places(near, beyond);
      await t.step(2); await t.dodge({ f: 0 }); await t.seconds(0.6);
      return { breath, wings: hidden(t, near, beyond, were) };
    },
  },
  {
    id: 'powers-wall-forge', proves: ['powers-walls'], from: { at: 'home', runes: { 'weave-great': 1 } },
    does: 'behind the smith\'s forge a burst of fire and a meteor strike who is in the open, and nobody at the hearth on the other side of its thin wall',
    async play(_p, _s, t) {
      await t.put(byForge(2.2, -6.2));
      const stand = (x, z) => { const p = byForge(x, z); return post(t, { at: { ...p, y: t.landAt(p.x, p.z).y } }); };
      const round = async (act, s) => {
        t.alone();
        const lit = stand(2.2, -3.9), open = [lit, stand(0.2, -4.6)], behind = [stand(2.1, -0.9), stand(0.6, 0.7)], was = places(open, behind);
        t.lookAt(t.chest(lit)); await t.step(2);
        await act(lit); await t.seconds(s);
        return hidden(t, open, behind, was, (e) => t.holds(e, 'burn'));
      };
      const burst = await round((lit) => { Object.assign(lit, { burnUntil: t.now() + 9000, burnBy: 'player' }); return t.strike(1); }, 1.2);
      await t.put(byForge(2.2, -6.2));
      return { burst, meteor: await round(() => t.cast('fire', 0.6), 2.6) };
    },
  },
  // ---- the page
  {
    id: 'powers-page-walk', proves: ['powers-page-pad', 'powers-page-element', 'powers-heart-choose'], from: { won: ['dragon', 'giant'], runes: { 'steel-blow': 1, 'wild-heavy': 1 }, owned: { 'weave-blow': 2 } },
    does: 'on the powers page every place, element and Heart can be pressed, a rune changes places, and a Heart is put on',
    async play(player, _s, t) {
      await t.page('powers');
      for (const e of ['fire', 'frost', 'storm', 'void']) { await player.tap(`powers-element-${e}`); await t.seconds(0.2); t.ok(document.querySelectorAll('.element-look dd').length === 3, `${e} has not its three lines`); }
      for (const p of ['blow', 'heavy', 'spell', 'great', 'dodge', 'guard', 'kill']) { await player.tap(`powers-place-${p}`); await t.seconds(0.15); }
      await player.tap('powers-place-blow'); await player.tap('rune-weave-blow'); await t.seconds(0.2);
      t.is(S().runeBook.worn.blow, 'weave-blow', 'the rune in the blow\'s place');
      await player.tap('powers-heart'); await player.tap('heart-giant'); await t.seconds(0.2);
      t.is(S().runeBook.heart, 'giant', 'the Heart worn');
      await player.close();
      t.is(eyes().hero().ready, true, 'ready to fight after the page');
    },
  },
  {
    id: 'powers-heart-kept', proves: ['powers-s-heart-taken-off'], from: { won: ['dragon'], heart: 'dragon', runes: { 'steel-blow': 1, 'steel-heavy': 1 }, owned: { 'steel-guard': 1 } },
    does: 'a third rune of a family leaves a won Heart on, or says that it took it off',
    async play(player, _s, t) {
      await t.page('powers');
      await player.tap('powers-place-guard'); await player.tap('rune-steel-guard'); await t.seconds(0.7); // no double press, whose second half counts for nothing (input/ownPress.ts)
      t.is(S().runeBook.worn.guard, 'steel-guard', 'the third rune');
      await player.tap('rune-steel-guard'); await t.seconds(0.3);
      t.is(S().runeBook.heart, 'dragon', 'the Heart after the third rune was put in and taken out again');
    },
  },
  // ---- a power in the middle of something else
  {
    id: 'powers-stream-turns', proves: ['powers-fire-held-turn'], from: {}, limit: 90,
    does: 'the stream of fire goes where the hero looks while it is held, walking or turning, in both views',
    async play(_p, _s, t) {
      for (const v of ['behind', 'eyes']) {
        if (!t.ok(await t.view(v), `the view would not change to ${v}`)) return;
        t.set({ mana: S().maxMana }); t.look(0, 0);
        const a = post(t, { d: 5 }), b = post(t, { d: 0.5, side: 5 });
        t.lookAt(t.chest(a)); await t.step(3);
        await t.hands.spell(0, true, t.step); await t.seconds(1);
        const [a1, b1] = [lost(a), lost(b)];
        t.ok(a1 > 5, `${v}: held at one 5 m off it took ${a1.toFixed(0)}`);
        t.ok(b1 < 1, `${v}: one at the side was burnt for ${b1.toFixed(0)}`);
        const from = body();
        t.hands.move({ f: -1 });
        await t.watch(() => t.lookAt(t.chest(b)), 1); // and backwards at the same time
        t.hands.move();
        await t.hands.spell(0, false, t.step); await t.seconds(0.3);
        t.ok(lost(b) > 5, `${v}: turned to the other it took ${lost(b).toFixed(0)}`);
        t.ok(far(from, body()) > 0.6, `${v}: with the stream held the hero walked ${far(from, body()).toFixed(1)} m in a second`);
        t.alone(); await t.put(t.spot);
      }
    },
  },
  {
    id: 'powers-giant-and-pup', proves: ['powers-mix-giant-pup'], from: heart('giant', { pup: { stage: 3 } }), limit: 120,
    does: 'the Giant wakes out of the pup\'s saddle on their own feet, and beside the grown pup may pat it and never climbs on',
    async play(_p, _s, t) {
      if (!t.ok(await t.mountUp(), 'nobody got into the pup\'s saddle')) return;
      await t.wake();
      if (!t.ok(await t.soon(() => t.hero().body === 'giant', 2), 'no giant came of a full fire in the saddle')) return;
      t.ok(await t.soon(() => t.hero().doing !== 'ride', 1.5), 'the giant sits on the pup');
      let act = null;
      for (let i = 0; i < 24 && !act && t.hero().body === 'giant'; i++) { act = t.byId('act-prompt')?.dataset.act; if (!act) { t.look(t.yaw() + 0.6, -0.2); await t.seconds(0.3); } }
      t.ok(!/climb/.test(act ?? ''), 'the giant is offered the saddle');
      if (t.hero().body !== 'giant') return { act, over: true };
      await t.talk(); await t.seconds(0.6);
      t.ok(t.hero().doing !== 'ride', 'Talk put the giant into the saddle');
      return { act };
    },
  },
  {
    id: 'powers-three-cards', proves: ['powers-page-phone'], hands: ['touch'], from: { owed: ['any'] },
    does: 'the three runes of a gift fit the screen or scroll into it, no word of them is cut, they can wait, and a tap takes one',
    async play(player, _s, t) {
      await t.page('powers');
      if (!t.ok(await t.soon(() => document.querySelectorAll('.choice-card').length === 3, 3), 'no three cards for a gift that is owed')) return;
      await t.seconds(0.8);
      const cards = () => [...document.querySelectorAll('.choice-card')], names = () => cards().map((c) => c.dataset.testid), first = names();
      for (const c of cards()) {
        c.scrollIntoView({ block: 'center' }); await t.step(2);
        const r = c.getBoundingClientRect(), words = c.textContent.trim().slice(0, 24);
        t.ok(r.left >= -1 && r.right <= innerWidth + 1, `"${words}" is from ${r.left.toFixed(0)} to ${r.right.toFixed(0)} on a screen ${innerWidth} wide`);
        t.ok([...c.querySelectorAll('*')].every((n) => { const b = n.getBoundingClientRect(); return !b.width || (b.left >= r.left - 1 && b.right <= r.right + 1 && b.bottom <= r.bottom + 1); }), `something of "${words}" hangs out of its card`);
        t.ok(t.hands.free(c), `"${words}" cannot be pressed`);
      }
      const later = t.byId('choice-later');
      later?.scrollIntoView({ block: 'center' }); await t.step(2);
      if (!t.ok(later && t.hands.free(later), 'the button to choose later cannot be pressed')) return;
      await player.tap('choice-later'); await t.seconds(0.5);
      t.is(cards().length, 0, 'cards up after Later');
      const back = t.byId('choice-back');
      back?.scrollIntoView({ block: 'center' }); await t.step(2);
      await player.tap('choice-back'); await t.seconds(0.8);
      t.is(names(), first, 'the runes that waited');
      t.byId(first[1])?.scrollIntoView({ block: 'center' }); await t.step(2);
      await player.tap(first[1]); await t.seconds(0.5);
      t.is(S().runeBook.owned[first[1].replace('choice-', '')], 1, 'of the rune that was tapped');
      t.is(S().runeBook.owed, [], 'still owed');
      if (t.openPanel().length) await player.close();
    },
  },
  {
    id: 'powers-step-in-saddle', proves: ['powers-mix-step-mount'], from: { pup: { stage: 3 } }, limit: 90,
    does: 'a storm step in the saddle throws hero and mount together, and they ride on',
    async play(_p, _s, t) {
      if (!t.ok(await t.mountUp(), 'nobody got into the pup\'s saddle')) return;
      await t.seconds(0.5); t.look(0, 0); await t.step(3);
      const a = body();
      await t.cast('storm', 0.6); await t.seconds(1);
      const m = far(a, body());
      t.ok(m > 6, `thrown ${m.toFixed(1)} m`);
      t.is(t.hero().doing, 'ride', 'after it the hero is');
      t.ok(body().feet > t.landAt(body().x, body().z).y - 0.5, 'set down in the ground');
      const b = body();
      await t.run({ f: 1 }, 1);
      t.ok(far(b, body()) > 3 || t.hero().doing === 'ride' && far(b, body()) > 1, `a second's ride from there went ${far(b, body()).toFixed(1)} m`);
      return { m };
    },
  },
  {
    id: 'powers-bound-in-hand', proves: ['powers-mix-hand-bind'], hands: ['keys'], from: {},
    does: 'a weak monster bound while the void hand holds it leaves the hand for the hero\'s side, and letting go of the key throws nobody',
    async play(_p, _s, t) {
      const e = post(t, { d: 4 }), had = S().squad.length;
      t.lookAt(t.chest(e)); await t.step(2);
      await t.hands.spell(3, true, t.step); await t.seconds(0.8);
      if (!t.ok(e.gripped || t.holds(e, 'lifted'), 'the hand took nobody')) { await t.hands.spell(3, false, t.step); return; }
      e.health = e.maxHealth * 0.15; // now, for the star that goes before the hand would have killed it
      t.lookAt(e.position, 0.3); await t.step(2);
      t.hands.bind(true); await t.seconds(1.6); t.hands.bind(false);
      t.is(S().squad.length, had + 1, 'in the squad');
      await t.hands.spell(3, false, t.step); await t.seconds(1.2);
      const ours = mobs().filter((m) => m.isAlly && m.health > 0);
      t.is(ours.length, 1, 'beside the hero');
      if (!ours.length) return;
      t.ok(!ours[0].gripped, 'the hand still has it');
      t.ok(far(ours[0].position, body()) < 8, `it is ${far(ours[0].position, body()).toFixed(1)} m off: thrown when the key was let go`);
    },
  },
  {
    id: 'powers-r-at-dawn', proves: ['powers-mix-dawn-r'], from: { ember: 100, heart: 'beast', time: 1180, night: 2 },
    does: 'R at the last moment of the night gives the beast or says why not, and after sunrise the fire is out and R says so, or its button is gone from under the thumb',
    async play(_p, _s, t) {
      const spare = () => t.set({ playerHealth: S().maxHealth }), no = /not full yet/i;
      // The clock goes by whole seconds, two and a half units each (src/game/dayNight.ts): the night's last is 1197.5, and the next is day.
      if (!t.ok(await t.soon(() => { spare(); return S().gameTime >= 1197.5; }, 14), 'the night never came to its end')) return;
      await t.seconds(0.75);
      t.is([S().isDay, S().ember], [false, 100], 'day, and the fire, a quarter of a second before sunrise');
      const said = await t.heard(() => t.wake(), 1.6);
      t.ok(S().beastFormActive || said.some((w) => no.test(w)), `R on the edge of day gave no beast and said ${said.join(' / ') || 'nothing'}`);
      t.is(S().isDay, true, 'day after it');
      if (S().beastFormActive) { await t.wake(); await t.seconds(0.6); await t.wake(); await t.soon(() => !S().beastFormActive, 6); }
      t.is(S().ember, 0, 'fire left after sunrise');
      await t.seconds(1.2);
      const told = await t.heard(() => t.wake(), 1.2);
      t.ok(!S().beastFormActive, 'a beast came of no fire');
      // A thumb has the button while the fire is full and no other time (src/ui/touch/PowerPad.tsx).
      if (t.hands.kind === 'touch') t.ok(!t.byId('touch-awaken'), 'the fire is out, and its button stands under the thumb still');
      else t.ok(told.some((w) => no.test(w)), `R by day with no fire said ${told.join(' / ') || 'nothing'}`);
    },
  },
  {
    id: 'powers-dragon-ball', proves: ['powers-dragon-ball'], from: heart('dragon'),
    does: 'the dragon\'s attack held long and let go throws one great ball, which takes far more than any lick of the breath before it',
    async play(_p, _s, t) {
      const e = post(t, { d: 16, hp: 90000 });
      await t.wake(); await t.seconds(1.4);
      if (!t.ok(t.hero().body === 'dragon', 'no dragon came of a full fire')) return;
      const aim = () => { t.lookAt(t.chest(e)); return lost(e); };
      await t.watch(aim, 0.3);
      t.hands.primary(true);
      const lick = leap(await t.watch(aim, 2.4));
      t.hands.primary(false);
      const ball = leap(await t.watch(aim, 1.8));
      t.ok(lick > 0, 'the breath before it took nothing');
      t.ok(ball > lick * 2.5, `the most at once after letting go is ${ball.toFixed(0)}, of the breath ${lick.toFixed(0)}`);
      return { lick, ball };
    },
  },
].map(straight);
