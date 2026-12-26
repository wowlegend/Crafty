// _trailer.mjs: the shots of the trailer (docs/HANDOVER.md, "The trailer"), beside those of the README (_shots.mjs, which says what a shot is). Most are play as the player
// sees it, from behind the hero, with the keys a player has; the rest are a camera sent through the land. `-tall` is the same for a phone held upright.

const TAU = Math.PI * 2;
const ease = (t) => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };
const lerp = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const inPlace = (p, [x, h, z]) => [p.x + Math.cos(p.yaw) * x + Math.sin(p.yaw) * z, p.y + h, p.z - Math.sin(p.yaw) * x + Math.cos(p.yaw) * z];

/** In the page: what every shot of play needs. Made once, kept on the window. */
const hands = (o) => (window.__H ??= (() => {
  const { S, store, use, clock } = o, keys = new Set(), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const H = {
    ms: 0, down: false, foes: [], did: 0,
    async load(more = {}) {
      const at = { world: '/src/ecs/world.ts', methods: '/src/GameMethods.ts', clock: '/src/game/worldClock.ts', view: '/src/fight/viewPick.ts', input: '/src/input/inputState.ts', ...more };
      const got = await Promise.all(Object.values(at).map(use));
      H.M = Object.fromEntries(Object.keys(at).map((k, i) => [k, got[i]]));
      H.M.view.setView('behind');
      return H.M;
    },
    clear() { for (const e of [...H.M.world.mobsQuery.entities]) if (!e.isNPC) H.M.world.ecs.remove(e); H.foes = []; },
    /** One who has played: strong enough to live through the scene, with every element. */
    hero({ weapon = 'Iron Sword', level = 9, health = 900, runes = {}, heart = 'beast' } = {}) {
      store.setState((s) => ({ ambientGroups: { place: () => null }, _spawnTime: 0, level, equipment: { ...s.equipment, weapon }, maxHealth: health, playerHealth: health, maxMana: 4000, mana: 4000, flasks: 3,
        runeBook: { ...s.runeBook, open: ['fire', 'frost', 'storm', 'void'], owned: Object.fromEntries(Object.values(runes).map((r) => [r, 3])), worn: runes, heart, owed: [], offer: null } }));
    },
    body: () => S().playerRigidBodyRef.current,
    at: () => H.body().translation(),
    put(x, z, y = null) { H.body().setTranslation({ x, y: y ?? (S().getMobGroundLevel(x, z) ?? 60) + 1.6, z }, true); H.body().setLinvel?.({ x: 0, y: 0, z: 0 }, true); },
    /** Stand there until the land about it is in. */
    async stand(x, z, y, steps = 200) {
      for (let i = 0; i < steps; i++) { const g = S().getMobGroundLevel(x, z); H.put(x, z, Number.isFinite(g) ? g + 1.6 : y); await clock.step(33); }
    },
    turn(yaw, pitch) { const c = S().gameCamera; c.rotation.order = 'YXZ'; c.rotation.set(pitch, yaw, 0); },
    /** Turn the view toward a point, as quickly as `quick` says, `up` radians over it; answers how far off it still is. */
    look(p, dt, quick = 4, up = 0, aside = 0) {
      const c = S().gameCamera, b = H.at(), dx = p.x - b.x, dz = p.z - b.z, off = wrap(Math.atan2(-dx, -dz) + aside - c.rotation.y), k = 1 - Math.exp(-quick * dt);
      c.rotation.y += off * k; c.rotation.x += (Math.atan2(p.y - b.y - 0.7, Math.hypot(dx, dz)) + up - c.rotation.x) * k;
      return Math.abs(off);
    },
    come(type, x, z, more = {}) {
      const id = S().spawnMob(x, z, type), e = [...H.M.world.mobsQuery.entities].find((m) => m.id === id);
      if (!e) return null;
      if (more.health) e.health = e.maxHealth = more.health;
      const b = H.at(); e.rotation = Math.atan2(b.x - x, b.z - z);
      H.foes.push([e, x, z]);
      return e;
    },
    hold() { for (const [m, x, z] of H.foes) { m.position.x = x; m.position.z = z; } },
    alive: () => H.foes.map(([e]) => e).filter((e) => e.health > 0 && !e.dying && !e.dyingUntil),
    near() { const b = H.at(); return H.alive().map((e) => ({ e, d: Math.hypot(e.position.x - b.x, e.position.z - b.z) })).sort((p, q) => p.d - q.d)[0] ?? null; },
    key(code, on) {
      if (on === keys.has(code)) return;
      if (on) keys.add(code); else keys.delete(code);
      document.body.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code, key: code === 'Space' ? ' ' : code.replace(/^(Key|Digit)/, '').toLowerCase(), bubbles: true }));
    },
    press() { if (!H.down) S().pressPrimary(0, 'mouse'); H.down = true; },
    lift() { if (H.down) S().releasePrimary('mouse'); H.down = false; },
    rest() { for (const k of [...keys]) H.key(k, false); H.lift(); },
    /** What the hands do and when: [ms, what] in order; a word of keys is held for `for` ms. */
    plays: [],
    play(ms) { while (H.plays[H.did]?.[0] <= ms) H.plays[H.did++][1](); },
    /** [from, to, code] as presses. */
    keysFor(list) { return list.flatMap(([a, b, code]) => [[a, () => H.key(code, true)], [b, () => H.key(code, false)]]); },
    blows(list) { return list.flatMap(([a, b]) => [[a, () => H.press()], [b, () => H.lift()]]); },
    script(...lists) { H.did = 0; H.plays = lists.flat().sort((p, q) => p[0] - q[0]); },
    /** The time since the last step, seconds. */
    dt(ms) { const d = Math.max(0, Math.min(100, ms - H.ms)) / 1000; H.ms = ms; return d; },
  };
  return H;
})());
/** `fn` as media.mjs sends it to the page, the hands with it. */
const now = (fn) => `(o) => (${String(fn)})(o, (${String(hands)})(o))`;
const later = (fn) => `async (o) => (${String(fn)})(o, (${String(hands)})(o))`;
const nothing = '() => {}';

