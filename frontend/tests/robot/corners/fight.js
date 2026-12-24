// fight.js: blows, guards, rolls and jumps where two of them meet, and the bodies that are not the hero's own.
import { S, body, far } from '../page/see.js';

const post = (t, more = {}) => t.foe('zombie', { still: true, hp: 9000, d: 2.2, ...more });
const lost = (e) => e.maxHealth - e.health;
/** Wait for `e` to draw back, and until `before` seconds are left of it; false when it never does. */
async function drawn(t, e, before, limit = 14) {
  const w = await t.soon(() => (e.windupUntil ?? 0) > t.now() && e.windupUntil, limit);
  if (!w) return false;
  await t.soon(() => t.now() >= w - before * 1000, 4);
  return true;
}
/** The clips the hero goes through in `s` seconds, each once and in order. */
const clips = async (t, s) => (await t.watch(() => t.hero().move, s)).filter((c, i, l) => c && c !== l[i - 1]);
/** Into the beast of an element, by R. */
async function beast(t, el) {
  await t.cast(el); await t.seconds(0.4);
  await t.wake();
  return t.ok(await t.soon(() => S().beastFormActive, 4), 'no beast came of a full fire');
}
const BEAST = { fire: 'the comet', frost: 'the bull', storm: 'the hawk', void: 'the golem' };

