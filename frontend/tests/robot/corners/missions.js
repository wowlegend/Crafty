// missions.js: the old places, the Rift, the statues and the stones that lead between them, met another way than the journey goes: in a borrowed body, from
// a saddle or a kite, fallen in the middle, and after the page was closed. Each begins inside the place, by the place's own plan.
import { missionPlan, missionSites, toLocal, toWorld } from '../../../src/missions/sites.ts';
import { climateNoise, seedClimate } from '../../../src/world/climate.ts';
import { landBeforeMissions } from '../../../src/world/heightAt.ts';
import { HOME_RING } from '../../../src/world/hubLayout.ts';
import { blightHeartSite } from '../../../src/world/blightHeart.ts';
import { AIR, UNTOUCHED, cellAt } from '../../../src/missions/blueprint.ts';
import * as bell from '../../../src/missions/bell/plan.ts';
import { sanitize as bellTold } from '../../../src/missions/bell/rules.ts';
import * as mirror from '../../../src/missions/mirror/plan.ts';
import { sanitize as mirrorTold } from '../../../src/missions/mirror/rules.ts';
import * as tower from '../../../src/missions/tower/plan.ts';
import { sanitize as towerTold } from '../../../src/missions/tower/rules.ts';
import { sanitize as pupTold } from '../../../src/missions/pup/rules.ts';
import { pupSite } from '../../../src/missions/pup/where.ts';
import { sanitize as mapsTold } from '../../../src/missions/maps/rules.ts';
import { placesOf } from '../../../src/missions/maps/places.ts';
import { mapsSite } from '../../../src/missions/maps/where.ts';
import { sanitize as riftTold } from '../../../src/missions/rift/rules.ts';
import { BEAM, LIP, riftSite } from '../../../src/missions/rift/site.ts';
import { sanitize as giantTold } from '../../../src/missions/giant/rules.ts';
import { giantSite } from '../../../src/missions/giant/where.ts';
import { fromStatue, OPEN } from '../../../src/missions/secrets/kind.ts';
import { landmarkAt } from '../../../src/world/shrines.ts';
import { landmarkStanding } from '../../../src/world/landmarkField.ts';
import { S, body, eyes, far, mobs, villager } from '../page/see.js';
import { SEED } from './tools.js';

const TOLD = { bell: bellTold, mirror: mirrorTold, tower: towerTold, pup: pupTold, maps: mapsTold, rift: riftTold, giant: giantTold };
/** A mission's record as it is now, and what the game itself runs of it. */
const told = (id) => TOLD[id](S().missions?.[id]);
const run = (id) => eyes().missions()[id];
const lost = (e) => e.maxHealth - e.health;
const rock = () => eyes().freed();

// ---- the records a scene begins with
const begun = (id, more = {}) => ({ [id]: TOLD[id]({ heard: true, seen: true, ...more }) });
/** These are done, their places mended and their pieces in the ring. */
const done = (...ids) => ({
  ...Object.assign({}, ...ids.map((id) => begun(id, { done: true, ...(id === 'giant' && { beaten: 1 }) }))),
  mend: { ...Object.fromEntries(ids.map((id) => [id, true])), ring: Object.fromEntries(ids.map((id) => [id, true])) },
});
const FIVE = ['bell', 'mirror', 'pup', 'tower', 'maps'];
/** The whole game won, a night ago: the stones that call the bosses back stand. */
const WON = { night: 4, missions: { ...done(...FIVE, 'giant'), rematch: { told: true } }, boss: { tier: 1, defeated: true }, pup: { stage: 3 } };
const HEART = (heart) => ({ heart, won: [heart], ember: 100 });
/** The beast that comes of the spell in hand: the golem of the void, the bull of the frost. */
const BEAST = (spell) => ({ ember: 100, heart: 'beast', save: (data) => { data.game_state.activeSpell = spell; } });

// ---- the places, in the land all scenes are played in
const land = () => { seedClimate(SEED); const n = climateNoise(); return { n, at: landBeforeMissions(n) }; };
const siteOf = (id) => { const { n, at } = land(); return id === 'rift' ? riftSite(n, at) : id === 'pup' ? pupSite(n) : id === 'maps' ? mapsSite() : id === 'giant' ? giantSite(n) : missionSites(n, at)[id]; };
/** A point of a place's own frame, `h` over its floor, in the world; and a point of the world in it. */
const at = (id, p) => { const s = siteOf(id), w = toWorld(s, p.x, p.z); return { x: w.x, y: s.floor + (p.h ?? 0), z: w.z }; };
const where = (id, b = body()) => { const s = siteOf(id), p = toLocal(s, b.x, b.z); return { x: p.x, h: (b.feet ?? b.y) - s.floor, z: p.z }; };
const yawTo = (a, b) => Math.atan2(-(b.x - a.x), -(b.z - a.z));
/** A start at `p` of a place's own frame, looking at `to`. */
const start = (id, p, to) => { const a = at(id, p); return { ...a, yaw: yawTo(a, at(id, to)) }; };
/** The same in the tower's own frame, in one of its two copies. */
const inTower = (copy, p) => at('tower', tower.toCopy(copy, p));
const glass = (id) => tower.glassMiddle(tower.GLASSES.find((g) => g.id === id) ?? tower.GREAT_GLASS);
/** Where the great stone of a finished place stands. */
const sealOf = (id) => { const s = siteOf(id), p = missionPlan(id)?.seal; return p ? toWorld(s, p.x, p.z) : s.seal; };
/** The statue of a kind that is nearest home, as the game tells of it (missions/secrets/statues.ts, which brings the store). */
function statue(kind) {
  land();
  let best = null;
  for (let cx = -24; cx <= 24; cx++) for (let cz = -24; cz <= 24; cz++) {
    const site = landmarkAt(cx, cz), is = site && site.type !== 0 ? landmarkStanding(site) : null;
    if (is?.kind === kind && (!best || Math.hypot(site.worldX, site.worldZ) < Math.hypot(best.x, best.z))) best = { key: `${cx}_${cz}`, x: site.worldX, z: site.worldZ, y: is.y, yaw: is.yaw };
  }
  return best;
}

// ---- what the hands do in several
/** Turn into what the Heart makes of the hero. */
async function turn(t, body_) {
  await t.wake();
  const is = await t.soon(() => (body_ === 'beast' ? S().beastFormActive : t.hero().body === body_), 5);
  await t.seconds(1);
  return t.ok(is, `a full fire, and no ${body_} came of it`);
}
/** One blow at `p` after another until `done()` holds, four at most; how many it took, or 0. */
async function blows(t, p, done_, held = 0) {
  for (let i = 1; i <= 4; i++) { t.lookAt(p()); await t.step(2); await t.strike(held); if (await t.soon(done_, 1.6)) return i; }
  return 0;
}
/** On foot or wing to `p`, straight, until `near()` holds. */
async function goTo(t, p, near, s = 8) {
  for (let i = 0; i < s * 10; i++) {
    if (near()) { t.hands.move(); return true; }
    const b = body(), to = p(), d = far(b, to);
    t.look(yawTo(b, to), Math.atan2(to.y - b.y, Math.max(1, d)));
    t.hands.move({ f: 1 }); await t.step(3);
  }
  t.hands.move();
  return near();
}
/** Whoever may still move does: the furthest they came in a second in any of four ways. */
async function stirs(t) {
  let best = 0;
  for (const way of [{ f: 1 }, { f: -1 }, { s: 1 }, { s: -1 }]) { const a = body(); await t.run(way, 0.8); best = Math.max(best, far(a, body())); if (best > 1) break; }
  return best;
}
/** Until the body comes to rest, whatever body it is. */
async function lands(t, s = 6) {
  let still = 0, y = body().feet;
  return !!await t.soon(() => { const b = body().feet; still = Math.abs(b - y) < 0.015 ? still + 1 : 0; y = b; return still > 9; }, s);
}
const act = (t) => t.byId('act-prompt')?.dataset.act;
/** By her side, until she kneels. A slow machine may still be fetching the mission. */
const toMother = (t) => goTo(t, () => { const m = run('pup')?.mother; return m?.placed ? { x: m.x, y: m.y + 1, z: m.z } : body(); }, () => run('pup')?.goal() === 'mission.pup.go.climb', 14);
/** Up on the Rift's rock, into the burning heart, till a run is on. */
const intoRift = (t) => goTo(t, () => ({ ...at('rift', { x: 0, h: 1.6, z: 0 }) }), () => told('rift').run, 9);
const rifters = () => mobs().filter((e) => e.mission === 'rift' && e.health > 0);
const crew = () => mobs().filter((e) => e.mission === 'maps' && e.health > 0 && !e.dyingUntil);
/** On the beach by the wreck, where its crew comes. A start clears the land of everybody, so it is made out of their sight. */
const ashore = (t) => t.put(placesOf(siteOf('maps')).isle('wreck').spots.beach);
const warden = () => mobs().find((e) => e.warden && e.health > 0 && !e.dyingUntil);
const gloam = () => mobs().find((e) => e.mission === 'mirror' && e.keeper && e.health > 0 && !e.dyingUntil);