/** Every element called down on a horde under the red moon: the hole that draws them in, the meteors on the heap, the frost, the storm. */
const skies = later(async ({ store }, H) => {
  await H.load({ moon: '/src/game/bloodMoon.ts' });
  H.clear();
  store.setState({ nightCount: H.M.moon.FIRST_BLOOD_NIGHT, hearthLit: true, hearthFlame: 1 });
  H.hero({ weapon: 'Worldbreaker', level: 12, runes: { great: 'weave-great', heavy: 'weave-heavy', spell: 'weave-spell' }, heart: 'prism' });
  await H.stand(-3, -25, 60, 30);
  H.turn(0.03, -0.05);
  for (const [type, x, z] of [['zombie', -3, -35], ['skeleton', -7, -36], ['duskhound', 1, -36.5], ['zombie', 0.4, -38], ['emberhusk', -5.4, -38], ['moss_brute', -2.5, -41], ['duskhound', -8, -40], ['zombie', 3, -40], ['skeleton', 1.5, -42.5], ['zombie', -6, -43], ['spider', -9.5, -43], ['zombie', -1, -44], ['duskhound', 4.5, -44], ['moss_brute', -8, -47], ['emberhusk', 2, -47], ['zombie', -4, -48]]) H.come(type, x, z, { health: type === 'moss_brute' ? 900 : 420 });
  H.script(H.keysFor([[500, 860, 'Digit4'], [3300, 3680, 'Digit1'], [6100, 6460, 'Digit3'], [8300, 8660, 'Digit2']]), H.keysFor([[9000, 9500, 'KeyW']]), H.blows([[9350, 10100]]));
});
const skied = now(({ ms }, H) => {
  const dt = H.dt(ms);
  if (ms < 1) { H.hold(); return; }
  H.play(ms);
  const all = H.alive().filter((e) => Math.hypot(e.position.x + 3, e.position.z + 25) < 26);
  if (all.length) { const n = all.length; H.look({ x: all.reduce((k, e) => k + e.position.x, 0) / n, y: all.reduce((k, e) => k + e.position.y, 0) / n + 0.6, z: all.reduce((k, e) => k + e.position.z, 0) / n }, dt, 2.5); }
});

