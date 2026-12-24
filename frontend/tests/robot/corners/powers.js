// powers.js: spells, runes, Hearts and forms, each once, in the ways a story never brings together.
import { S, body, eyes, far, mobs } from '../page/see.js';

/** Somebody who stands there and takes it, for whatever is counted. */
const post = (t, more = {}) => t.foe('zombie', { still: true, hp: 9000, d: 4, ...more });
const lost = (e) => e.maxHealth - e.health;
/** What one of them is awake with, a fire full. */
const heart = (h, more = {}) => ({ ember: 100, heart: h, ...(h === 'dragon' || h === 'giant' ? { won: [h] } : { runes: { ...Object.fromEntries({ blade: ['steel-guard', 'steel-kill', 'steel-dodge'], prism: ['weave-guard', 'weave-kill', 'weave-dodge'], void: ['pull-guard', 'pull-kill', 'pull-dodge'], pack: ['many-guard', 'many-kill', 'many-dodge'], beast: [] }[h].map((r) => [r, 1])) } }), ...more });
/** The most `look()` gains from one frame to the next. */
const leap = (all) => Math.max(0, ...all.slice(1).map((v, i) => v - all[i]));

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
    id: 'powers-step-down', proves: ['powers-storm-held-free', 'powers-storm-held-mark'], from: { at: 'floor', half: 24 }, known: 'powers-s-storm-step-short',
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
      const p = t.ahead(4.5);
      t.lookAt(p); await t.step(2);
      await t.cast('fire'); await t.seconds(1);
      const e = post(t, { at: p });
      t.ok(await t.soon(() => t.holds(e, 'burn'), 2.5), 'whoever stands in the burning patch does not catch fire');
      await t.seconds(4);
      const late = post(t, { at: { ...p, x: p.x + 0.5 } });
      t.ok(!await t.soon(() => t.holds(late, 'burn') && !t.holds(e, 'burn'), 1), 'the patch burns on after its five seconds');
    },
  },
  {
    id: 'powers-frost-patch', proves: ['powers-frost-quick-patch'], from: {},
    does: 'the ground is frozen where the spear ends, and chills who stands on it',
    async play(_p, _s, t) {
      const p = t.ahead(4.5);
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
      const wet = await t.watch(() => t.hero().doing === 'swim', 1.6);
      t.hands.move();
      const m = far(a, body());
      t.ok(m > 6, `ran only ${m.toFixed(1)} m out`);
      t.ok(wet.filter(Boolean).length < 4, 'the hero fell in within the first metres of the ice');
      return { m };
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
    id: 'powers-hand-dies', proves: ['powers-void-held-dies'], from: {}, known: 'powers-s-hand-takes-next',
    does: 'when the held one dies in the hand, the hand is empty and takes no more mana for itself',
    async play(_p, _s, t) {
      const e = post(t, { d: 5 }), other = post(t, { d: 7, side: 1 });
      t.lookAt(t.chest(e)); await t.step(2);
      await t.hands.spell(3, true, t.step); await t.seconds(0.6);
      const mana = S().mana;
      e.health = 1; e.burnUntil = t.now() + 3000; e.burnBy = 'player'; // it burns to its end
      t.ok(await t.soon(() => !t.up(e), 4), 'it does not burn in the hand');
      const least = Math.min(...await t.watch(() => S().mana, 1));
      t.ok(least > mana - 3, `mana went from ${mana.toFixed(0)} to ${least.toFixed(0)} by itself`);
      t.ok(!(other.position.y > t.spot.y + 1.4), 'the hand took the next one by itself');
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
      t.set({ mana: 10 });
      const mana = [], ride = (async () => { mana.push(...await t.watch(() => S().mana, 1)); })();
      await t.strike(); await ride;
      t.between(leap(mana), 3, 6.5, 'mana from a light blow');
      if (!t.holds(e, 'burn')) { await t.cast('fire'); await t.seconds(0.6); }
      t.set({ mana: 10 });
      const more = [], on = (async () => { more.push(...await t.watch(() => S().mana, 2.6)); })();
      await t.strike(1.3); await on;
      t.between(leap(more), 8, 14, 'mana from a heavy that bursts the fire');
      t.ok(t.met('burst:fire') > 0, 'the heavy did not burst the fire');
    },
  },
  {
    id: 'powers-gather-hurt', proves: ['powers-gather-hurt'], from: {},
    does: 'a blow taken while a great spell gathers does not break it',
    async play(_p, _s, t) {
      const e = t.foe('zombie', { d: 1.6, hp: 9000 });
      t.lookAt(t.chest(e)); await t.step(2);
      await t.hands.spell(1, true, t.step);
      const hurt = await t.soon(() => S().playerHealth < t.was.health - 1, 9);
      const mana = S().mana;
      await t.hands.spell(1, false, t.step); await t.seconds(0.6);
      if (!hurt) { t.say('nobody struck the hero in nine seconds'); return; }
      t.ok(S().mana < mana - 10, 'after a blow the held ice never came');
    },
  },
  {
    id: 'powers-second-button', proves: ['powers-mouse-right', 'powers-mix-guard-cast'], hands: ['keys'], from: {},
    does: 'the right button throws the spell in hand at one far off, and is the guard against one at arm\'s length',
    async play(_p, _s, t) {
      const e = post(t, { d: 8 });
      t.lookAt(t.chest(e)); await t.seconds(0.2);
      t.hands.second(true); await t.step(2); t.hands.second(false); await t.seconds(0.8);
      t.ok(S().mana < t.was.mana - 5, 'the right button threw nothing at a monster 8 m off');
      const near = post(t, { d: 2.2 });
      t.lookAt(t.chest(near)); await t.seconds(0.3);
      const mana = S().mana;
      t.hands.second(true); await t.seconds(0.4);
      t.is(t.hero().guard, true, 'the guard up against one near');
      t.hands.second(false); await t.seconds(0.3);
      t.ok(S().mana >= mana - 1, 'it cost mana to raise the guard');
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
      const mana = S().mana;
      await t.cast('fire'); await t.seconds(0.3);
      t.ok(S().mana < mana - 5, 'no spell comes of the press in the water, and nothing says why');
    },
  },
  // ---- how they meet
  {
    id: 'powers-thaw', proves: ['powers-meet-thaw'], from: {}, known: 'powers-s-thaw-never',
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
      t.ok(S().totalXP > xp || S().ember > t.was.ember, 'a kill by shattering pays nothing');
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
      const a = { x: e.position.x, z: e.position.z };
      t.lookAt(e.position); await t.step(1);
      await t.strike(); await t.seconds(0.7);
      t.ok(far(a, e.position) > 3, `it went only ${far(a, e.position).toFixed(1)} m`);
    },
  },
  {
    id: 'powers-unleashed', proves: ['powers-unleashed-fire', 'powers-unleashed-frost'], from: { at: 'floor', half: 18 },
    does: 'a great blow held to its last light sends what the blade holds along the ground',
    async play(_p, _s, t) {
      const far6 = post(t, { d: 5.8 }), mark = () => ({ health: far6.health });
      t.look(0, 0);
      await t.cast('fire'); await t.seconds(0.9); far6.health = far6.maxHealth; far6.burnUntil = 0;
      await t.strike(2.3); await t.seconds(1.2);
      const a = mark();
      t.ok(a.health < far6.maxHealth, 'the fire along the ground does not reach 6 m');
      far6.health = far6.maxHealth; far6.burnUntil = far6.frozenUntil = 0; far6.chill = 0;
      await t.seconds(1);
      t.look(0, -0.9); await t.cast('frost'); t.look(0, 0); await t.seconds(0.3); far6.health = far6.maxHealth; far6.frozenUntil = 0; far6.chill = 0;
      await t.strike(2.3); await t.seconds(1.2);
      t.ok(far6.health < far6.maxHealth || (far6.chill ?? 0) > 0, 'the ice along the ground does not reach 6 m');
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
      await t.cast('fire'); await t.seconds(1);
      t.is(lost(e), 0, 'lost to the cast itself');
      t.ok(S().mana < t.was.mana - 5, 'the spell cost nothing');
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
      const e = post(t, { d: 8 });
      t.lookAt(t.chest(e)); await t.step(2);
      await t.strike(1.1); await t.seconds(1);
      t.ok(far(body(), e.position) < 4, `the hero is still ${far(body(), e.position).toFixed(1)} m off`);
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
    id: 'powers-rune-rush-away', proves: ['powers-wild-kill'], from: { runes: { 'wild-kill': 1 } }, known: 'powers-wild-kill: a dodge away after a kill',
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
      const hp = [], look = (async () => { hp.push(...await t.watch(() => e.health, 3.4)); })();
      await t.strike(1); await look;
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
      const e = post(t, { d: 3 }), f = post(t, { d: 14 });
      await t.wake(); await t.seconds(1.5);
      t.ok(lost(e) > 0, 'the rings touch nobody 3 m off');
      t.lookAt(t.chest(f)); await t.step(2);
      const hp = [], look = (async () => { hp.push(...await t.watch(() => f.health, 1.6)); })();
      await t.cast('fire'); await look;
      const falls = hp.slice(1).map((v, i) => hp[i] - v).filter((v) => v > 1);
      t.ok(falls.length >= 2, `one press hurt it ${falls.length} times`);
    },
  },
  {
    id: 'powers-heart-void', proves: ['powers-heart-void-circle', 'powers-heart-void-throw'], from: heart('void'),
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
    id: 'powers-beast-spells', proves: ['powers-beast-spells', 'powers-beast-saddle'], from: { ember: 100, heart: 'beast' }, known: 'powers-s-beast-spells-from-camera',
    does: 'a beast\'s held flame reaches as far as the hero\'s does',
    async play(_p, _s, t) {
      const e = post(t, { d: 6 });
      await t.wake(); await t.seconds(1.6);
      if (!t.ok(S().beastFormActive, 'no beast came of a full fire')) return;
      e.health = e.maxHealth; e.burnUntil = 0; t.lookAt(t.chest(e)); await t.step(2);
      const mana = S().mana, d = far(body(), e.position);
      await t.cast('fire', 1);
      t.ok(S().mana < mana - 3, 'the flame costs a beast nothing');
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
    id: 'powers-beast-saddle', proves: ['powers-beast-saddle'], from: { ember: 100, heart: 'beast', pup: { stage: 3 } }, known: 'powers-s-beast-silent-saddle',
    does: 'R in the saddle answers: with the beast, or with words',
    async play(_p, _s, t) {
      if (!t.ok(await t.mountUp(), 'nobody got into the pup\'s saddle')) return;
      const said = await t.heard(() => t.wake(), 2);
      t.ok(S().beastFormActive || said.length, 'R in the saddle with a full fire does nothing and says nothing');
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
    id: 'powers-heart-kept', proves: ['powers-s-heart-taken-off'], from: { won: ['dragon'], heart: 'dragon', runes: { 'steel-blow': 1, 'steel-heavy': 1 }, owned: { 'steel-guard': 1 } }, known: 'powers-s-heart-taken-off',
    does: 'a third rune of a family leaves a won Heart on, or says that it took it off',
    async play(player, _s, t) {
      await t.page('powers');
      await player.tap('powers-place-guard'); await player.tap('rune-steel-guard'); await t.seconds(0.3);
      t.is(S().runeBook.worn.guard, 'steel-guard', 'the third rune');
      await player.tap('rune-steel-guard'); await t.seconds(0.3);
      t.is(S().runeBook.heart, 'dragon', 'the Heart after the third rune was put in and taken out again');
    },
  },
];