export const fight = [
  {
    id: 'fight-body-blocks', proves: ['fight-walk-into-monster'], from: {}, known: 'fight-walk-through-monsters',
    does: 'the hero who walks at a standing monster stops at its body',
    async play(_p, _s, t) {
      const e = post(t, { d: 3 });
      t.lookAt(t.chest(e)); await t.step(2);
      t.hands.move({ f: 1 });
      const least = Math.min(...await t.watch(() => far(body(), e.position), 2.5));
      t.hands.move();
      t.ok(least > 0.55, `their middles came ${least.toFixed(2)} m near`);
      return { least };
    },
  },
  {
    id: 'fight-ledge-sideways', proves: ['fight-ledge-not-sideways'], known: 'fight-ledge-only-forward',
    from: { at: 'floor', half: 14, build: (put) => { for (let z = -8; z <= 8; z++) for (let x = 5; x <= 9; x++) for (const y of [1, 2]) put(x, y, z); } },
    does: 'running sideways at a wall two blocks high and jumping climbs it, as running ahead does',
    async play(_p, _s, t) {
      const y0 = body().feet;
      t.look(0, 0);
      t.hands.move({ s: 1 });
      await t.soon(() => body().x > t.spot.x + 3.2, 4);
      await t.jump();
      const up = await t.soon(() => t.hero().grounded && body().feet > y0 + 1.7, 3);
      t.hands.move();
      t.ok(up, `with D the hero stands ${(body().feet - y0).toFixed(1)} m up`);
    },
  },
  {
    id: 'fight-ledge-ahead', proves: ['fight-ledge-not-sideways'],
    from: { at: 'floor', half: 14, build: (put) => { for (let x = -8; x <= 8; x++) for (let z = -9; z <= -5; z++) for (const y of [1, 2]) put(x, y, z); } },
    does: 'running ahead at a wall two blocks high and jumping climbs it',
    async play(_p, _s, t) {
      const y0 = body().feet;
      t.look(0, 0);
      t.hands.move({ f: 1 });
      await t.soon(() => body().z < t.spot.z - 3.2, 4);
      await t.jump();
      const up = await t.soon(() => t.hero().grounded && body().feet > y0 + 1.7, 3);
      t.hands.move();
      t.ok(up, `the hero stands ${(body().feet - y0).toFixed(1)} m up`);
    },
  },
  {
    id: 'fight-dash-side', proves: ['fight-dash-cut-sideways'], from: {}, known: 'fight-dash-cut-only-ahead',
    does: 'a press while running at one to the side is the same leap cut as ahead',
    async play(_p, _s, t) {
      const e = post(t, { d: 0, side: 7 });
      t.look(0, 0);
      t.hands.move({ s: 1 }); await t.seconds(0.55);
      t.hands.primary(true); await t.step(2); t.hands.primary(false);
      const did = await clips(t, 0.6);
      t.hands.move();
      t.ok(did.includes('dash'), `the press was ${did.join(', ') || 'nothing'}`);
      await t.seconds(0.5);
      t.ok(lost(e) > 0, 'and did not reach the one run at');
    },
  },
  {
    id: 'fight-dash-ahead', proves: ['fight-dash-cut-sideways'], from: {},
    does: 'a press while running at one ahead is the leap cut',
    async play(_p, _s, t) {
      const e = post(t, { d: 6 });
      t.lookAt(t.chest(e)); await t.step(2);
      t.hands.move({ f: 1 }); await t.seconds(0.5);
      t.hands.primary(true); await t.step(2); t.hands.primary(false);
      const did = await clips(t, 0.6);
      t.hands.move();
      t.ok(did.includes('dash'), `the press was ${did.join(', ') || 'nothing'}`);
      await t.seconds(0.5);
      t.ok(lost(e) > 0, 'and did not reach the one run at');
    },
  },
  {
    id: 'fight-guard-not-build', proves: ['fight-guard-rmb-ground', 'fight-guard-rmb'], hands: ['keys'], from: { block: 'dirt', bag: { dirt: 30 } }, known: 'fight-rmb-builds-in-fight',
    does: 'with a foe near but not under the sight the right button guards and lays no block',
    async play(_p, _s, t) {
      const e = post(t, { d: 2 }), blocks = S().worldBlocks.size;
      t.lookAt(t.chest(e)); t.look(t.yaw() + 0.35, -0.4); await t.seconds(0.4);
      t.hands.second(true); await t.seconds(0.4);
      t.is(t.hero().guard, true, 'the guard up');
      t.hands.second(false); await t.seconds(0.2);
      t.is(S().worldBlocks.size, blocks, 'blocks in the world');
    },
  },
  {
    id: 'fight-guard-archer', proves: ['fight-guard-archers'], from: {}, known: { touch: 'fight-no-guard-against-archers', pad: 'fight-no-guard-against-archers' },
    does: 'a guard can be raised against an archer ten metres off',
    async play(_p, _s, t) {
      const e = t.foe('skeleton', { d: 10, hp: 9000 });
      t.lookAt(t.chest(e));
      await t.soon(() => (e.windupUntil ?? 0) > t.now(), 6);
      if (t.hands.kind === 'touch' && !t.ok(t.byId('touch-guard'), 'no shield button shows while an archer shoots')) return;
      t.hands.guard(true); await t.seconds(0.3);
      t.is(t.hero().guard, true, 'the guard up');
      t.hands.guard(false);
    },
  },
  {
    id: 'fight-guard-blow', proves: ['fight-guard-touch-real'], from: { level: 6 }, limit: 90,
    does: 'a real blow of a Husk taken on the guard costs a small part of what it does without',
    async play(_p, _s, t) {
      const e = t.foe('zombie', { d: 1.7, hp: 9000 });
      const falls = async (guard) => {
        for (let i = 0; i < 4; i++) {
          t.lookAt(t.chest(e));
          if (guard) { t.hands.guard(true); await t.seconds(0.5); }
          const had = S().playerHealth, hit = await t.soon(() => { t.lookAt(t.chest(e)); return S().playerHealth < had - 0.2 || /guard/i.test(t.hero().move); }, 12);
          const took = had - S().playerHealth;
          t.hands.guard(false);
          if (hit) return took;
        }
        return null;
      };
      const bare = await falls(false);
      if (bare === null) { t.ok(false, 'the Husk never struck a hero who stood before it'); return; }
      t.set({ playerHealth: S().maxHealth }); await t.seconds(1.2);
      const held = await falls(true);
      t.ok(held !== null && held < bare * 0.5, `on the guard it cost ${held?.toFixed(1)}, without ${bare.toFixed(1)}`);
      return { bare, held };
    },
  },
  {
    id: 'fight-parry', proves: ['fight-parry-mash'], from: {}, limit: 90,
    does: 'a guard raised at the last moment turns the blow, and the next press is the answer to it',
    async play(_p, _s, t) {
      const e = t.foe('zombie', { d: 1.7, hp: 9000 });
      for (let i = 0; i < 4; i++) {
        t.lookAt(t.chest(e));
        if (!await drawn(t, e, 0.1)) { t.ok(false, 'the Husk never drew back'); return; }
        t.lookAt(t.chest(e));
        const had = S().playerHealth;
        t.hands.guard(true);
        const turned = await t.soon(() => t.hero().move === 'parry', 0.5);
        t.hands.guard(false);
        if (!turned) { await t.seconds(1); continue; }
        t.ok(S().playerHealth >= had - 0.5, `a parried blow cost ${(had - S().playerHealth).toFixed(1)}`);
        const hp = e.health;
        t.hands.primary(true); await t.step(2); t.hands.primary(false);
        const did = await clips(t, 0.9);
        t.ok(did.includes('riposte') || did.includes('finish'), `the answer was ${did.join(', ') || 'nothing'}`);
        t.ok(e.health < hp, 'and took nothing');
        return { tries: i + 1 };
      }
      t.ok(false, 'four guards raised a tenth of a second before the blow parried none');
    },
  },
  {
    id: 'fight-perfect-counter', proves: ['fight-perfect-counter', 'fight-perfect-refund'], from: {}, limit: 90,
    does: 'a roll at the last moment slips the blow, the next press is the counter, and the roll can be had again at once',
    async play(_p, _s, t) {
      const e = t.foe('zombie', { d: 1.7, hp: 9000 });
      for (let i = 0; i < 4; i++) {
        t.lookAt(t.chest(e));
        if (!await drawn(t, e, 0.14)) { t.ok(false, 'the Husk never drew back'); return; }
        const had = S().playerHealth, hp = e.health;
        t.hands.move({ s: 1 }); await t.step(1); t.hands.dodge(true); await t.step(2); t.hands.dodge(false); t.hands.move();
        if (!await t.soon(() => t.holds(e, 'stagger'), 0.6)) { await t.seconds(1.4); continue; }
        t.ok(S().playerHealth >= had - 0.5, 'a slipped blow hurt');
        await t.seconds(0.25);
        t.hands.primary(true); await t.step(2); t.hands.primary(false);
        const did = await clips(t, 0.9);
        t.ok(did.includes('counter') || did.includes('finish'), `the answer was ${did.join(', ') || 'nothing'}`);
        t.ok(e.health < hp, 'and took nothing');
        return { tries: i + 1 };
      }
      t.ok(false, 'four rolls at the last moment were none of them perfect');
    },
  },
  {
    id: 'fight-dead-fall', proves: ['fight-death-in-air'], from: {}, known: 'fight-dead-hang-in-air',
    does: 'a hero killed in the air falls to the ground and lies there',
    async play(player, _s, t) {
      const y0 = body().feet;
      await t.lift(7);
      S().damagePlayer(99999, 'corner');
      if (!t.ok(await t.soon(() => !S().isAlive, 1), 'the blow did not kill')) return;
      await t.seconds(2.5);
      t.ok(body().feet < y0 + 1.2, `they lie ${(body().feet - y0).toFixed(1)} m over the ground`);
      await player.rise();
    },
  },
  ...Object.keys(BEAST).map((el) => ({
    id: `fight-beast-${el}`, proves: ['fight-beast-strike'], from: { ember: 100, heart: 'beast', at: 'floor', half: 16 },
    does: `${BEAST[el]} strikes whom it faces and breaks no ground`,
    async play(_p, _s, t) {
      if (!await beast(t, el)) return;
      const e = post(t, { d: 2.6 }), blocks = S().worldBlocks.size;
      t.lookAt(t.chest(e)); await t.seconds(0.5);
      for (let i = 0; i < 3; i++) { await t.strike(); await t.seconds(0.6); }
      t.ok(lost(e) > 5, `three blows took ${lost(e).toFixed(0)}`);
      t.look(0, -1); await t.strike(); await t.seconds(0.5);
      t.is(S().worldBlocks.size, blocks, 'blocks after a blow at the ground');
      return { took: Math.round(lost(e)) };
    },
  })),
  {
    id: 'fight-beast-builds', proves: ['fight-beast-rmb', 'fight-big-rmb'], from: { ember: 100, heart: 'beast', block: 'dirt', bag: { dirt: 30 } }, known: 'fight-forms-still-build',
    does: 'a beast lays no blocks',
    async play(_p, _s, t) {
      if (!await beast(t, 'frost')) return;
      const blocks = S().worldBlocks.size;
      t.look(0, -0.8); await t.seconds(0.4);
      if (t.hands.kind === 'touch' && !t.byId('touch-use')) return;
      t.hands.use(); await t.seconds(0.4);
      t.is(S().worldBlocks.size, blocks, 'blocks in the world');
    },
  },
  {
    id: 'fight-view-in-form', proves: ['fight-view-in-form'], from: { ember: 100, heart: 'beast' }, known: 'fight-view-key-in-form',
    does: 'V as a beast does not change the view that waits after',
    async play(_p, _s, t) {
      if (!await beast(t, 'fire')) return;
      await t.seconds(1);
      if (t.hands.kind === 'touch' && !t.byId('touch-view')) return;
      t.hands.view(); await t.seconds(0.8);
      await t.wake();
      if (!t.ok(await t.soon(() => !S().beastFormActive, 30), 'the beast never ended')) return;
      await t.seconds(1.2);
      t.is(t.hero().behind, true, 'seen from behind, as before the form');
    },
  },
  {
    id: 'fight-great-in-air', proves: ['fight-great-air'], from: {}, known: 'fight-great-blow-lost-in-air',
    does: 'a great blow held full and let go in a jump comes with all it held',
    async play(_p, _s, t) {
      const e = post(t, { d: 2.2 });
      t.lookAt(t.chest(e)); await t.step(2);
      t.hands.primary(true); await t.seconds(2.4); t.hands.primary(false); await t.seconds(1.4);
      const ground = lost(e);
      e.health = e.maxHealth; await t.seconds(0.6);
      t.lookAt(t.chest(e));
      t.hands.primary(true); await t.seconds(2.4);
      await t.jump(); await t.seconds(0.15);
      t.hands.primary(false); await t.seconds(1.5);
      t.ok(lost(e) > ground * 0.6, `in the air it took ${lost(e).toFixed(0)}, on the ground ${ground.toFixed(0)}`);
    },
  },
  {
    id: 'fight-plunge', proves: ['fight-plunge-quake'], from: {},
    does: 'a press in the fall is the plunge, and staggers those round where it lands',
    async play(_p, _s, t) {
      const es = [post(t, { d: 1.6 }), post(t, { d: 1.2, side: 1.4 }), post(t, { d: 1.2, side: -1.4 })];
      t.lookAt(t.chest(es[0])); await t.step(2);
      await t.lift(6);
      await t.seconds(0.25);
      t.hands.primary(true); await t.step(2); t.hands.primary(false);
      const did = await clips(t, 0.5);
      t.ok(did.includes('fall'), `the press in the air was ${did.join(', ') || 'nothing'}`);
      const reel = await t.soon(() => es.filter((e) => t.holds(e, 'stagger')).length >= 2, 2);
      t.ok(reel, `it staggered ${es.filter((e) => t.holds(e, 'stagger')).length} of three`);
      t.ok(es.some((e) => lost(e) > 5), 'and hurt nobody');
      t.is(S().playerHealth, t.was.health, 'health after the fall');
    },
  },
  {
    id: 'fight-jump-early', proves: ['fight-jump-buffer'], from: { at: 'floor', half: 10 },
    does: 'a jump pressed just before the feet touch leaps on landing',
    async play(_p, _s, t) {
      const y0 = body().feet;
      await t.jump();
      await t.soon(() => body().feet > y0 + 0.6, 1);
      let was = body().feet;
      await t.soon(() => { const y = body().feet, down = y < was; was = y; return down && y < y0 + 0.45; }, 2);
      await t.jump();
      const top = Math.max(...await t.watch(() => body().feet - y0, 0.8));
      t.ok(top > 0.8, `after an early press the hero rose ${top.toFixed(2)} m`);
    },
  },
  {
    id: 'fight-jump-late', proves: ['fight-jump-coyote', 'fight-fall-no-damage'], from: { at: 'floor', half: 5 },
    does: 'a jump pressed just after running off an edge still leaps, and the fall of fifty metres after it hurts nobody',
    async play(_p, _s, t) {
      t.look(0, 0);
      const y0 = body().feet, edge = Math.floor(t.spot.z) - 5;
      t.hands.move({ f: 1 });
      await t.soon(() => body().z < edge - 0.35, 4);
      await t.jump();
      const top = Math.max(...await t.watch(() => body().feet - y0, 0.5));
      t.hands.move();
      t.ok(top > 0.4, `pressed late the hero rose ${top.toFixed(2)} m over the edge`);
      t.ok(await t.soon(() => t.hero().grounded || t.hero().doing === 'swim', 14), 'the hero never landed');
      await t.seconds(0.3);
      t.is(S().playerHealth, t.was.health, 'health after the fall');
    },
  },
  {
    id: 'fight-roll-in-water', proves: ['fight-dodge-water', 'fight-swim-attack'], from: { at: 'shore' },
    does: 'a roll in deep water darts the swimmer on, and a blow there strikes who is beside them',
    async play(_p, _s, t) {
      t.hands.move({ f: 1 });
      const swims = await t.soon(() => t.hero().doing === 'swim', 14);
      await t.seconds(1.5);
      if (!t.ok(swims, 'the hero never got to swim')) return;
      const a = body();
      t.hands.dodge(true); await t.step(2); t.hands.dodge(false); await t.seconds(0.5);
      t.hands.move();
      t.ok(far(a, body()) > 2.6, `the roll went ${far(a, body()).toFixed(1)} m`);
      const p = t.ahead(1.6), e = t.foe('zombie', { still: true, hp: 9000, at: { x: p.x, z: p.z, y: body().y - 0.5 } });
      e.position.y = body().y;
      t.lookAt(t.chest(e, 0.2)); await t.step(1);
      await t.strike(); await t.seconds(0.6);
      if (Math.abs(e.position.y - body().y) < 1.6) t.ok(lost(e) > 0, 'a blow in the water did not strike the one beside the swimmer');
      else t.say(`the one put beside the swimmer sank ${(body().y - e.position.y).toFixed(1)} m`);
    },
  },
  {
    id: 'fight-in-saddle', proves: ['fight-ride-attack', 'fight-ride-dodge', 'fight-hit-off-feet'], from: { pup: { stage: 3 } },
    does: 'in the saddle a press strikes who is beside the mount, a spell flies, and a dodge keeps the rider up',
    async play(_p, _s, t) {
      if (!t.ok(await t.mountUp(), 'nobody got into the saddle of the grown pup')) return;
      const e = post(t, { d: 2.6 });
      t.lookAt(t.chest(e)); await t.seconds(0.3);
      for (let i = 0; i < 2; i++) { await t.strike(); await t.seconds(0.7); }
      t.ok(lost(e) > 0, 'two blows from the saddle touched nobody');
      const had = e.health;
      t.lookAt(t.chest(e)); await t.cast('fire'); await t.seconds(0.6);
      t.ok(e.health < had, 'no spell from the saddle');
      await t.dodge({ f: 1 });
      t.is(t.hero().doing, 'ride', 'after a dodge the hero is');
    },
  },
  {
    id: 'fight-charge-put-away', proves: ['fight-guard-breaks-charge'], from: {},
    does: 'the guard raised while a great blow is held puts the blow away, and no blow comes when the button is let go',
    async play(_p, _s, t) {
      const e = post(t, { d: 2 });
      t.lookAt(t.chest(e)); await t.step(2);
      t.hands.primary(true); await t.seconds(1.2);
      t.ok(t.hero().stage >= 1 || t.hero().move === 'charge', `holding the button did ${t.hero().move || 'nothing'}`);
      if (t.hands.kind === 'touch' && !t.byId('touch-guard')) { t.hands.primary(false); return; }
      const had = e.health;
      t.hands.guard(true); await t.seconds(0.4);
      t.is(t.hero().guard, true, 'the guard up');
      t.hands.primary(false); await t.seconds(0.5);
      t.hands.guard(false);
      t.ok(e.health >= had - 1, 'letting go of the button under the guard struck all the same');
    },
  },
  {
    id: 'fight-view-mid-charge', proves: ['fight-view-mid-blow', 'fight-view-switch-touch'], from: {},
    does: 'changing the view while a great blow is held loses nothing of it',
    async play(_p, _s, t) {
      const e = post(t, { d: 2 });
      t.lookAt(t.chest(e)); await t.step(2);
      t.hands.primary(true); await t.seconds(1.4);
      t.hands.view(); await t.seconds(1);
      t.is(t.hero().behind, false, 'seen from behind after the change');
      t.ok(t.hero().stage >= 1, `the blow is at stage ${t.hero().stage} after the change`);
      t.hands.primary(false); await t.seconds(1.3);
      t.ok(lost(e) > 20, `it took ${lost(e).toFixed(0)}`);
    },
  },
  {
    id: 'fight-in-the-eyes', proves: ['fight-view-eyes-hands', 'fight-guard-eyes-turn'], from: { view: 'eyes' },
    does: 'through the hero\'s own eyes a string lands three times, a great blow once, and the guard goes up',
    async play(_p, _s, t) {
      t.is(t.hero().behind, false, 'seen from behind');
      const e = post(t, { d: 2 });
      t.lookAt(t.chest(e)); await t.step(2);
      const each = [];
      for (let i = 0; i < 3; i++) { const had = e.health; await t.strike(); await t.seconds(0.5); each.push(Math.round(had - e.health)); }
      t.ok(each.every((n) => n > 0), `the string took ${each.join(', ')}`);
      const had = e.health;
      await t.strike(1.2); await t.seconds(1.2);
      t.ok(had - e.health > each[0] * 1.5, `the great blow took ${(had - e.health).toFixed(0)}`);
      if (t.hands.kind === 'touch' && !t.byId('touch-guard')) { t.ok(false, 'no shield button by a foe'); return; }
      t.hands.guard(true); await t.seconds(0.3);
      t.is(t.hero().guard, true, 'the guard up');
    },
  },
  {
    id: 'fight-aim-while-holding', proves: ['fight-touch-look-from-button'], hands: ['touch'], from: {}, known: 'fight-touch-no-aim-while-holding',
    does: 'the thumb that holds a great blow turns the view as it slides',
    async play(_p, _s, t) {
      post(t, { d: 3 });
      const r = t.byId('touch-action').getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      t.hands.primary(true); await t.seconds(0.8);
      const was = t.yaw();
      for (let i = 1; i <= 10; i++) { t.hands.slide(x - i * 12, y, 3); await t.step(1); }
      t.ok(Math.abs(t.yaw() - was) > 0.1, `the view turned ${Math.abs(t.yaw() - was).toFixed(3)} radians for 120 px`);
      t.hands.primary(false);
    },
  },
  {
    id: 'fight-pad-great', proves: ['fight-great-r2', 'fight-pad-connect'], hands: ['pad'], from: {},
    does: 'R2 by itself is a great blow: a tap swings a heavy, held it goes through its stages',
    async play(_p, _s, t) {
      const e = post(t, { d: 2 });
      t.lookAt(t.chest(e)); await t.step(2);
      t.hands.great(true); await t.step(3); t.hands.great(false);
      const tap = await clips(t, 1);
      t.ok(tap.includes('heavy') && !tap.some((c) => c.startsWith('light')), `a tap of R2 was ${tap.join(', ') || 'nothing'}`);
      await t.seconds(0.6);
      const had = e.health;
      t.hands.great(true); await t.seconds(1.6);
      const stage = t.hero().stage;
      t.hands.great(false); await t.seconds(1.2);
      t.ok(stage >= 1, `held 1.6 s it is at stage ${stage}`);
      t.ok(had - e.health > 20, `and took ${(had - e.health).toFixed(0)}`);
    },
  },
  {
    id: 'fight-pillar', proves: ['fight-mix-block-under-self', 'world-build-pillar'], from: { block: 'dirt', bag: { dirt: 30 }, at: 'floor', half: 8 },
    does: 'jumping and laying a block under the own feet goes up a pillar, block by block',
    async play(_p, _s, t) {
      const y0 = body().feet;
      t.look(0, -1.5); await t.seconds(0.5);
      let laid = 0;
      for (let i = 0; i < 6 && laid < 3; i++) {
        const blocks = S().worldBlocks.size, y = body().feet;
        await t.jump();
        await t.soon(() => body().feet > y + 1.05, 0.6);
        if (t.hands.kind === 'touch' && !t.byId('touch-use')) { t.ok(false, 'no hand on the screen to lay it with'); return; }
        t.hands.use(); await t.seconds(0.9);
        if (S().worldBlocks.size > blocks) laid += 1;
      }
      t.ok(laid >= 3, `six jumps laid ${laid} blocks`);
      t.between(body().feet - y0, laid - 0.3, laid + 0.3, 'metres up');
    },
  },
];
