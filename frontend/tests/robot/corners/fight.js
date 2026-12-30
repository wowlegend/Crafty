// fight.js: blows, guards, rolls and jumps where two of them meet, and the bodies that are not the hero's own.
import { SEA_LEVEL } from '../../../src/world/oceanProfile.ts';
import { BLOCK_ID } from '../../../src/world/blockIds.ts';
import { blightHeartSite } from '../../../src/world/blightHeart.ts';
import { S, body, eyes, far } from '../page/see.js';
import { landAt, onDeck } from './places.js';
import { fair } from './tools.js';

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
  const way = t.yaw();
  t.look(way + Math.PI, 0.5); await t.cast(el); await t.seconds(0.4); // behind them, or the void's star drags off whoever stands there next
  t.look(way, 0);
  await t.wake();
  return t.ok(await t.soon(() => S().beastFormActive, 4), 'no beast came of a full fire');
}
const BEAST = { fire: 'the comet', frost: 'the bull', storm: 'the hawk', void: 'the golem' };

const HOOK = { glider: true, flown: true, won: ['hook'] };
/** Out from the shore till the hero swims, and on for `s` seconds. */
async function swim(t, s = 1.5) {
  t.hands.move({ f: 1 });
  const swims = await t.soon(() => t.hero().doing === 'swim', 14);
  await t.seconds(s); t.hands.move();
  return t.ok(swims, 'the hero never got to swim');
}
/** A blow nobody lives through, `_spawnTime` or not; whether it felled the hero. */
async function falls(t) {
  t.set({ _spawnTime: 0 }); S().damagePlayer(99999, 'corner');
  return t.ok(await t.soon(() => !S().isAlive, 1), 'the blow did not kill');
}