export const missions = [
  // ---- the hero in another body
  ...[
    ['bell', 'the tide bell', { h: 10, x: 1.6, z: -13 }, () => at('bell', bell.BELLS.mid.at), {}, () => told('bell').tide === 1],
    ['mirror', 'a mirror', { h: 0, x: 0.5, z: 11.6 }, () => at('mirror', mirror.MIRRORS.a.at), {}, () => told('mirror').turns.a !== mirror.MIRRORS.a.turn],
  ].map(([id, what, from, to, more, struck]) => ({
    id: `missions-giant-strikes-${id}`, proves: ['missions-mixed-giant-heart-bells'], from: () => ({ ...HEART('giant'), at: start(id, from, { x: from.x, z: -40 }), missions: begun(id, more) }),
    does: `a giant's blow at ${what} is a blow to it`,
    async play(_p, _s, t) {
      if (!await turn(t, 'giant')) return null;
      const n = await blows(t, to, struck);
      t.ok(n, `four blows of a giant, and ${what} is as it was`);
      return { blows: n };
    },
  })),
  {
    id: 'missions-dragon-in-the-bell-hall', proves: ['missions-bell-dragon-form-hall'], limit: 120,
    from: () => ({ ...HEART('dragon'), at: start('bell', { x: 0.5, h: 10, z: -13 }, { x: 0.5, z: -30 }), missions: begun('bell') }),
    does: 'the dragon flies in the flooded hall, its fire rings a tide bell, and when its time is over the hero is in the hall and can go on',
    async play(_p, _s, t) {
      if (!await turn(t, 'dragon')) return null;
      const was = rock();
      t.hands.jump(true); await t.seconds(1.5); t.hands.jump(false); // up against the roof
      for (const yaw of [0, 1.6, 3.1, -1.6]) { t.look(yaw, 0.1); t.hands.move({ f: 1 }); await t.seconds(1.4); t.hands.move(); }
      let rang = false;
      for (let i = 0; i < 6 && !rang && t.hero().body; i++) {
        t.lookAt(at('bell', bell.BELLS.mid.at)); await t.step(2);
        t.hands.primary(true); await t.seconds(0.15); t.hands.primary(false);
        rang = !!await t.soon(() => told('bell').tide === 1, 1.2);
      }
      t.ok(rang, 'six breaths at a tide bell, and the water stands where it stood');
      t.ok(await t.soon(() => !t.hero().body, 26), 'the dragon never became the hero again');
      await t.seconds(2);
      const p = where('bell'), cell = cellAt(bell.bellPlan(), { ...p, h: p.h + 0.9 });
      t.ok(cell === AIR, `the hero is ${cell === UNTOUCHED ? 'out in the rock' : 'in a wall'}, at ${[p.x, p.h, p.z].map((v) => v.toFixed(1))}`);
      t.ok(p.z > bell.GATE.z && !(p.z < bell.BARS.z && p.x < -12), 'the hero is behind the bars, or past the shut gate');
      t.is(S().isAlive, true, 'alive');
      t.ok(await stirs(t) > 1, 'they can go nowhere from there');
      return { freed: rock() - was };
    },
  },
  ...['dragon', 'giant'].map((heart) => ({
    id: `missions-${heart}-climbs-the-mother`, proves: ['missions-pup-mother-dragon', 'missions-mixed-dragon-heart-mother'],
    from: () => { const n = siteOf('pup').points.at(-1); return { ...HEART(heart), at: { x: n.x, z: n.z + 3, yaw: 0 }, pup: { stage: 1 }, missions: { ...done('bell', 'mirror'), ...begun('pup', { pet: true }) } }; },
    does: `the ${heart} who climbs on the pup's mother is the hero again, and rides on the ground`,
    async play(_p, _s, t) {
      if (!await turn(t, heart)) return;
      if (!t.ok(await toMother(t), 'she never let them near')) return;
      await t.talk();
      if (!t.ok(await t.soon(() => t.hero().doing === 'ride', 3), `Talk beside her ("${t.prompt()}"), and the hero is ${t.hero().doing || 'on foot'}`)) return;
      t.ok(await t.soon(() => !t.hero().body, 1.5), `a ${heart} still, in the saddle`);
      const a = body(), over = [];
      t.look(yawTo(a, { x: 0, z: 0 }), 0); t.hands.move({ f: 1 });
      await t.watch(() => { const b = body(); over.push(b.feet - t.landAt(b.x, b.z).y); }, 3);
      t.hands.move();
      t.ok(far(a, body()) > 15, `three seconds of her gallop brought them ${far(a, body()).toFixed(0)} m`);
      t.is(t.hero().doing, 'ride', 'the hero is');
      t.ok(over.at(-1) < 7, `they are ${over.at(-1).toFixed(0)} m over the ground`);
    },
  })),
  ...[['arcane', 'golem', 'beast'], ['iceball', 'bull', 'beast'], [null, 'giant', 'giant']].map(([spell, name, kind]) => ({
    id: `missions-tower-turns-a-${name}`, proves: ['missions-tower-turn-beast'],
    from: () => { const a = inTower('down', { x: 1.6, n: 12, z: -1.6 }); return { ...(spell ? BEAST(spell) : HEART('giant')), at: { ...a, yaw: yawTo(a, inTower('down', glass('w1'))) }, missions: begun('tower', { library: true, turns: 3 }) }; },
    does: `a ${name} who turns the tower over stays a ${name}, comes down on their feet and can walk`,
    async play(_p, _s, t) {
      if (!await turn(t, kind)) return null;
      const was = told('tower').turns, freed = rock();
      if (!t.ok(await blows(t, () => inTower('down', glass('w1')), () => told('tower').turns > was), 'four blows on the hourglass, and the tower stands as it stood')) return null;
      t.ok(await lands(t, 7) && tower.copyOf(where('tower')) === 'up', `they never came down on the other floor: ${where('tower').h.toFixed(1)} m`);
      t.ok(kind === 'beast' ? S().beastFormActive : t.hero().body === 'giant', `no ${name} any more`);
      await t.seconds(1.2);
      t.ok(await stirs(t) > 1, 'they stand fast in the furniture');
      t.is(S().playerHealth, t.was.health, 'health');
      return { freed: rock() - freed };
    },
  })),
  ...[null, 'arcane'].map((spell) => ({
    id: `missions-hand-mirror${spell ? '-as-a-golem' : ''}`, proves: spell ? ['missions-mirror-hold-light-beast'] : ['missions-mirror-high-eye-touch'],
    from: () => ({
      ...(spell && BEAST(spell)), at: start('mirror', { x: 3, h: 0, z: -7.4 }, { x: 0.5, z: -8.9 }),
      missions: begun('mirror', { power: true, turns: { a: 1, b: 3, c: 3, d: 1 } }),
    }),
    does: `${spell ? 'a golem' : 'the hero'} in the beam who looks up at the eye throws the light there, and the last door opens`,
    async play(player, _s, t) {
      const eye = at('mirror', mirror.DOORS.court.eye);
      if (spell && !await turn(t, 'beast')) return;
      // The hero's view is turned by the mouse, the thumb or the stick, which is what the eye over their head is hard for.
      for (let i = 0; i < 40 && !told('mirror').court; i++) { if (spell) t.lookAt(eye); else player.aim(eye); await t.step(4); }
      t.ok(told('mirror').court, `five seconds of looking at it from the beam, at ${where('mirror').x.toFixed(1)}, ${where('mirror').z.toFixed(1)}`);
    },
  })),
  {
    id: 'missions-dragon-catches-dreams', proves: ['missions-head-dragon'],
    from: () => { const s = statue('head'), p = fromStatue(s, { x: 6, z: 22 }); return { ...HEART('dragon'), at: { ...p, yaw: yawTo(p, s) }, missions: done('bell') }; },
    does: 'the dragon who flies through the five dreams over a sleeping head catches them, and the head gives up its secret',
    async play(_p, _s, t) {
      const s = statue('head');
      if (!await turn(t, 'dragon')) return;
      for (let i = 0; i < 5; i++) {
        const a = i * 1.25, p = { ...fromStatue(s, { x: 6 + Math.sin(a) * 8, z: 9 + Math.cos(a) * 8 }), y: s.y + 8 + i * 4 };
        const got = await goTo(t, () => p, () => Math.hypot(body().x - p.x, body().y - p.y, body().z - p.z) < 3.4, 4.5);
        if (!got) t.say(`dream ${i + 1} was passed at ${Math.hypot(body().x - p.x, body().y - p.y, body().z - p.z).toFixed(1)} m`);
        await t.seconds(0.3);
      }
      t.ok(await t.soon(() => S().missions.secrets?.[s.key] >= OPEN, 2), 'five dreams flown through, and nothing came of it');
    },
  },
  {
    id: 'missions-beast-turns-back-in-deep-water', proves: ['missions-mixed-beast-end-water'],
    from: () => ({ ...BEAST('arcane'), at: start('bell', { x: 3.6, h: 10, z: -13 }, { x: 3.6, z: -30 }), missions: begun('bell') }),
    does: 'a golem in the flooded hall who turns back into the hero comes up in the water and swims',
    async play(_p, _s, t) {
      if (!await turn(t, 'beast')) return;
      t.look(t.spot.yaw, 0); t.hands.move({ f: 1 });
      const wet = await t.soon(() => where('bell').z < -16.4, 6);
      t.hands.move(); await t.seconds(1.5);
      if (!t.ok(wet, 'the golem never left the gallery')) return;
      await t.wake(); await t.seconds(0.6);
      t.ok(S().beastFormActive, 'one press turned them back');
      await t.wake();
      t.ok(await t.soon(() => !S().beastFormActive, 4), 'the press after the one that was told how did not turn them back');
      t.ok(await t.soon(() => where('bell').h > 7.4 && where('bell').h < 11, 6), `they float at ${where('bell').h.toFixed(1)} m, and the water stands at 9.8`);
      t.is(S().playerHealth, t.was.health, 'health');
      t.ok(await stirs(t) > 1, 'they cannot swim from there');
    },
  },
  // ---- the giant's Heart against the bosses called back
  {
    id: 'missions-giant-opens-the-warden', proves: ['missions-mixed-giant-heart-toll', 'missions-rematch-stone-prompt'], limit: 120,
    from: () => ({ ...WON, ...HEART('giant'), at: start('bell', { x: 3.5, h: 0, z: -15 }, { x: 3.5, z: -20 }) }),
    does: 'the stone names the Warden and calls it back, and the great blow of a giant cracks its crust, so that the next one hurts it',
    async play(_p, _s, t) {
      if (!t.ok(await t.soon(() => act(t) === 'stone', 5), `by the stone the screen says "${t.prompt()}"`)) return;
      t.ok(/Silt Warden/.test(t.prompt()) && /1/.test(t.prompt()), `the words by the stone: "${t.prompt()}"`);
      await t.talk();
      const e = await t.soon(warden, 5);
      if (!t.ok(e, 'the press called nobody')) return;
      e.damage = 0;
      if (!await turn(t, 'giant')) return;
      let open = false;
      for (let i = 0; i < 4 && !open; i++) {
        await goTo(t, () => t.chest(e), () => far(e.position, body()) < 4.5, 4);
        t.lookAt(t.chest(e)); await t.strike(1);
        open = !!await t.soon(() => !e.crusted, 1.2);
      }
      if (!t.ok(open, 'four great blows of a giant beside it, and its crust is whole')) return;
      const had = lost(e);
      t.ok(await blows(t, () => t.chest(e), () => lost(e) > had) > 0, 'its crust is off, and a giant\'s blows cost it nothing');
    },
  },
  {
    id: 'missions-giant-opens-the-gloam', proves: ['missions-mixed-giant-heart-toll'], limit: 120,
    from: () => ({ ...WON, ...HEART('giant'), at: start('mirror', { x: 7.6, h: 0, z: -19.5 }, { x: 9, z: -19.5 }) }),
    does: 'the Gloam, called back, is torn out of its dark by the daylight of a giant\'s great blow',
    async play(_p, _s, t) {
      if (!t.ok(await t.soon(() => act(t) === 'stone', 5), `by the stone the screen says "${t.prompt()}"`)) return;
      await t.talk();
      if (!t.ok(await t.soon(gloam, 5), 'the press called nobody')) return;
      gloam().damage = 0;
      if (!await turn(t, 'giant')) return;
      let bare = false;
      for (let i = 0; i < 4 && !bare; i++) { const e = gloam(); if (e) t.lookAt(t.chest(e, 0.7)); await t.step(2); await t.strike(1); bare = !!await t.soon(() => gloam() && !gloam().crusted, 2.6); }
      t.ok(bare, 'four great blows of a giant with the sunstone, and its dark is whole');
    },
  },
  {
    id: 'missions-giant-against-the-giant', proves: ['missions-mixed-giant-heart-isleback'], limit: 150,
    from: () => { const s = siteOf('giant'); return { ...WON, ...HEART('giant'), at: { x: s.x + 1.4, z: s.z, y: s.floor + 16.6, yaw: -Math.PI / 2 } }; },
    does: 'the island\'s giant, called back, is fought by the giant of the Heart: his blade cracks the crystal on its crown',
    async play(_p, _s, t) {
      if (!t.ok(await t.soon(() => act(t) === 'chest', 8), `on the crown, by the chest, the screen says "${t.prompt()}" (${run('giant').goal()})`)) return;
      await t.talk();
      if (!t.ok(await t.soon(() => S().giantFight, 3), 'the press woke nobody')) return;
      await t.soon(() => S().giantFight?.act !== 'rise', 12);
      t.ok(S().isAlive, 'the hero did not live through its rising');
      if (!await turn(t, 'giant')) return;
      const crust = S().giantFight.crust, hp = S().giantFight.hp, g = run('giant');
      let hit = false;
      for (let i = 0; i < 6 && !hit && t.hero().body; i++) {
        t.set({ playerHealth: S().maxHealth });
        // Beside the crystal, wherever its back has gone since; how one climbs there is another scene's.
        const c = g.target(), k = 1 - 2.6 / Math.max(3, Math.hypot(c.x, c.z)), to = Math.hypot(c.x, c.z) > 3 ? { x: c.x * k, z: c.z * k } : { x: c.x + 2.6, z: c.z };
        S().playerRigidBodyRef.current.setTranslation(g.bodyWorld({ ...to, y: c.y + 1.2 }), true);
        await t.seconds(0.4);
        t.lookAt(g.bodyWorld({ ...c, y: c.y + 1.4 })); await t.strike(0.9);
        hit = !!await t.soon(() => !S().giantFight || S().giantFight.crust < crust || S().giantFight.hp < hp || S().giantFight.crystal > 0, 1);
      }
      t.ok(hit, 'six great blows of a giant beside its crystal, and there is no mark on it');
    },
  },
  // ---- the stones, the pup and the saddle
  {
    id: 'missions-stone-before-the-pup', proves: ['missions-rematch-pup-at-heel'],
    from: () => ({ ...WON, at: start('bell', { x: 3.5, h: 0, z: -14.6 }, { x: 3.5, z: -20 }) }),
    does: 'by a boss\'s stone the words name the boss whichever way the hero looks, the grown pup at their heels, and the press calls it',
    async play(_p, _s, t) {
      await t.seconds(2);
      const said = new Set();
      for (let i = 0; i < 9; i++) { t.look(i * 0.7, -0.2); await t.seconds(0.35); said.add(act(t) ?? 'nothing'); }
      t.is([...said], ['stone'], 'all round, the prompt offered');
      await t.talk();
      t.ok(await t.soon(warden, 4), 'the press called no Warden');
      t.is(t.hero().doing, '', 'the hero is');
    },
  },
  {
    id: 'missions-rider-by-the-stone', proves: ['missions-rematch-riding'], limit: 120,
    from: () => { land(); const l = blightHeartSite(), k = 1 - 26 / Math.hypot(l.x, l.z); return { ...WON, at: { x: l.x * k, z: l.z * k, yaw: yawTo({ x: 0, z: 0 }, l) } }; },
    does: 'in the saddle by the dragon\'s stone Talk gets the rider down and wakes nobody; the next press calls the dragon',
    async play(_p, _s, t) {
      const l = blightHeartSite(), k = 1 - 14 / Math.hypot(l.x, l.z), stone = { x: l.x * k, z: l.z * k };
      if (!t.ok(await t.mountUp(), 'nobody got into the saddle')) return;
      for (let i = 0; i < 60 && far(body(), stone) > 2.4; i++) { t.look(yawTo(body(), stone), 0); t.hands.move({ f: 1 }); await t.step(far(body(), stone) > 7 ? 6 : 3); t.hands.move(); await t.seconds(0.35); }
      if (!t.ok(far(body(), stone) < 3, `the rider stopped ${far(body(), stone).toFixed(1)} m from the stone`)) return;
      await t.seconds(0.6);
      t.is(act(t), 'dismount', `in the saddle the prompt ("${t.prompt()}")`);
      await t.talk(); await t.seconds(0.6);
      t.is([t.hero().doing, S().dragonCalled || S().bossActive], ['', false], 'after the press the hero is, and the dragon is called');
      if (!t.ok(await t.soon(() => act(t) === 'stone', 3), `on foot by the stone the prompt is "${t.prompt()}"`)) return;
      await t.talk();
      t.ok(await t.soon(() => S().dragonCalled || S().bossActive, 3), 'the press on foot called nobody');
    },
  },
  {
    id: 'missions-fallen-to-the-gloam', proves: ['missions-mirror-gloam-fall', 'missions-rematch-lose'], limit: 150,
    from: () => ({ ...WON, at: start('mirror', { x: 7.6, h: 0, z: -19.5 }, { x: 9, z: -19.5 }) }),
    does: 'whoever falls to a boss they called back rises before the shrine, the stone stands again, and calls it whole and no stronger',
    async play(player, _s, t) {
      if (!t.ok(await t.soon(() => act(t) === 'stone', 5), `by the stone the screen says "${t.prompt()}"`)) return;
      await t.talk();
      const e = await t.soon(gloam, 5);
      if (!t.ok(e, 'the press called nobody')) return;
      const full = e.maxHealth;
      e.damage = 4000; e.health = full / 2;
      if (!t.ok(await t.soon(() => !S().isAlive, 25), 'in twenty-five seconds the Gloam struck nobody')) return;
      await player.rise();
      const p = where('mirror');
      t.ok(p.z > 14 && p.z < 26 && Math.abs(p.x) < 9, `they rose at ${p.x.toFixed(0)}, ${p.z.toFixed(0)} of the shrine, and its door is at 0, 17`);
      await t.put(at('mirror', { x: 7.6, h: 0, z: -19.5 }));
      if (!t.ok(await t.soon(() => act(t) === 'stone', 6), `back by the stone the screen says "${t.prompt()}"`)) return;
      t.ok(!gloam(), 'the Gloam that felled them stands there still');
      t.ok(/1/.test(t.prompt()), `it is called at another strength: "${t.prompt()}"`);
      await t.talk();
      const again = await t.soon(gloam, 5);
      t.ok(again, 'the stone calls nobody a second time');
      if (again) t.is(Math.round(again.health), Math.round(again.maxHealth), 'its health');
    },
  },
  // ---- the way home with the pup
  {
    id: 'missions-home-in-a-siege', proves: ['missions-pup-done-siege', 'missions-mixed-siege-pup-home'], limit: 150,
    from: { at: { x: 46, z: 0, yaw: Math.PI / 2 }, time: 592, night: 2, paid: 2, pup: { stage: 1 }, missions: { ...done('bell', 'mirror'), ...begun('pup', { pet: true }) } },
    does: 'ridden home into a siege the mission ends: nobody is hurt while the film runs, and after it the hero stands and fights',
    async play(_p, _s, t) {
      if (!t.ok(await t.soon(() => S().siege, 10), 'dusk fell, and no siege began')) return;
      if (!t.ok(await toMother(t), 'the pup\'s mother is not by them')) return;
      await t.talk();
      if (!t.ok(await t.soon(() => t.hero().doing === 'ride', 3), 'nobody got up on her back')) return;
      const e = t.foe('zombie', { at: { x: 20, z: 0 }, hp: 9000, damage: 40 });
      const seen = await t.during(() => ({ film: !!S().missionShot, health: S().playerHealth, done: told('pup').done }), async () => {
        for (let i = 0; i < 90 && !told('pup').done; i++) { t.look(yawTo(body(), { x: 0, z: 0 }), 0); t.hands.move({ f: 1 }); await t.step(3); }
        t.hands.move();
      }, 1.2);
      if (!t.ok(told('pup').done, `home, ${far(body(), { x: 0, z: 0 }).toFixed(0)} m from the fire, and the mission goes on`)) return;
      const film = seen.filter((s) => s.film).map((s) => s.health);
      t.ok(film.length > 0, 'the farewell was not shown');
      t.ok(!film.length || Math.min(...film) >= film[0] - 0.01, `the film cost ${film.length ? (film[0] - Math.min(...film)).toFixed(0) : 0} health`);
      t.is(t.hero().doing, '', 'the hero is');
      t.ok(S().siege, 'the siege is over because the pup came home');
      t.ok(S().coins >= t.was.coins + 200, `coins: ${t.was.coins} and then ${S().coins}`);
      if (!t.ok(await t.soon(() => t.hero().ready, 5), 'after the film they cannot fight')) return;
      const p = body(); e.position.set(p.x - 2, p.feet + 0.5, p.z); e.damage = 0; e.speed = 0;
      t.ok(await blows(t, () => t.chest(e), () => lost(e) > 0), 'four blows after it touched nobody');
    },
  },
  {
    id: 'missions-fall-on-the-way-home', proves: ['missions-pup-home-dead'], limit: 120,
    from: { at: { x: 200, z: 0, yaw: Math.PI / 2 }, pup: { stage: 1 }, missions: { ...done('bell', 'mirror'), ...begun('pup', { pet: true }) } },
    does: 'a fall on the way home with the pup does not bring it home: the hero rises on the way, and its mother is there to be ridden',
    async play(player, _s, t) {
      const e = t.foe('zombie', { d: 2, hp: 9000, damage: 4000 });
      if (!t.ok(await t.soon(() => !S().isAlive, 20), 'nobody struck them down')) return;
      eyes().mobs.world.remove(e);
      await player.rise();
      await t.seconds(2);
      t.is(told('pup').done, false, 'the mission is done');
      const home = Math.hypot(body().x, body().z);
      t.ok(home > 60 && home < 420, `they rose ${home.toFixed(0)} m from the fire`);
      t.ok(await toMother(t), 'her back is offered no more');
    },
  },
  {
    id: 'missions-pup-is-named', proves: ['missions-pup-name-pad', 'missions-pup-name-in-night'], limit: 170,
    from: () => { const [b, n] = siteOf('pup').points.slice(-2), d = far(b, n), a = { x: n.x + ((b.x - n.x) / d) * 3, z: n.z + ((b.z - n.z) / d) * 3 }; return { time: 'night', night: 2, at: { ...a, yaw: yawTo(a, n) }, missions: { ...done('bell', 'mirror'), ...begun('pup', { pack: true }) } }; },
    does: 'three times a hand is held out and the pup comes; its name is asked for once no monster is about, nobody strikes behind the page, and one of the names offered is picked and kept',
    async play(_p, _s, t) {
      for (let i = 0; i < 6 && !told('pup').pet; i++) { t.lookAt(run('pup').cub); await t.talk(); await t.seconds(1); }
      if (!t.ok(told('pup').pet, `six times a hand, and it is not come: "${t.prompt()}"`)) return null;
      // The films of it end 7.5 s after it came, and the question waits for peace: six seconds with nobody within 22 m (missions/pup/run.ts, calls.ts).
      const near = t.foe('zombie', { d: 9, hp: 9000, damage: 0 });
      t.is((await t.watch(() => S().showPupName, 11)).some(Boolean), false, 'asked with a monster at their throat');
      eyes().mobs.world.remove(near);
      if (!t.ok(await t.soon(() => S().showPupName, 9), 'its name was never asked for')) return null;
      const e = t.foe('zombie', { d: 2, hp: 9000 });
      await t.seconds(0.5);
      const health = S().playerHealth, idea = document.querySelector('[data-testid="pup-name-ideas"] button:nth-of-type(3)')?.textContent;
      await t.tap('[data-testid="pup-name-ideas"] button:nth-of-type(3)', 'the third idea'); await t.seconds(1.5);
      t.is(S().playerHealth, health, 'health while the page is open');
      await t.tap('[data-testid="pup-name-keep"]', 'the button that keeps it');
      t.ok(await t.soon(() => !S().showPupName, 3), 'the page stays open');
      t.is(S().pup?.name, idea, 'its name');
      eyes().mobs.world.remove(e);
      t.ok(await t.soon(() => t.hero().ready, 5), 'the hero is not ready after it');
      return { idea };
    },
  },
  // ---- the bell
  {
    id: 'missions-warden-after-a-reload', proves: ['missions-bell-warden-reload'], reload: true, limit: 120,
    from: () => ({ at: start('bell', { x: 6, h: 0, z: -24 }, { x: -4, z: -20 }), missions: begun('bell', { low: true, tolled: true }) }),
    does: 'a page closed in front of the Warden opens in the dry hall, one Warden rises again, the Toll cracks it, and the mission can be finished',
    async play(_p, _s, t) {
      t.ok(await t.soon(warden, 10), 'the Warden never rose');
      await t.seconds(1);
      return { coins: S().coins };
    },
    async after(_p, _s, t, was) {
      if (!t.ok(await t.soon(warden, 12), 'after the reload no Warden rose, and the gate is shut')) return;
      await t.seconds(1);
      t.is(mobs().filter((e) => e.warden).length, 1, 'Wardens in the hall');
      t.ok(t.hero().doing !== 'swim', 'the water is back');
      const e = warden();
      e.damage = 0; e.health = Math.min(e.health, 60);
      let open = false;
      for (let i = 0; i < 5 && !open; i++) { await goTo(t, () => t.chest(e), () => far(e.position, body()) < 3.6, 5); t.lookAt(t.chest(e)); await t.strike(1); open = !!await t.soon(() => !e.crusted, 1); if (!open) await t.seconds(2.4); }
      t.ok(open, 'five great blows beside it, and its crust is whole');
      for (let i = 0; i < 12 && !told('bell').warden; i++) { t.lookAt(t.chest(e)); await t.strike(); await t.seconds(0.4); }
      if (!t.ok(told('bell').warden, `twelve blows left it with ${Math.round(e.health)} health`)) return;
      await t.put(at('bell', { ...bell.TREASURE, z: bell.TREASURE.z + 2.2 }));
      t.lookAt(at('bell', bell.TREASURE)); await t.talk();
      t.ok(await t.soon(() => told('bell').done, 3), `Talk by the treasure ("${t.prompt()}") opened nothing`);
      t.ok(S().coins >= was.coins + 150, `coins: ${was.coins} and then ${S().coins}`);
    },
  },
  {
    id: 'missions-low-bell-any-spell', proves: ['missions-bell-low-bars-first-spell'], limit: 120,
    from: () => ({ at: start('bell', { x: -15, h: 5, z: -22 }, { x: -15, z: -31 }), missions: begun('bell', { tide: 1 }) }),
    does: 'each of the four elements, sent through the bars, rings the low bell',
    async play(_p, _s, t) {
      const p = at('bell', bell.BELLS.low.at), deaf = [];
      for (const el of ['fire', 'frost', 'storm', 'void']) {
        t.set({ mana: S().maxMana });
        let rung = false;
        for (let i = 0; i < 2 && !rung; i++) { const was = run('bell').rungAt('low'); t.lookAt(p); await t.seconds(0.2); await t.cast(el); rung = !!await t.soon(() => run('bell').rungAt('low') > was, 2); await t.seconds(0.9); }
        if (!rung) deaf.push(el);
      }
      t.is(deaf, [], 'the bell did not hear');
      t.is([told('bell').low, told('bell').tide], [true, 0], 'rung, and the tide');
    },
  },
  {
    id: 'missions-low-bell-without-mana', proves: ['missions-bell-low-bars-no-mana'], limit: 120,
    from: () => ({ at: start('bell', { x: -15, h: 5, z: -22 }, { x: -15, z: -31 }), mana: 0, missions: begun('bell', { tide: 1 }) }),
    does: 'without mana the screen says why no spell comes, and whoever waits by the bars has enough again to ring the bell',
    async play(_p, _s, t) {
      t.lookAt(at('bell', bell.BELLS.low.at));
      // Mana comes back ten at once each second (src/systems/useVitality.ts), which is a ball of fire: the press follows one such moment, a whole second before the next.
      t.set({ mana: 0 }); await t.soon(() => S().mana > 0, 2); t.set({ mana: 0 });
      const said = await t.heard(() => t.cast('fire'), 1);
      t.ok(said.some((n) => /mana/i.test(n)), `no spell, and no word why: ${said.join(' | ')}`);
      t.is(told('bell').low, false, 'the bell rung for nothing');
      const s = await t.watch(() => S().mana, 6);
      t.ok(s.at(-1) > 20, `after six seconds the mana is ${s.at(-1).toFixed(0)}`);
      for (let i = 0; i < 3 && !told('bell').low; i++) { t.lookAt(at('bell', bell.BELLS.low.at)); await t.cast('fire'); await t.seconds(1.2); }
      t.ok(told('bell').low, 'the bell cannot be rung with what came back');
      return { said };
    },
  },
  {
    id: 'missions-frost-on-the-warden', proves: ['missions-mixed-freeze-warden'],
    from: () => ({ at: start('bell', { x: 5, h: 0, z: -26 }, { x: -4.5, z: -19.5 }), missions: begun('bell', { low: true, tolled: true }) }),
    does: 'frost holds no Warden: with its crust on it comes at whoever threw it, and shows no ice',
    async play(_p, _s, t) {
      const e = await t.soon(warden, 10);
      if (!t.ok(e, 'the Warden never rose')) return;
      await t.soon(() => !t.holds(e, 'stagger'), 5);
      e.damage = 0;
      for (let i = 0; i < 3; i++) { t.set({ mana: S().maxMana }); t.lookAt(t.chest(e)); await t.cast('frost'); await t.seconds(0.4); }
      t.ok(!t.holds(e, 'frozen'), 'it is shown frozen');
      await t.put(at('bell', { x: where('bell', e.position).x > 0 ? -5 : 6, h: 0, z: -25 }));
      const d = far(e.position, body());
      t.ok(await t.soon(() => far(e.position, body()) < Math.max(3.4, d - 3), 9), `nine seconds later it is ${far(e.position, body()).toFixed(1)} m off, and was ${d.toFixed(1)}`);
    },
  },
  // ---- the tower
  {
    id: 'missions-tower-by-talk-and-in-a-leap', proves: ['missions-tower-turn-talk', 'missions-tower-turn-in-air'], limit: 120,
    from: () => { const a = inTower('up', { x: 0, n: 43, z: 3.3 }); return { at: { ...a, yaw: yawTo(a, inTower('up', glass('great'))) }, missions: { tower: towerTold({ heard: true }) } }; },
    does: 'Talk by the great hourglass turns the tower, a blow in the middle of a leap turns it back, and neither costs a hair',
    async play(_p, _s, t) {
      t.lookAt(inTower('up', glass('great')));
      if (!t.ok(await t.soon(() => act(t) === 'glass', 6), `beside the hourglass the screen says "${t.prompt()}"`)) return;
      await t.seconds(4.5); // the room is filmed for whoever comes in
      await t.talk();
      t.ok(await t.soon(() => told('tower').turns === 1, 3), 'the press turned nothing');
      t.ok(await t.soon(() => tower.copyOf(where('tower')) === 'down' && t.hero().grounded, 6), 'they never came down on the other floor');
      await t.seconds(2.2);
      const n = told('tower').turns;
      for (let i = 0; i < 3 && told('tower').turns === n; i++) {
        t.lookAt(inTower('down', glass('great'))); await t.step(2);
        await t.jump(); await t.seconds(0.12); await t.strike(); await t.soon(() => told('tower').turns > n, 1.4);
      }
      t.ok(told('tower').turns > n, 'three blows in the air, and it stands as it stood');
      t.ok(await t.soon(() => tower.copyOf(where('tower')) === 'up' && t.hero().grounded, 7), `they are at ${where('tower').h.toFixed(1)} m and stand on nothing`);
      await t.seconds(1);
      t.is(S().playerHealth, t.was.health, 'health');
      t.ok(Math.abs(S().gameCamera.rotation.z) < 0.03, 'the view is askew');
      t.ok(await stirs(t) > 1, 'they cannot walk from there');
    },
  },
  {
    id: 'missions-kite-past-a-broken-stone', proves: ['missions-film-glide', 'missions-mixed-glide-mend'],
    from: () => { const p = sealOf('tower'); return { at: { x: p.x - 58, z: p.z + 9, yaw: -Math.PI / 2 }, gear: { glider: true, flown: true }, missions: { ...done('bell', 'mirror', 'pup'), ...begun('tower', { done: true }) }, pup: { stage: 2 } }; },
    does: 'a stone that mends as the hero glides past holds the kite in the air for its film, and lets it go on after',
    async play(_p, _s, t) {
      await t.lift(30);
      t.hands.move({ f: 1 });
      const seen = await t.during(() => ({ film: !!S().missionShot, at: body() }), async () => {
        for (let i = 0; i < 3 && !S().missions.mend.tower; i++) { t.hands.move({ f: 1 }); await t.seconds(0.5); await t.jump(); await t.seconds(0.8); }
        await t.soon(() => S().missions.mend.tower, 2);
        t.hands.move({ f: 1 });
      }, 1);
      t.ok(S().missions.mend.tower, `flown by, ${far(body(), sealOf('tower')).toFixed(0)} m from it now, and the stone is broken still`);
      const film = seen.filter((s) => s.film);
      if (!t.ok(film.length > 5, 'its mending was not shown')) return;
      const [a, b] = [film[1].at, film.at(-1).at];
      t.ok(far(a, b) < 4, `while the film ran the kite flew on ${far(a, b).toFixed(0)} m with nobody at it`);
      t.ok(a.y - b.y < 4, `and sank ${(a.y - b.y).toFixed(0)} m`);
      const c = body(); await t.seconds(0.6);
      t.ok(far(c, body()) > 2.5, 'after the film the hero hangs there, or stands');
      t.hands.move();
      t.ok(await t.soon(() => t.hero().grounded || t.hero().doing, 25), 'they never came down');
      t.is(S().isAlive, true, 'alive');
    },
  },
  {
    id: 'missions-tower-before-the-bell', proves: ['missions-story-any-place-first'], limit: 150,
    from: { at: 'home', time: 'morning', missions: { ...begun('tower', { done: true }), mend: { tower: true } } },
    does: 'with the tower done before any other place its piece rises in the ring, its hook is the hero\'s, and the bell is told of next',
    async play(_p, _s, t) {
      t.ok(await t.soon(() => S().missions.mend?.ring?.tower, 12), 'its piece does not rise in the ring');
      if (t.hands.kind === 'touch') t.ok(t.byId('touch-hook'), 'no hook on the screen');
      const card = await t.soon(() => (S().missionCard?.id === 'mission.bell.heard' ? S().missionCard : null), 45);
      if (!t.ok(card, `forty-five seconds later the hero has heard of ${Object.keys(TOLD).filter((id) => told(id).heard)}`)) return;
      t.is(card.vars?.n, 1, 'the bell is told of as piece');
      t.is(told('tower').done, true, 'the tower done');
    },
  },
  // ---- the pirates' sea
  {
    id: 'missions-crew-stays-beaten', proves: ['missions-maps-crew-back'], reload: true, limit: 150,
    from: () => { land(); const p = placesOf(siteOf('maps')).isle('wreck').spots.top; return { at: { x: p.x, z: p.z, yaw: Math.PI }, missions: { ...done('bell', 'mirror', 'tower'), ...begun('maps', { wreck: true }) } }; },
    does: 'the wreck\'s crew, beaten, does not come again when the page was closed before the box was opened, and the box opens',
    async play(player, _s, t) {
      await ashore(t);
      if (!t.ok(await t.soon(() => crew().length >= 5, 10), `of the five of the crew ${crew().length} came`)) return null;
      for (const e of crew()) Object.assign(e, { health: 1, damage: 0 });
      await player.fight({ m: 40, up: 9, limit: 60, done: () => !crew().length });
      t.ok(await t.soon(() => told('maps').crews & 1, 3), `${crew().length} of them stand after a minute`);
      return { coins: S().coins };
    },
    async after(player, _s, t, was) {
      t.is((await t.watch(() => crew().length, 6)).some(Boolean), false, 'the beaten crew is back');
      const box = placesOf(siteOf('maps')).wreckBox;
      await player.walk(box, { within: 2.5, limit: 60, fight: false, what: 'the wreck\'s strongbox' });
      t.lookAt(box); await t.talk();
      t.ok(await t.soon(() => told('maps').m1, 2), `Talk by the box ("${t.prompt()}") opened nothing`);
      t.ok(S().coins >= was.coins + 60, `coins: ${was.coins} and then ${S().coins}`);
    },
  },
  {
    id: 'missions-crew-is-nobodys', proves: ['missions-mixed-bind-guards', 'missions-mixed-void-throw-guards'],
    from: () => { land(); const p = placesOf(siteOf('maps')).isle('wreck').spots.top; return { at: { x: p.x, z: p.z, yaw: Math.PI }, missions: { ...done('bell', 'mirror', 'tower'), ...begun('maps', { wreck: true }) } }; },
    does: 'a mission\'s guard, however weak, is not bound, and the screen says so; nor does the void lift it off its feet',
    async play(_p, _s, t) {
      await ashore(t);
      if (!t.ok(await t.soon(() => crew().length >= 5, 10), 'the crew never came')) return null;
      const b = body(), e = crew().filter((m) => m.type === 'zombie').sort((x, y) => far(x.position, b) - far(y.position, b))[0];
      for (const m of crew()) if (m !== e) eyes().mobs.world.remove(m);
      Object.assign(e, { damage: 0, speed: 0 });
      const near = async () => { await t.soon(() => t.hero().grounded, 3); await goTo(t, () => t.chest(e), () => far(e.position, body()) < 2.8, 8); t.lookAt(t.chest(e)); await t.seconds(0.3); };
      await near();
      e.health = e.maxHealth * 0.1;
      const squad = S().squad.length;
      let said = [];
      if (t.hands.kind !== 'touch' || t.byId('touch-bind')) said = await t.heard(async () => { t.hands.bind(true); await t.seconds(1.5); t.hands.bind(false); }, 1);
      else t.say('no Bind button by it');
      t.is(S().squad.length, squad, 'the squad');
      t.ok(e.health > 0 && e.mission === 'maps', 'it is no guard any more');
      if (t.hands.kind !== 'touch' || t.byId('touch-bind')) t.ok(said.length > 0, 'nothing was bound, and nothing said why');
      e.health = e.maxHealth = 9000;
      await near();
      const up = [], y0 = e.position.y, look = setInterval(() => up.push(e.position.y - y0), 33);
      await t.cast('void', 1.4); await t.seconds(1); clearInterval(look);
      t.ok(Math.max(0, ...up) < 1.5, `the void lifted it ${Math.max(0, ...up).toFixed(1)} m`);
      return { said };
    },
  },
  {
    id: 'missions-spark-in-the-powder', proves: ['missions-maps-wreck-blade'],
    // On the open sand to the sea's side of them: behind the powder is her hull.
    from: () => { land(); const k = placesOf(siteOf('maps')).kegs, a = { x: k.x + 2.2, z: k.z - 2.2 }; return { at: { ...a, yaw: yawTo(a, k) }, missions: { ...done('bell', 'mirror', 'tower'), ...begun('maps') } }; },
    does: 'a blade in the kegs lights a fuse, the wreck goes up, and whoever stood by is thrown clear and unhurt',
    async play(_p, _s, t) {
      const k = placesOf(siteOf('maps')).kegs;
      if (!t.ok(await t.soon(() => run('maps'), 10), 'the wreck never came')) return null;
      let health = 0;
      const lit = await t.heard(async () => { await blows(t, () => ({ ...k, y: k.y + 0.7 }), () => run('maps').times().fuse > 0); health = S().playerHealth; }, 0.3);
      if (!t.ok(run('maps').times().fuse > 0 || told('maps').wreck, 'four blows into the powder, and no fuse hisses')) return null;
      t.ok(lit.length > 0, 'nothing says to run');
      const d = far(body(), k);
      if (!t.ok(await t.soon(() => told('maps').wreck, 3), 'the fuse burned down, and the wreck stands')) return null;
      const after = await t.watch(() => S().playerHealth, 0.8);
      t.ok(Math.min(...after) >= health - 0.01, `the blast cost ${(health - Math.min(...after)).toFixed(0)} health`);
      t.ok(far(body(), k) > 6, `they were ${d.toFixed(1)} m from it, and are ${far(body(), k).toFixed(1)}`); // the blast reaches 8
      t.ok(await t.soon(() => t.hero().grounded || t.hero().doing === 'swim', 5), 'they never landed');
      t.ok(await stirs(t) > 1, 'they are stuck where it threw them');
      return { thrown: far(body(), k) - d };
    },
  },
  ...[
    ['cove', () => { land(); const p = siteOf('maps').cove.oldMan; return { x: p.x + 5, z: p.z + 3, yaw: 0 }; }],
    ['home', () => 'home'],
  ].map(([place, from]) => ({
    id: `missions-treasure-map-${place}`, proves: [place === 'cove' ? 'missions-maps-chart-open' : 'missions-maps-chart-anywhere'],
    from: () => ({ at: from(), missions: { ...done('bell', 'mirror', 'tower'), ...begun('maps') } }),
    does: `the pirate's map opens ${place === 'cove' ? 'on his shore' : 'at home'} with any hands, and folds up again`,
    async play(player, _s, t) {
      await t.soon(() => S().missionHere === 'maps' || place === 'home', 5); await t.seconds(0.5);
      if (t.hands.kind === 'keys' && place === 'cove') await t.press('KeyM');
      else if (t.hands.kind === 'touch' && place === 'cove') await t.tap('[data-testid="sea-map-open"]', 'the map\'s button');
      else { await t.page('quests'); await t.tap('[data-testid="quest-sea-map"]', 'the map in the Journal'); }
      if (!t.ok(await t.soon(() => S().showSeaMap && document.querySelector('[role="dialog"] canvas, [role="dialog"] svg, [role="dialog"] img'), 8), `open are ${t.openPanel().join() || 'no pages'}`)) return;
      await t.seconds(0.6);
      if (t.hands.kind === 'keys') await t.press('KeyM'); else await player.close();
      t.ok(await t.soon(() => !S().showSeaMap, 3), 'it does not fold up');
      await player.play();
      t.ok(await stirs(t) > 1, 'the hero does not walk after it');
    },
  })),
  // ---- the Ember Rift
  {
    id: 'missions-rift-first-wave', proves: ['missions-rift-beam-up', 'missions-rift-beam-unheard', 'missions-rift-heart-walk', 'missions-rift-wave-1'], limit: 200,
    from: () => { const p = at('rift', { x: 0, z: BEAM.z + 7 }); return { at: { x: p.x, z: p.z, yaw: 0 } }; },
    does: 'the light lifts the hero to the island before anything told of it, the burning heart calls the first wave, it can be won, pays, and a power is taken',
    async play(player, _s, t) {
      t.look(0, 0); t.hands.move({ f: 1 });
      const up = await t.soon(() => where('rift').h > -0.5, 8);
      t.hands.move();
      if (!t.ok(up && await t.soon(() => t.hero().grounded, 5), 'nobody was lifted up')) return null;
      await t.seconds(1);
      if (!t.ok(await intoRift(t), 'into the burning heart, and no wave came')) return null;
      const home = at('rift', { x: 0, z: 0 }), coins = S().coins;
      await player.fight({ m: 34, limit: 90, home, leash: 22, done: () => told('rift').run?.phase !== 'fight' });
      if (!t.is(told('rift').run?.phase, 'rest', 'after a minute and a half the first wave')) return null;
      t.ok(S().coins >= coins + 10, `the wave paid ${S().coins - coins} coins`);
      const stones = run('rift').offers();
      t.is(stones.length, 3, 'powers to choose from');
      await goTo(t, () => stones[1] && { ...stones[1], y: stones[1].y + 1.2 }, () => !run('rift').offers().length, 8);
      t.is(Object.keys(run('rift').view()?.boons ?? {}).length, 1, 'a stone was walked into, and powers held');
      t.ok(await t.soon(() => told('rift').run?.wave === 2, 12), 'no second wave comes');
      return { health: Math.round(S().playerHealth) };
    },
  },
  {
    id: 'missions-rift-dragon-climbs', proves: ['missions-rift-dragon-high'],
    from: () => ({ ...HEART('dragon'), at: start('rift', { x: 0, h: 0, z: 7 }, { x: 0, z: 0 }), missions: begun('rift', { best: 4 }) }),
    does: 'the dragon who climbs high over the Rift is still in the run',
    async play(_p, _s, t) {
      if (!t.ok(await intoRift(t), 'no run began')) return null;
      const { id } = told('rift').run;
      if (!await turn(t, 'dragon')) return null;
      t.hands.jump(true);
      const top = Math.max(...await t.watch(() => where('rift').h, 5));
      t.hands.jump(false); await t.seconds(1.5);
      t.ok(top > 28, `it came no higher than ${top.toFixed(0)} m`);
      t.is(told('rift').run?.id, id, 'the run');
      t.ok(S().riftPowers, 'the hero is not in it any more');
      return { top };
    },
  },
  {
    id: 'missions-rift-off-the-rim', proves: ['missions-rift-off-edge'],
    from: () => ({ at: start('rift', { x: 0, h: 0, z: 7 }, { x: 0, z: 0 }), missions: begun('rift', { best: 4 }) }), limit: 120,
    does: 'the wall of heat holds whoever runs at the rim in a wave; who leaps off the end of the lip, past the beam, ends the run, lands on the land below unhurt, and nothing of the wave follows',
    async play(_p, _s, t) {
      if (!t.ok(await intoRift(t), 'no run began')) return;
      t.look(yawTo(body(), at('rift', { x: 6, z: 19 })), 0); t.hands.move({ f: 1 });
      const over = await t.soon(() => where('rift').h < -2, 3);
      t.hands.move();
      if (!t.ok(!over, 'they ran off the rim through the wall of heat')) return;
      // The wall is open where the beam is, off the lip's end, and there is a way past the light on either side. Nobody outruns a wave that has them
      // (game/combatStance.ts: 2 m/s away from it), so the rim they ran at is the one beside the lip, and what the wave does to them on the way is healed.
      const lip = { x: 1.2, h: 1.6, z: LIP.to - 1 }, past = at('rift', { x: 6, z: LIP.to + 5 }), on = (z) => () => { t.set({ playerHealth: S().maxHealth }); return where('rift').z > z && Math.abs(where('rift').x) < 2; };
      const steps = async (p, s) => goTo(t, () => at('rift', p), on(p.z), s);
      if (!t.ok(await goTo(t, () => at('rift', { ...lip, z: 15 }), () => { t.set({ playerHealth: S().maxHealth }); return Math.abs(where('rift').x - lip.x) < 0.8; }, 12) && await steps(lip, 15), `they never came to the end of the lip: ${where('rift').x.toFixed(1)}, ${where('rift').z.toFixed(1)} of the island, ${rifters().length} about them`)) return;
      t.look(yawTo(body(), past), 0); t.hands.move({ f: 1 });
      const off = await t.soon(() => where('rift').h < -2, 5);
      const health = S().playerHealth, coins = S().coins;
      t.hands.move();
      if (!t.ok(off, `they are at ${where('rift').x.toFixed(1)}, ${where('rift').z.toFixed(1)} of the island, and on it`)) return;
      t.ok(await t.soon(() => t.hero().grounded || t.hero().doing === 'swim', 12), 'they fall and fall');
      await t.seconds(1.2);
      t.ok(S().isAlive && S().playerHealth >= health - 0.01, `the fall cost ${(health - S().playerHealth).toFixed(0)} health`);
      const b = body();
      t.ok(b.feet > t.landAt(b.x, b.z).y - 1.5, 'they are under the ground');
      t.is([told('rift').run, S().riftPowers, rifters().length], [null, null, 0], 'run, powers and monsters left');
      t.ok(S().coins >= coins, 'coins were taken');
      t.ok(S().missionCard?.id?.startsWith('mission.rift.card'), 'no card says how far they came');
    },
  },
  {
    id: 'missions-rift-fallen-as-a-giant', proves: ['missions-rift-heart-form-fall'], limit: 120,
    from: () => ({ ...HEART('giant'), at: start('rift', { x: 0, h: 0, z: 7 }, { x: 0, z: 0 }), missions: begun('rift', { best: 4 }) }),
    does: 'a giant felled in the Rift loses the run and not their life: the hero stands by the beam\'s foot, themselves again',
    async play(_p, _s, t) {
      if (!t.ok(await intoRift(t), 'no run began')) return;
      if (!await turn(t, 'giant')) return;
      if (!t.ok(await t.soon(() => rifters().length, 6), 'nobody came')) return;
      t.set({ playerHealth: 5 });
      const down = await t.soon(() => { for (const e of rifters()) e.damage = 500; return where('rift').h < -20; }, 16);
      if (!t.ok(down, `sixteen seconds among them, health ${S().playerHealth.toFixed(0)}, and nobody fell`)) return;
      t.is([S().isAlive, t.hero().body, S().riftPowers], [true, null, null], 'alive, their body and the powers of the run');
      // The world's run is over when nobody has been up there for 1.6 s, looked at four times a second (rift/run.ts EMPTY_MS).
      t.ok(await t.soon(() => !told('rift').run, 3), 'nobody is up there, and the wave goes on');
      const p = where('rift');
      t.ok(Math.hypot(p.x - BEAM.x, p.z - BEAM.z) < 9, `they were set down ${Math.hypot(p.x - BEAM.x, p.z - BEAM.z).toFixed(0)} m from the beam`);
      t.ok(S().playerHealth > S().maxHealth * 0.4, `with ${S().playerHealth.toFixed(0)} health`);
      t.ok(await t.soon(() => t.hero().ready && t.hero().grounded, 6), 'they cannot fight');
      t.ok(await stirs(t) > 1, 'they are stuck');
      t.is(rifters().length, 0, 'monsters left on the rock');
    },
  },
  {
    id: 'missions-rift-page-closed', proves: ['missions-rift-reload'], reload: true, limit: 120,
    from: () => ({ at: start('rift', { x: 0, h: 0, z: 7 }, { x: 0, z: 0 }), coins: 77, missions: begun('rift', { best: 4 }) }),
    does: 'a page closed in the middle of a wave opens with no run and no monsters, the hero on their feet, and another run can be begun',
    async play(_p, _s, t) {
      t.ok(await intoRift(t), 'no run began');
      t.look(0, 0); await t.run({ f: -1 }, 1.4);
      t.ok(await t.soon(() => rifters().length, 6), 'nobody came');
      return { at: body(), best: told('rift').best };
    },
    async after(_p, _s, t, was) {
      t.is([told('rift').run, S().riftPowers, rifters().length], [null, null, 0], 'run, powers and monsters');
      t.ok(await t.soon(() => t.hero()?.grounded, 10), 'they stand on nothing');
      t.ok(S().isAlive && body().feet > t.landAt(body().x, body().z).y - 1.5, 'they fell through the world');
      t.is([S().coins, told('rift').best], [77, was.best], 'coins, and the best wave');
      if (!t.ok(where('rift').h > -1, `the rock was not there: they are ${(-where('rift').h).toFixed(0)} m under it`)) return;
      t.ok(await intoRift(t), 'no run can be begun');
      t.is(told('rift').run?.wave, 1, 'it begins with wave');
    },
  },
  // ---- the stones before the ring, and back
  ...FIVE.slice(1).map((id, i) => ({
    id: `missions-stone-to-${id}`, proves: [`missions-way-to-${id}`, ...(id === 'mirror' ? ['missions-way-in-fight'] : [])], limit: 150,
    from: () => { const a = (i - 1) * 0.36, p = { x: HOME_RING.x + Math.sin(a) * 6.75, z: HOME_RING.z + Math.cos(a) * 6.75, y: HOME_RING.y + 0.3 }; return { at: { ...p, yaw: 0 }, pup: { stage: 2 }, missions: done(...FIVE) }; },
    does: `Talk on the stone goes to the ${id}'s own, the hero stands before it with the pup, and Talk there goes home${id === 'mirror' ? ', out of a fight unhurt' : ''}`,
    async play(_p, _s, t) {
      if (!t.ok(await t.soon(() => act(t) === `go.${id}`, 6), `on the stone the screen says "${t.prompt()}"`)) return;
      if (id === 'mirror') { t.foe('zombie', { d: 2.2, hp: 9000, damage: 30 }); await t.soon(() => S().playerHealth < t.was.health, 6); }
      const seal = sealOf(id), health = [];
      await t.talk();
      const there = await t.soon(() => { health.push(S().playerHealth); return far(body(), seal) < 14 && !S().journey && !S().resumeSpawn; }, 60);
      if (!t.ok(there, `they are ${far(body(), seal).toFixed(0)} m from it`)) return;
      t.ok(await t.soon(() => t.hero().grounded, 8), 'they stand on nothing');
      t.ok(Math.min(...health.slice(3)) >= health[3] - 0.01, 'somebody struck them on the way');
      const off = Math.abs(Math.atan2(Math.sin(t.yaw() - yawTo(body(), seal)), Math.cos(t.yaw() - yawTo(body(), seal))));
      t.ok(off < 0.6, `they look ${((off * 180) / Math.PI).toFixed(0)} degrees past it`);
      const y = body().feet;
      t.ok(await goTo(t, () => ({ ...seal, y: y + 1 }), () => act(t) === 'go.home', 8), `by the stone the screen says "${t.prompt()}"`);
      for (let i = 0; i < 3 && !S().journey && !S().resumeSpawn; i++) { await t.talk(); await t.soon(() => S().journey, 1); } // the pup may come between
      t.ok(await t.soon(() => far(body(), HOME_RING) < 14 && !S().journey && !S().resumeSpawn, 60), `Talk there left them ${far(body(), HOME_RING).toFixed(0)} m from the ring`);
      t.ok(await t.soon(() => t.hero().grounded && t.hero().ready, 8), 'home, and they cannot stand or fight');
    },
  })),
  // ---- the statues and the village's stories
  {
    id: 'missions-lions-and-a-rider', proves: ['missions-lions-rider'], limit: 120,
    from: () => { const s = statue('gate'), p = fromStatue(s, { x: 0, z: 26 }); return { at: { ...p, yaw: yawTo(p, s) }, pup: { stage: 3 }, missions: done('bell') }; },
    does: 'who gallops through the lions with their back to them wins nothing and is not hurt; who walks through backwards wins',
    async play(_p, _s, t) {
      const s = statue('gate'), won = () => S().missions.secrets?.[s.key] >= OPEN;
      if (!t.ok(await t.mountUp(), 'nobody got into the saddle')) return;
      t.look(yawTo(body(), s), 0); t.hands.move({ f: 1 }); await t.seconds(3.2); t.hands.move(); await t.seconds(1);
      t.is(won(), false, 'won at a gallop, eyes ahead');
      t.is([S().isAlive, S().playerHealth], [true, t.was.health], 'alive, and health');
      if (t.hero().doing === 'ride') { await t.talk(); await t.seconds(0.5); }
      const p = fromStatue(s, { x: 0, z: 10 }), out = fromStatue(s, { x: 0, z: 40 });
      await t.put(p); t.look(yawTo(p, out), 0); await t.seconds(0.8);
      t.hands.move({ f: -1 });
      t.ok(await t.soon(won, 12), `backwards, eyes on them, and at ${far(body(), s).toFixed(1)} m from the ring nothing came of it`);
      t.hands.move();
    },
  },
  ...[['healer', 'heals', 20, 120], ['merchant', 'trades', 40, 120], ['smith', 'opens her forge', 40, 160]].map(([role, does, coins, xp]) => ({
    id: `missions-story-of-the-${role}`, proves: [`missions-tale-${role}-begin`, `missions-tale-${role}-end`, 'missions-tale-wait-trade'], limit: 150,
    from: { at: 'home', gear: { glider: true, flown: true, won: ['glider'] }, missions: done('bell', 'mirror') },
    does: `the ${role} begins a story, ${does} as ever while it goes on, and ends it once, with its pay, when the statue has been found`,
    async play(player, _s, t) {
      const tale = () => S().missions.tales?.[role], shop = () => S().showTradingInterface || S().showForge;
      if (!t.ok(await t.soon(() => villager(role), 20), `no ${role} in the village`)) return;
      await player.talkTo(role, () => tale()?.n === 1, 'their story');
      t.is(S().spineCard?.tale, role, 'the card on the screen is of');
      t.ok(!shop(), 'the shop opened over it');
      t.set({ playerHealth: 40 }); await t.seconds(5);
      // They go about the village, and two who meet stand within a step of each other: it is the one looked at who answers.
      const speak = async () => { await player.walk(() => villager(role).position, { within: 2.6, limit: 20, fight: false, what: `the ${role}` }); const v = villager(role); t.lookAt({ x: v.position.x, y: v.position.y + 1, z: v.position.z }); await t.seconds(0.3); await t.talk(); await t.seconds(0.6); };
      await speak();
      t.ok(role === 'healer' ? S().playerHealth > S().maxHealth * 0.9 : shop(), `while the story goes on the ${role} does nothing else`);
      if (t.openPanel().length) await player.close();
      t.set({ missions: { ...S().missions, secrets: { ...S().missions.secrets, [tale().to]: OPEN } } }); // the statue has given up its secret
      if (!t.ok(await t.soon(() => tale()?.n === 2, 3), 'the statue is found, and the story stands still')) return;
      await t.seconds(3);
      const had = { coins: S().coins, xp: S().totalXP };
      await speak();
      t.is(tale()?.n, 3, 'the story');
      t.is(S().coins - had.coins, coins, 'coins for it');
      t.ok(S().totalXP - had.xp >= xp, `${S().totalXP - had.xp} experience for it`);
      if (t.openPanel().length) await player.close();
      const paid = S().coins;
      await t.seconds(1); await speak();
      if (t.openPanel().length) await player.close();
      t.is(S().coins, paid, 'coins after one more Talk');
    },
  })),
  {
    id: 'missions-sunstone-spares-friends', proves: ['missions-mirror-sunstone-friends'], from: { gear: { won: ['sunstone'] }, pup: { stage: 2 } },
    does: 'the daylight of a great blow burns a Husk nine metres off, and neither a settler nor an animal in its way',
    async play(_p, _s, t) {
      const e = t.foe('zombie', { still: true, hp: 9000, d: 9 }), spared = [t.foe('villager', { d: 6.5, side: 1.2, speed: 0 }), t.foe('pig', { d: 7, side: -1.2, speed: 0 }), t.foe('cow', { d: 8, speed: 0 })];
      const had = spared.map((m) => m.health);
      t.lookAt(t.chest(e)); await t.strike(1);
      t.ok(await t.soon(() => lost(e) > 0, 2), 'no daylight reached the Husk');
      await t.seconds(0.5);
      t.is(spared.map((m) => m.health), had, 'health of the settler, the pig and the cow');
    },
  },
  // ---- the end of the story
  {
    id: 'missions-treasure-left-open', proves: ['missions-giant-treasure-later', 'missions-ending-pad'], limit: 150,
    from: () => { const s = siteOf('giant'); return { ...WON, night: 6, at: { x: s.x, z: s.z + 1.4, y: s.floor + 15.2, yaw: 0 }, missions: { ...done(...FIVE), giant: giantTold({ open: true }) } }; },
    does: 'the treasure left in the giant\'s open crown is there nights later; taking it ends nothing, the light of the map carries the last piece home, the ring closes, the ending comes once, and whoever stays plays on',
    async play(player, _s, t) {
      if (!t.ok(await t.soon(() => run('giant')?.goal() === 'mission.giant.go.treasure', 8), `in the crown the line says ${run('giant')?.goal()}`)) return;
      await t.talk();
      if (!t.ok(await t.soon(() => told('giant').done, 3), `Talk by it ("${t.prompt()}") took nothing`)) return;
      await t.soon(() => !S().missionShot, 12); await t.seconds(6);
      t.ok(!S().endingPending, 'the ending came on the island, before the ring closed');
      if (t.hands.kind === 'keys') t.hands.key('KeyM'); else if (t.hands.kind === 'pad') t.hands.press('l2', 'down'); else await t.tap('[data-testid="map-open"]', 'the small map');
      if (!t.ok(await t.soon(() => S().showLandMap, 5), 'no map of the land')) return;
      await t.seconds(0.6);
      await t.tap('[data-testid="land-home"]', 'home'); await t.tap('[data-testid="land-go"]', 'Go by the light');
      if (!t.ok(await t.soon(() => S().missions?.mend?.ring?.giant === true, 80), 'the last piece never rose')) return;
      if (!t.ok(await t.soon(() => S().endingPending && t.byId('ending-screen'), 45), 'the ring is whole, and the game does not end')) return;
      await t.soon(() => document.querySelector('[data-testid="ending-choices"][data-awake]'), 20);
      await t.tap('[data-testid="ending-stay"]', 'the choice to stay');
      if (!t.ok(await t.soon(() => !S().endingPending, 5), 'the ending does not let them go')) return;
      await player.play();
      t.is([S().gameWon, told('giant').open, S().isAlive], [true, false, true], 'won, the crown open, alive');
      await t.seconds(9);
      t.ok(!S().endingPending, 'the ending came a second time');
      t.ok(await stirs(t) > 1, 'they cannot walk down');
    },
  },
];