/** The last island wakes in front of the hero, who stands on its beach. */
const beach = later(async ({ store, S, use, clock }, H) => {
  await H.load();
  const { missionRuns } = await use('/src/missions/live.ts');
  while (!missionRuns().giant?.site?.()) await clock.step(50);
  store.setState({ bossTier: 1, missions: { ...S().missions, ...Object.fromEntries(['bell', 'mirror', 'pup', 'tower', 'maps'].map((id) => [id, { ...S().missions?.[id], done: true }])), giant: { heard: true, seen: true, woke: true } } });
  const { x, z, floor } = missionRuns().giant.site();
  window.__isle = { x, y: floor, z, run: missionRuns().giant };
  H.put(x, z + 50, floor + 1.5);
  return null;
});
const ashore = later(async (o, H) => {
  const I = window.__isle;
  H.clear();
  H.hero({ weapon: 'Worldbreaker', level: 14, health: 3000 });
  await H.stand(I.x + 3, I.z + 47, I.y + 1.6, 120);
  H.turn(0.05, 0.02);
  H.script(H.keysFor([[3300, 4100, 'KeyS'], [5600, 7400, 'KeyW']]));
});
const wakes = later(async ({ store }, H) => {
  const { wakeFight } = await window.__film.tools.use('/src/missions/giant/brain.ts');
  store.setState({ giantFight: wakeFight(H.M.clock.worldNow(), 0, 0) });
});
const rising = now(({ ms }, H) => {
  const dt = H.dt(ms), I = window.__isle;
  if (ms < 1) return;
  H.play(ms);
  H.look({ x: I.x, y: I.y + 5 + 12 * Math.min(1, Math.max(0, (ms - 1200) / 3000)), z: I.z + 8 }, dt, 3);
});
/** In the middle of that fight: its claw comes down beside the hero and sticks, its eyes burn a line over the sand, the sky answers. */
const inFight = later(async ({ store }, H) => {
  const I = window.__isle, { wakeFight, begin } = await window.__film.tools.use('/src/missions/giant/brain.ts'), { BEAT, stormLen } = await window.__film.tools.use('/src/missions/giant/moves.ts');
  const t = H.M.clock.worldNow, home = { x: 0, z: 0, yaw: 0 }, now0 = t();
  store.setState({ giantFight: { ...wakeFight(now0 - 9000, 1, 2), act: 'stand', len: 0.35, from: now0 } });
  const go = (next) => () => { const f = store.getState().giantFight; if (f) store.setState({ giantFight: begin(f, next(), home, t()) }); };
  const me = () => { const b = H.at(); return { x: b.x - I.x, z: b.z - I.z }; };
  H.script(
    [[300, go(() => ({ act: 'slam', len: BEAT.slam.len, arm: 0, aim: me(), claw: 7 }))],
      [5300, go(() => { const m = me(); return { act: 'beam', len: BEAT.beam.len, spots: [{ x: m.x - 16, z: m.z + 2 }, { x: m.x + 15, z: m.z - 1 }] }; })],
      [9000, go(() => { const m = me(); return { act: 'storm', len: stormLen(12), spots: Array.from({ length: 12 }, (_, i) => ({ x: m.x + Math.cos(i * 2.4) * (3 + i * 0.8), z: m.z - 3 + Math.sin(i * 2.4) * (2 + i * 0.5) })) }; })]],
    H.keysFor([[950, 1250, 'KeyA'], [1000, 1200, 'ShiftLeft'], [2000, 2350, 'KeyW'], [6700, 7600, 'KeyS'], [7050, 7200, 'Space'], [10100, 12600, 'KeyD'], [10700, 10850, 'ShiftLeft'], [11800, 11950, 'ShiftLeft']]),
    H.blows([[2350, 2420], [2750, 2820], [3150, 3900]]));
});
const fought = now(({ ms }, H) => {
  const dt = H.dt(ms), I = window.__isle;
  if (ms < 1) return;
  H.play(ms);
  H.look({ x: I.x, y: I.y + 12, z: I.z + 14 }, dt, 3);
});