export const fight = [
  {
    id: 'fight-body-blocks', proves: ['fight-walk-into-monster'], from: {},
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
    id: 'fight-ledge-sideways', proves: ['fight-ledge-not-sideways'],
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
    id: 'fight-dash-side', proves: ['fight-dash-cut-sideways'], from: {},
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
    id: 'fight-guard-not-build', proves: ['fight-guard-rmb-ground', 'fight-guard-rmb'], hands: ['keys'], from: { block: 'dirt', bag: { dirt: 30 } },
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
    id: 'fight-guard-archer', proves: ['fight-guard-archers'], from: {},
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
    id: 'fight-dead-fall', proves: ['fight-death-in-air'], from: {},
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
    id: 'fight-beast-builds', proves: ['fight-beast-rmb', 'fight-big-rmb'], from: { ember: 100, heart: 'beast', block: 'dirt', bag: { dirt: 30 } },
    does: 'a beast lays no blocks',
    async play(_p, _s, t) {
      if (!await beast(t, 'frost')) return;
      const blocks = S().worldBlocks.size;
      t.look(0, -0.8); await t.seconds(0.4);
      if (t.hands.kind === 'touch' && !t.byId('touch-use')) return;
      await t.lay(); await t.seconds(0.4);
      t.is(S().worldBlocks.size, blocks, 'blocks in the world');
    },
  },
  {
    id: 'fight-view-in-form', proves: ['fight-view-in-form'], from: { ember: 100, heart: 'beast' },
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
    id: 'fight-great-in-air', proves: ['fight-great-air'], from: {},
    does: 'a great blow held full and let go in a jump comes with all it held',
    play: (_p, _s, t) => fair(async () => {
      const e = post(t, { d: 2.2 });
      t.lookAt(t.chest(e)); await t.step(2);
      t.hands.primary(true); await t.seconds(2.4); t.hands.primary(false); await t.seconds(1.4);
      const ground = lost(e);
      e.health = e.maxHealth; await t.seconds(0.6);
      t.lookAt(t.chest(e));
      t.hands.primary(true); await t.seconds(2.4);
      await t.jump(); await t.seconds(0.15);
      // Two steps off, where the point of the blade comes down: nearer it is hard to miss, and the first blow threw it far away.
      const p = t.ahead(2.4); e.slide = e.toss = null; e.position.x = p.x; e.position.z = p.z; e.health = e.maxHealth;
      t.hands.primary(false); await t.seconds(1.5);
      t.ok(lost(e) > ground * 0.9, `in the air it took ${lost(e).toFixed(0)}, on the ground ${ground.toFixed(0)}`);
    }),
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
      const had = e.health, saw = [];
      let hp = had;
      // What the hero was at as the foe lost something, for whoever reads why.
      const look = () => { if (e.health < hp - 0.5) saw.push(`${(hp - e.health).toFixed(0)} in "${t.hero().move}"${t.hero().guard ? ' under the guard' : ''}`); hp = e.health; };
      await t.during(look, () => t.hands.guard(true), 0.4);
      t.is(t.hero().guard, true, 'the guard up');
      const before = e.health;
      await t.during(look, () => t.hands.primary(false), 0.5);
      t.hands.guard(false);
      t.ok(before >= had - 1, `under the raised guard, the button still down, the foe lost ${saw.join(', ')}`);
      t.ok(e.health >= before - 1, `letting go of the button under the guard struck all the same: ${saw.join(', ')}`);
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
    id: 'fight-aim-while-holding', proves: ['fight-touch-look-from-button'], hands: ['touch'], from: {},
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
        await t.lay(); await t.seconds(0.9);
        if (S().worldBlocks.size > blocks) laid += 1;
      }
      t.ok(laid >= 3, `six jumps laid ${laid} blocks`);
      t.between(body().feet - y0, laid - 0.3, laid + 0.3, 'metres up');
    },
  },
  // ---- where a blow meets another system
  {
    id: 'fight-hook-mid-blow', proves: ['fight-mix-hook-charge'],
    from: { gear: HOOK, at: 'floor', half: 18, build: (put) => { for (let x = -4; x <= 4; x++) for (let z = -15; z <= -11; z++) for (let y = 1; y <= 7; y++) put(x, y, z); } },
    does: 'the hook thrown while a great blow is held puts the blow away and hauls the hero up, and on their feet there they strike as ever',
    async play(_p, _s, t) {
      const e = post(t, { d: 2.4 }), y0 = body().feet;
      if (t.hands.kind === 'touch' && !t.ok(await t.soon(() => t.byId('touch-hook'), 2), 'no hook button on the screen')) return;
      t.lookAt({ x: t.spot.x, y: y0 + 6.5, z: Math.floor(t.spot.z) - 10 }); await t.seconds(0.4);
      t.hands.primary(true); await t.seconds(1.2);
      if (!t.ok(t.hero().stage >= 1 || t.hero().move === 'charge', `holding the button did ${t.hero().move || 'nothing'}`)) return;
      const had = e.health;
      t.hands.hook(true);
      const up = await t.soon(() => body().feet > y0 + 3.5, 5);
      t.hands.hook(false);
      t.ok(up, `the hook brought the hero ${(body().feet - y0).toFixed(1)} m up with a blow held`);
      t.hands.primary(false);
      t.is(e.health, had, 'health of the one below: the blow went all the same');
      if (!t.ok(await t.soon(() => t.hero().grounded && body().feet > y0 + 6, 5), 'they never stood on top')) return;
      await t.soon(() => t.hero().ready && !t.hero().move, 2);
      t.look(t.yaw(), 0.3);
      t.hands.primary(true); await t.step(2); t.hands.primary(false);
      const did = await clips(t, 0.6);
      t.ok(did.some((c) => /^(light|dash|heavy)/.test(c)), `up there a press was ${did.join(', ') || 'nothing'}`);
    },
  },
  {
    id: 'fight-beast-swims', proves: ['fight-mix-beast-in-water'], from: { at: 'shore', ember: 100, heart: 'beast' },
    does: 'a swimmer who becomes the beast floats, and is a swimmer again after it, unhurt',
    async play(_p, _s, t) {
      if (!await swim(t)) return;
      await t.wake();
      if (!t.ok(await t.soon(() => S().beastFormActive, 4), 'no beast came of a full fire in the water')) return;
      await t.seconds(1.5);
      const ys = await t.watch(() => body().y, 4);
      t.ok(Math.min(...ys) > SEA_LEVEL - 3 && Math.max(...ys) < SEA_LEVEL + 3.5, `the beast was from ${(Math.min(...ys) - SEA_LEVEL).toFixed(1)} to ${(Math.max(...ys) - SEA_LEVEL).toFixed(1)} m of the sea's face`);
      await t.wake(); await t.seconds(0.6);
      await t.wake();
      t.ok(await t.soon(() => !S().beastFormActive, 6), 'R, told how, and R again does not end it');
      t.ok(await t.soon(() => t.hero().doing === 'swim', 4), `after it the hero is ${t.hero().doing || 'on foot'} at ${(body().y - SEA_LEVEL).toFixed(1)} m`);
      t.is(S().playerHealth, t.was.health, 'health');
    },
  },
  {
    id: 'fight-roll-in-string', proves: ['fight-dodge-keeps-string'], from: {},
    does: 'a roll between the second and the third cut does not begin the string anew: the next cut is its last',
    async play(_p, _s, t) {
      const e = post(t, { d: 2 });
      for (let i = 0; i < 4; i++) {
        t.lookAt(t.chest(e)); await t.step(2);
        await t.strike();
        if (!await t.soon(() => t.hero().move === 'light1', 0.6)) { await t.seconds(1.2); continue; }
        await t.seconds(0.2); await t.strike();
        if (!await t.soon(() => t.hero().move === 'light2', 0.8)) { await t.seconds(1.2); continue; }
        await t.seconds(0.12);
        t.hands.move({ s: i % 2 ? -1 : 1 }); await t.step(1); t.hands.dodge(true); await t.step(2); t.hands.dodge(false); t.hands.move();
        if (!t.ok(await t.soon(() => /^dodge/.test(t.hero().move), 0.4), `the roll out of a cut was ${t.hero().move || 'nothing'}`)) return;
        await t.seconds(0.25); // the press waits for the end of the roll
        t.lookAt(t.chest(e)); await t.strike();
        const did = await clips(t, 0.6);
        t.ok(did.includes('light3'), `the cut after the roll was ${did.join(', ') || 'nothing'}`);
        return;
      }
      t.ok(false, 'four times two presses made no two cuts of a string');
    },
  },
  {
    id: 'fight-ice-at-feet', proves: ['fight-mix-frost-wall-lift'], from: {},
    does: 'a ridge of ice raised at the hero\'s own feet does not close them in',
    async play(_p, _s, t) {
      const y0 = body().feet, mana = S().mana;
      post(t, { d: 9 }); // somebody to raise it against, or it is the bridge
      t.look(0, -1.3); await t.cast('frost', 0.7); await t.seconds(0.4);
      t.ok(S().mana < mana - 10, 'no ice came of the held press');
      t.ok(body().feet < y0 + 3, `they were lifted ${(body().feet - y0).toFixed(1)} m`);
      const a = body(), went = [];
      for (const yaw of [Math.PI, Math.PI / 2, -Math.PI / 2]) { t.look(yaw, 0); const b = body(); await t.run({ f: 1 }, 0.9); went.push(far(b, body())); }
      t.ok(went.filter((m) => m > 2.5).length >= 2, `back, left and right they came ${went.map((m) => m.toFixed(1)).join(', ')} m`);
      return { went: went.map((m) => Math.round(m * 10) / 10), off: far(a, body()) };
    },
  },
  {
    id: 'fight-falls-swimming', proves: ['fight-death-in-water'], from: { at: 'shore' }, limit: 120,
    does: 'a hero killed while swimming floats at the sea\'s face, and rises on dry land',
    async play(player, _s, t) {
      if (!await swim(t, 2)) return;
      if (!await falls(t)) return;
      await t.seconds(2);
      const ys = await t.watch(() => body().y - SEA_LEVEL, 2);
      t.ok(Math.min(...ys) > -2.5 && Math.max(...ys) < 2, `they lie from ${Math.min(...ys).toFixed(1)} to ${Math.max(...ys).toFixed(1)} m of its face`);
      await player.rise();
      t.ok(await t.soon(() => t.hero().grounded && t.hero().doing === '', 14), `after the rise the hero is ${t.hero().doing || 'in the air'}`);
      t.is(landAt(body().x, body().z).wet, false, 'risen in the water');
    },
  },
  {
    id: 'fight-falls-on-deck', proves: ['fight-death-on-ship'], from: () => onDeck(42, { out: 60, wheel: true }), limit: 120,
    does: 'a hero killed on the deck of a ship under way lies on it and goes with her',
    async play(player, _s, t) {
      const ship = eyes().ship, hull = () => { const { x, y, z } = ship.hull(); return { x, y, z }; };
      if (!t.ok(await t.soon(() => ship.aboard() && S().shipState === 'near', 12), 'the hero is not by her wheel')) return;
      await t.talk(); t.hands.move({ f: 1 }); await t.seconds(5); t.hands.move();
      await t.talk(); await t.seconds(0.4);
      const a = hull();
      if (!await falls(t)) return;
      await t.seconds(2.5);
      t.ok(far(a, hull()) > 4, `she made only ${far(a, hull()).toFixed(1)} m meanwhile: this says nothing`);
      t.ok(far(body(), hull()) < 9.5 && body().feet > hull().y + 0.8, `they lie ${far(body(), hull()).toFixed(0)} m from her middle and ${(body().feet - hull().y).toFixed(1)} m over the water`);
      await player.rise();
      t.ok(await t.soon(() => t.hero().grounded && !ship.aboard(), 14), 'they do not rise at a light');
    },
  },
  {
    id: 'fight-bitten-angler', proves: ['fight-mix-fishing-foe'], from: { at: 'shore' }, limit: 120,
    does: 'who fishes and is bitten has their hands free: the line comes in by itself, and the next press strikes the foe',
    async play(_p, _s, t) {
      t.look(t.spot.yaw, -0.25); await t.seconds(0.6);
      for (let i = 0; i < 6 && !S().fishPrompt; i++) { t.hands.move({ f: 1 }); await t.seconds(0.2); t.hands.move(); await t.seconds(0.4); }
      if (!t.ok(S().fishPrompt, `no word of fishing at the water's edge: "${t.prompt()}"`)) return;
      await t.talk(); await t.seconds(0.6);
      if (!t.ok(S().fishing, 'the press cast no line')) return;
      const p = t.ahead(-1.8), e = t.foe('zombie', { at: { x: p.x, z: p.z }, hp: 9000 });
      if (!t.ok(await t.soon(() => S().playerHealth < t.was.health - 0.5, 14), 'the Husk behind never struck')) return;
      t.ok(await t.soon(() => !S().fishing, 2), 'two seconds after the bite the rod is still in the hands');
      for (let i = 0; i < 3 && !lost(e); i++) { t.lookAt(t.chest(e)); await t.strike(); await t.seconds(0.5); }
      t.ok(lost(e) > 0, 'three presses at whoever bit them struck nobody');
    },
  },
  {
    id: 'fight-beside-full-chest', proves: ['fight-mix-chest-in-fight'],
    from: { at: 'floor', half: 10, build: (put) => put(0, 1, -4, BLOCK_ID.wood), save: (d, at) => { d.chests = [[`${Math.floor(at.x)}_${Math.floor(at.y)}_${Math.floor(at.z) - 4}`, { inventory: { dirt: 5 } }]]; } },
    does: 'in a fight a press with a full chest under the sight is a blow at the foe beside it, and does not open the chest; with nobody about it opens it',
    async play(player, _s, t) {
      const box = { x: t.spot.x, y: t.spot.y + 0.5, z: Math.floor(t.spot.z) - 3.5 };
      const e = post(t, { d: 3.6, side: 2 }), panel = () => S().showChestInterface;
      t.lookAt(box); await t.seconds(0.3);
      await t.strike(); await t.seconds(0.5);
      if (!t.ok(!panel(), 'with a foe four metres off the press opened the chest')) await player.close();
      t.alone(); await t.seconds(2.5);
      t.lookAt(box); await t.seconds(0.2);
      await t.strike();
      t.ok(await t.soon(panel, 2), 'with nobody about a press does not open it');
      if (t.openPanel().length) await player.close();
      return { e: lost(e) };
    },
  },
  {
    id: 'fight-hammers-into-death', proves: ['fight-death-click-through'], from: {},
    does: 'a player who goes on hammering the attack as they fall does not press Respawn by accident',
    async play(player, _s, t) {
      const e = post(t, { d: 2 });
      t.lookAt(t.chest(e)); await t.strike();
      const r = t.hands.kind === 'touch' ? t.byId('touch-action').getBoundingClientRect() : { left: 0, top: 0, width: innerWidth, height: innerHeight }, x = r.left + r.width / 2, y = r.top + r.height / 2;
      const hit = async () => { if (t.hands.kind === 'pad') { t.hands.primary(true); await t.step(2); t.hands.primary(false); } else { t.hands.at(x, y, true); await t.step(2); t.hands.at(x, y, false); } await t.step(3); };
      if (!await falls(t)) return;
      for (let i = 0; i < 9; i++) await hit(); // a second and a half
      if (!t.ok(!S().isAlive, 'a second and a half of the same presses had them rise')) return;
      await player.rise();
      t.is(S().isAlive, true, 'alive after Respawn');
    },
  },
  {
    id: 'fight-dragon-against-dragon', proves: ['fight-mix-dragon-as-dragon'], limit: 150,
    from: () => { const l = blightHeartSite(), x = l.x - 14, z = l.z - 14; return { at: { x, z, y: landAt(x, z).y + 1, yaw: Math.PI * 1.25 }, night: 3, ember: 100, heart: 'dragon' }; },
    does: 'as the dragon the hero wounds the Shadow Dragon with their breath, and its answers do not end the form',
    async play(_p, _s, t) {
      const boss = eyes().boss, whole = () => t.set({ playerHealth: S().maxHealth });
      if (!t.ok(await t.soon(() => { whole(); return boss.active; }, 12), 'no dragon came')) return;
      await t.watch(whole, 4);
      await t.wake();
      if (!t.ok(await t.soon(() => t.hero().body === 'dragon', 2), 'no dragon came of a full fire')) return;
      const hp = S().bossHealth, bodies = new Set();
      t.hands.primary(true);
      await t.watch(() => {
        whole(); bodies.add(t.hero().body);
        t.lookAt(boss.position, 1);
        t.hands.move(far(boss.position, body()) > 14 ? { f: 1 } : {});
      }, 7);
      t.hands.primary(false); t.hands.move();
      t.ok(S().bossHealth < hp - 3, `seven seconds of fire took ${(hp - S().bossHealth).toFixed(0)}`);
      t.is([...bodies], ['dragon'], 'the hero through it');
    },
  },
  {
    id: 'fight-pad-builds-at-chest', proves: ['fight-pad-force-place'], hands: ['pad'],
    from: { at: 'floor', half: 10, block: 'dirt', bag: { dirt: 20 }, build: (put) => { put(0, 1, -4, BLOCK_ID.wood); put(0, 2, -4); }, save: (d, at) => { d.chests = [[`${Math.floor(at.x)}_${Math.floor(at.y)}_${Math.floor(at.z) - 4}`, { inventory: { stone: 5 } }]]; } },
    does: 'with a controller L2 and L1 put a block against a full chest, where L1 alone opens it',
    async play(player, _s, t) {
      const own = () => S().inventory.blocks.dirt ?? 0, had = own(), box = { x: t.spot.x, y: t.spot.y + 0.5, z: Math.floor(t.spot.z) - 3.5 };
      t.lookAt(box); await t.seconds(0.4);
      t.hands.press('l2', 'l1'); await t.seconds(0.8);
      t.ok(!S().showChestInterface, 'it opened the chest');
      t.is(own(), had - 1, 'dirt left in the bag');
      if (t.openPanel().length) await player.close();
    },
  },
];