/** The Shadow Dragon at dusk, fought on the ground by one who knows it. */
const lair = later(async ({ store, clock }, H) => {
  await H.load({ bot: '/scripts/play/_bot.js', boss: '/src/game/bossCombat.ts', model: '/src/dragon/model.ts' });
  await H.M.model.loadDragonModel();
  H.clear();
  H.hero({ weapon: 'Stormcaller', level: 14, health: 2400 });
  store.setState({ hearthLit: true });
  await H.stand(-26, 52, 60, 60);
  const b = H.at();
  window.__craftyTest.call('spawnDragonAt', [b.x + 7, b.y + 9, b.z - 17], { phase: 1 });
  H.turn(-0.4, 0.05);
  for (let i = 0; i < 70; i++) await clock.step(33);
  H.bot = H.M.bot.makeBot({ skill: 'skilled', seed: 7, tune: { aimDeg: 1, turn: 260, cast: 0.6, great: 0.5, roam: 0.8, heavy: 0.6, dodge: 0.7 } });
});
const duelled = now(({ ms }, H) => { const dt = H.dt(ms); if (ms >= 1) H.bot.tick(performance.now(), dt); });

/** The Isleback over the village: the hero at the fire looks up. */
const under = later(async ({ store, use }, H) => {
  await H.load();
  window.__whale = (await use('/src/world/isleback.ts')).islebackLive;
  H.clear();
  store.setState({ hearthLit: true, hearthFlame: 1 });
  await H.stand(-4.5, 13, 60, 30);
  H.turn(0.12, 0.16);
});
const passing = now(({ ms, t }, H) => { H.dt(ms); window.__whale.clock = 360 - 34 + t * 34; H.turn(0.12 - t * 0.1, 0.2 + t * 0.62); });

/** A day in the village, dawn to midnight, from the path. */
const aDay = now(({ L, t }, H) => { H.dt(0); L.setCycle(0.985 + (t * 0.76)); });
const village = later(async ({ store }, H) => { await H.load(); H.clear(); store.setState({ hearthLit: true, hearthFlame: 1 }); });

/** Inside the Upside-Down Tower: the great glass is struck, and what was the ceiling is the floor. */
const attic = later(async ({ use, clock }, H) => {
  await H.load();
  const { missionRuns } = await use('/src/missions/live.ts');
  while (!missionRuns().tower?.site?.()) await clock.step(50);
  const run = window.__tower = missionRuns().tower, w = run.world({ x: 0, h: 1.2, z: 3.4 });
  H.put(w.x, w.z, w.y + 1);
  return null;
});
const inside = later(async ({ clock }, H) => {
  H.clear();
  H.hero({ level: 6 });
  const w = window.__tower.world({ x: 0, h: 0.2, z: 3.6 }), g = window.__tower.world({ x: 0, h: 3, z: 0 });
  for (let i = 0; i < 160; i++) { H.put(w.x, w.z, w.y + 1.2); await clock.step(33); }
  H.glass = g;
  H.turn(Math.atan2(w.x - g.x, w.z - g.z), 0.2);
  H.script(H.blows([[900, 960]]), [[1000, () => window.__film.act('missions.tower.turn', { from: 'up' })]]);
  window.__film.act = (await window.__film.tools.use('/src/net/role.ts')).act;
});
const turned = now(({ ms }, H) => { H.dt(ms); if (ms >= 1) H.play(ms); });

/** The rainbow near home, ridden from its foot. */
const bow = later(async ({ store, clock, use }, H) => {
  await H.load();
  while (!H.M.methods.GameMethods.mission?.secrets?.bow) await clock.step(50);
  store.setState({ gameTime: 1200 * 1.28, isDay: true });
  const b = H.M.methods.GameMethods.mission.secrets.bow;
  let q = null;
  for (let i = 0; i < 400 && !q; i++) { await clock.step(50); q = b.near().find((x) => x.key.endsWith('home')); }
  if (!q) throw new Error('no rainbow stands');
  window.__bow = { q, b };
  H.put(q.a.x, q.a.z, q.a.y + 1.6);
  return null;
});
const afoot = later(async ({ clock }, H) => {
  const { q } = window.__bow, d = Math.hypot(q.b.x - q.a.x, q.b.z - q.a.z), ux = (q.b.x - q.a.x) / d, uz = (q.b.z - q.a.z) / d;
  H.clear();
  H.hero({ level: 6 });
  await H.stand(q.a.x - ux * 13, q.a.z - uz * 13, q.a.y + 2, 120);
  H.turn(Math.atan2(-ux, -uz), 0.12);
  H.way = Math.atan2(-ux, -uz);
  H.script(H.keysFor([[200, 2600, 'KeyW']]));
  void clock;
});
const ridden = now(({ ms, S }, H) => {
  const dt = H.dt(ms);
  if (ms < 1) return;
  H.play(ms);
  const c = S().gameCamera, u = window.__bow.b.riding();
  c.rotation.x += ((u < 0 ? 0.12 : 0.34 - u * 0.9) - c.rotation.x) * Math.min(1, dt * 1.5);
});

/** The Ember Kite off the hill in the sky, over the wild lands. */
const kite = (from, yaw, pitch) => `async (o) => (${String(async ({ store }, H, [x, y, z], yaw0, pitch0) => {
  await H.load();
  H.hero({ level: 8 });
  store.setState((s) => ({ travelGear: { ...s.travelGear, kite: true, hook: true } }));
  H.kite = { x, y, z, yaw: yaw0, pitch: pitch0 };
  H.put(x, z, y);
  return null;
})})(o, (${String(hands)})(o), ${JSON.stringify(from)}, ${yaw}, ${pitch})`;
const aloft = later(async ({ clock }, H) => {
  H.clear();
  const K = H.kite;
  for (let i = 0; i < 30; i++) { H.put(K.x, K.z, K.y); await clock.step(33); }
  H.turn(K.yaw, K.pitch);
  H.key('Space', true); await clock.step(33); H.key('Space', false);
  for (let i = 0; i < 25; i++) { H.turn(K.yaw, K.pitch); await clock.step(33); }
});
const gliding = now(({ ms, t }, H) => { H.dt(ms); const K = H.kite; H.turn(K.yaw + 0.25 * Math.sin(t * 5), K.pitch + 0.1 * Math.sin(t * 6.3)); });

const both = (name, shot, tall = {}) => ({ [name]: { size: [1280, 720], begin: nothing, ...shot }, [`${name}-tall`]: { size: [720, 1280], begin: nothing, ...shot, ...tall } });
/** A camera from one place to the next. */
const drift = (from, to) => (t) => ({ eye: lerp(from.eye, to.eye, ease(t)), look: lerp(from.look, to.look, ease(t)), fov: from.fov ?? 60 });

export const TRAILER = {
  ...both('t-skies', { at: 0.7, weather: 'clear', seconds: 11, ready: skies, each: skied, wait: 5000 }),
  ...both('t-rise', { at: 0.1, weather: 'fair', seconds: 8, where: beach, ready: ashore, begin: wakes, each: rising, wait: 3000 }),
  ...both('t-giant', { at: 0.44, weather: 'fair', seconds: 13, where: beach, ready: ashore, begin: inFight, each: fought, wait: 3000 }),
  ...both('t-dragon', { at: 0.5, weather: 'fair', seconds: 18, ready: lair, each: duelled, wait: 3000 }),
  ...both('t-whale', { at: 0.3, weather: 'fair', seconds: 9, ready: under, each: passing, wait: 4000 }),
  ...both('t-day', { at: null, weather: 'fair', seconds: 7, ready: village, each: aDay, camera: (t) => ({ eye: [-9.5 + t * 2, 11, 62 - t * 5], look: [-5.5, 50.4, 0], fov: 62 }) }, { camera: (t) => ({ eye: [-9.5 + t * 2, 11, 60 - t * 5], look: [-5.5, 52, 0], fov: 74 }) }),
  ...both('t-tower', { at: 0.2, weather: 'clear', seconds: 6, where: attic, ready: inside, each: turned, wait: 5000 }),
  ...both('t-bow', { at: null, seconds: 12, where: bow, ready: afoot, each: ridden, wait: 4000 }),
  ...both('t-kite', { at: 0.44, weather: 'fair', seconds: 7, where: kite([-30, 130, 150], 0.1, -0.12), ready: aloft, each: gliding, wait: 4000 }),
  ...both('t-storm', { at: 0.47, weather: 'fair', seconds: 5, camera: drift({ eye: [2322, 30, 770], look: [2365, 34, 1043] }, { eye: [2334, 24, 840], look: [2365, 40, 1043] }) }),
  ...both('t-vista', { at: 0.02, weather: 'fair', seconds: 5, camera: drift({ eye: [372, 14, 2110], look: [-568, 150, 712] }, { eye: [340, 40, 2050], look: [-568, 130, 712] }) }),
};
void TAU; void inPlace;
