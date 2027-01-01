// _trailer.mjs: the shots of the trailer, beside those of the README (_shots.mjs, which says what a shot is). Most are play as the player
// sees it, from behind the hero, with the keys a player has; the rest are a camera sent through the land. `-tall` is the same for a phone held upright.

const ease = (t) => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };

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
    /** However near they are, the view keeps the land in it. */
    level(least) { const c = S().gameCamera; c.rotation.x = Math.max(least, c.rotation.x); },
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
  H.hero({ weapon: 'Worldbreaker', level: 12, heart: 'prism' });
  await H.stand(-3, -25, 60, 30);
  H.turn(0.03, 0.02);
  for (let i = 0; i < 24; i++) { // ranks, so that a spell takes many
    const row = Math.floor(i / 6), type = ['zombie', 'skeleton', 'zombie', 'duskhound', 'moss_brute', 'spider'][(i * 5 + row) % 6];
    H.come(type, -3 + (i % 6 - 2.5) * 2.3 + (row % 2), -35.5 - row * 3.2, { health: type === 'moss_brute' ? 1500 : 760 });
  }
  H.script(H.keysFor([[350, 760, 'Digit4'], [2500, 2900, 'Digit1'], [4700, 5080, 'Digit3']]), H.keysFor([[6000, 6500, 'KeyW']]), H.blows([[6300, 7150]]));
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
  store.setState({ giantFight: { ...wakeFight(now0 - 9000, 0, 2), act: 'stand', len: 0.35, from: now0 } });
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

/** It comes together out of fire before the hero, breathes, and falls in its own fire. */
const field = later(async ({ store }, H) => {
  await H.load({ bot: '/scripts/play/_bot.js', boss: '/src/game/bossCombat.ts', model: '/src/dragon/model.ts' });
  await H.M.model.loadDragonModel();
  H.clear();
  H.hero({ weapon: 'Stormcaller', level: 14, health: 2400 });
  store.setState({ hearthLit: true, hearthFlame: 1 });
  await H.stand(-26, 52, 60, 60);
  H.turn(-0.4, 0.05);
  H.bot = H.M.bot.makeBot({ skill: 'skilled', seed: 7, tune: { aimDeg: 1, turn: 260, cast: 0.5, great: 0.6, roam: 0.4, heavy: 0.6, dodge: 0.9 } });
});
const lands = now((o, H) => {
  const b = H.at(), rec = H.M.boss.bossCombat;
  H.den = [b.x + 5, (o.S().getMobGroundLevel(b.x + 5, b.z - 12) ?? b.y - 1.6) + 0.8, b.z - 12];
  window.__craftyTest.call('spawnDragonAt', H.den, { phase: 2 });
  Object.assign(rec, { stance: 'ground', stanceUntil: Infinity, nextAt: H.M.clock.worldNow() + 2300, cooldowns: Object.fromEntries(['charge', 'summon', 'lava', 'tailSweep', 'roar', 'bite'].map((k) => [k, Infinity])) });
  window.__film.told = () => JSON.stringify({ felled: H.felled, left: o.S().bossHealth, active: o.S().bossActive });
});
const fellIt = now(({ ms, S, store }, H) => {
  const dt = H.dt(ms);
  if (ms < 1) return;
  const at = H.M.boss.bossCombat.position, there = Number.isFinite(at?.x) && S().bossActive ? at : { x: H.den[0], y: H.den[1], z: H.den[2] };
  if (S().bossActive) H.last = { x: there.x, y: there.y + 1.5, z: there.z };
  if (ms > 1100 && !H.roared) { H.roared = true; S().playSpatialSound?.('roar', H.den, 1, 90); S().triggerCameraShake?.(0.8); }
  // Its breath is seen from the side it does not reach.
  if (ms < 6000) { H.look(H.last, dt, 3, 0.05); H.key('KeyA', ms > 2500 && ms < 4300); H.key('KeyS', ms > 2300 && ms < 3000); return; }
  if (S().bossActive && S().bossHealth > 0) {
    if (ms > 12500 && S().bossHealth > 2) store.setState({ bossHealth: 2 }); // the next blow ends it
    if (ms > 14500) S().damageBoss?.(4000);
    H.bot.tick(performance.now(), dt);
    return;
  }
  if (!H.felled) { H.felled = ms; H.rest(); H.bot.release(); }
  H.look(H.last, dt, 2.5, 0.06);
  if (ms > H.felled + 4200) window.__film.over = true;
});

/** The Isleback, by a clock of the film's own. */
const under = later(async ({ store, use }, H) => {
  await H.load();
  window.__whale = (await use('/src/world/isleback.ts')).islebackLive;
  H.clear();
  store.setState({ hearthLit: true, hearthFlame: 1 });
});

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

/** The player as the dragon: a Heart of the game's own, awake as the film begins. `from` is where, `horde` who is below. */
const asDragon = later(async ({ store, clock }, H) => {
  await H.load({ model: '/src/dragon/model.ts', moon: '/src/game/bloodMoon.ts' });
  await H.M.model.loadDragonModel();
  H.clear();
  H.hero({ level: 14, health: 3000, heart: 'dragon' });
  const A = window.__air;
  store.setState({ hearthLit: true, hearthFlame: 1, ...(A.moon && { nightCount: H.M.moon.FIRST_BLOOD_NIGHT }) });
  if (A.y === undefined) await H.stand(A.x, A.z, 60, 40);
  else for (let i = 0; i < 60; i++) { H.put(A.x, A.z, A.y); await clock.step(33); }
  H.turn(A.yaw, A.pitch);
  if (A.moon) for (let i = 0; i < 26; i++) { // in ranks, the great ones among them
    const row = Math.floor(i / 6), type = ['zombie', 'skeleton', 'duskhound', 'zombie', 'moss_brute', 'spider', 'zombie'][i % 7];
    H.come(type, A.x + (i % 6 - 2.5) * 3 + (row % 2) * 1.4, A.z - 30 - row * 4.4, { health: type === 'moss_brute' ? 620 : 300 });
  }
});
const setAir = (air) => `async ({ store }) => { window.__air = ${JSON.stringify(air)}; const A = window.__air; store.getState().playerRigidBodyRef.current.setTranslation({ x: A.x, y: A.y ?? 62, z: A.z }, true); return null; }`;
const spreads = later(async (o, H) => {
  const A = window.__air;
  if (A.y !== undefined) H.put(A.x, A.z, A.y);
  H.M.methods.GameMethods.powers.wake('dragon', 30000);
  H.script(H.keysFor(A.keys), H.blows(A.blows ?? []));
});
const flown = now(({ ms }, H) => {
  const dt = H.dt(ms), A = window.__air;
  if (ms < 1) { H.hold(); if (A.y !== undefined) H.put(A.x, A.z, A.y); return; }
  H.play(ms);
  const all = H.alive();
  if (A.moon && all.length) { const n = all.length; H.look({ x: all.reduce((k, e) => k + e.position.x, 0) / n, y: all[0].position.y + 1.5, z: all.reduce((k, e) => k + e.position.z, 0) / n }, dt, 1.6); H.level(-0.26); }
  else H.turn(A.yaw + A.sway * Math.sin(ms / 1900), A.pitch + 0.05 * Math.sin(ms / 1300));
});

/** The other Heart: the hero as tall as the trees, and what stood round them. */
const crowd = later(async ({ store }, H) => {
  await H.load();
  H.clear();
  H.hero({ weapon: 'Iron Sword', level: 14, health: 3000, heart: 'giant' });
  store.setState({ hearthLit: true });
  await H.stand(-26, 44, 60, 40);
  H.turn(-0.46, -0.06);
  for (const [type, x, z] of [['zombie', -23, 38], ['skeleton', -25.5, 36.5], ['zombie', -20.5, 37], ['moss_brute', -21.5, 32.5], ['zombie', -26.5, 33], ['duskhound', -18.5, 34], ['skeleton', -23.5, 31], ['zombie', -18, 30.5], ['zombie', -20.5, 28], ['moss_brute', -16, 28], ['duskhound', -25, 28.5], ['skeleton', -17.5, 25.5]]) H.come(type, x, z, { health: type === 'moss_brute' ? 700 : 260 });
});
const grows = later(async (o, H) => {
  H.script([[250, () => H.M.methods.GameMethods.powers.wake('giant', 20000)]], H.blows([[1500, 2350], [2900, 2980], [3300, 3380], [3800, 4700]]), H.keysFor([[900, 1500, 'KeyW'], [2500, 3300, 'KeyW']]));
});
const grown = now(({ ms }, H) => {
  const dt = H.dt(ms);
  if (ms < 1) { H.hold(); return; }
  H.play(ms);
  const n = H.near();
  if (n) H.look({ x: n.e.position.x, y: n.e.position.y + 0.4, z: n.e.position.z }, dt, 2, -0.04);
  H.level(-0.3);
});

/** The Isleback comes over the village from the mountain. */
const over = now(({ ms, t }, H) => { H.dt(ms); window.__whale.clock = 360 - 44 + t * 32; });

/** The last piece of the mountain's crown, its summit, falls home and strikes five seconds in (world/crownFall.ts); the end card stands on what comes after. */
const crown = later(async ({ use }, H) => {
  await H.load();
  const { crownLive } = await use('/src/world/crown.ts');
  (await use('/src/world/isleback.ts')).islebackLive.clock = 440; // the beast is elsewhere
  window.__crown = 5 / 6;
  Object.defineProperty(crownLive, 'mended', { configurable: true, get: () => window.__crown, set() {} }); // the ring at the fire is whole in no world this young
});
const crowning = now(({ ms, L }, H) => { H.dt(ms); L.clearHostiles({ radius: 400 }); window.__crown = Math.min(1, 5 / 6 + ms / 2400); });

/** Up the lane, through the gate and to the fire, at a run. */
const lane = later(async ({ store, clock, use }, H) => {
  await H.load();
  H.clear();
  H.hero({ level: 5 });
  store.setState({ hearthLit: true, hearthFlame: 1 });
  (await use('/src/world/isleback.ts')).islebackLive.clock = 440;
  H.put(8, 35);
  H.turn(0.36, 0.02);
  H.way = [[5, 30], [2.7, 25], [2, 20.4], [1.1, 16.6], [0.5, 12.6], [0.5, 8], [0.5, 2]];
  for (let i = 0; i < 30; i++) await clock.step(33);
});
const homeward = now(({ ms }, H) => {
  const dt = H.dt(ms), b = H.at();
  if (ms < 1) return;
  while (H.way.length > 1 && b.z < H.way[0][1] + 0.6) H.way.shift();
  H.look({ x: H.way[0][0], y: b.y + 1.6, z: H.way[0][1] }, dt, 3.5);
  H.key('KeyW', ms > 100);
});

/** Pictures for a cover, many a film: `angles` in turn, HOLD ms each, the wings spread in its first half and beating in its second. An angle is from where
 *  (`eye`) to where (`look`) with the player's dragon `wing: [ahead, to the right, up, turned]` of the camera, or (`isle`) from beside the hero to the giant. */
const HOLD = 1400;
const angles = (list) => ({ seconds: list.length * HOLD / 1000, keep: list.flatMap((_, i) => [[(i + 0.34) * HOLD / 1000, (i + 0.49) * HOLD / 1000], [(i + 0.74) * HOLD / 1000, (i + 0.98) * HOLD / 1000]]) });
const posing = (list) => `(o) => { window.__angles = ${JSON.stringify(list)}; return (${now(({ ms, store }, H) => {
  H.dt(ms);
  const all = window.__angles, half = ms % 1400 / 1400, a = all[Math.min(all.length - 1, Math.floor(ms / 1400))], K = window.__cover;
  if (!K) return;
  K.whale.clock = 440; // the Isleback is elsewhere
  let { eye, look } = a;
  if (a.isle) { const I = window.__isle, b = H.at(); eye = [b.x + a.isle[0][0], b.y + a.isle[0][1], b.z + a.isle[0][2]]; look = [I.x + a.isle[1][0], I.y + a.isle[1][1], I.z + a.isle[1][2]]; }
  window.__film.L.pose({ position: eye, lookAt: look, fov: a.fov });
  store.setState({ missionShot: { at: 0, hero: !!a.isle, cuts: [{ from: { x: eye[0], y: eye[1], z: eye[2] }, look: { x: look[0], y: look[1], z: look[2] }, ms: 1e11 }] } });
  if (a.isle) { const t = H.M.clock.worldNow(), f = store.getState().giantFight; if (f) store.setState({ giantFight: a.roars ? { ...f, act: 'rise', from: t - a.roars - (half * 300) } : { ...f, act: 'stand', len: 99, crystal: 1, from: t - 500 } }); return; }
  const d = [0, 1, 2].map((i) => look[i] - eye[i]), n = Math.hypot(...d), f = d.map((v) => v / n), m = Math.hypot(f[0], f[2]), r = [-f[2] / m, 0, f[0] / m], u = [-f[0] * f[1] / m, m, -f[2] * f[1] / m];
  const g = K.dragon ??= window.__film.L.three().scene.getObjectByName('worn-dragon');
  const [ahead, side, up, turn, roll = 0, pitch = 0] = a.wing ?? [0, 0, -400, 0];
  H.put(eye[0] + f[0] * ahead + r[0] * side + u[0] * up, eye[2] + f[2] * ahead + r[2] * side + u[2] * up, eye[1] + f[1] * ahead + u[1] * up);
  if (g && !g.turned) { const set = g.rotation.set.bind(g.rotation); g.turned = true; g.rotation.set = (x, y, z, order) => set(window.__wing[2], y + window.__wing[0], window.__wing[1], order); }
  window.__wing = [turn, roll, pitch];
  const go = Math.atan2(-f[0], -f[2]);
  Object.assign(K.form, { vx: -Math.sin(go) * 14, vz: -Math.cos(go) * 14, vy: half < 0.5 ? -2.2 : 0 });
})})(o); }`;
const covered = later(async ({ use, store }, H) => {
  await H.load();
  const [isle, { form }] = await Promise.all(['/src/world/isleback.ts', '/src/powers/form.ts'].map(use));
  window.__cover = { whale: isle.islebackLive, form };
  store.setState({ hearthLit: true, hearthFlame: 1 });
});
const fresh = (where) => `async (o) => { window.__film.L.clear(); o.store.setState({ missionShot: null }); window.__cover = null; return (${where})(o); }`;
const both2 = (a, b) => `async (o) => { await (${a})(o); await (${b})(o); }`;

/** Friends round one fire in the dark (src/vigil/): `H.vigil` sets how far the fire has grown and what lies about, and stands three friends there, each at a
 *  thing of their own; `H.friends` moves them and lets them strike. */
const together = `async (o, H) => {
  const { S, store, use, clock } = o;
  await H.load({ v: '/src/game/vigil.ts', session: '/src/net/session.ts', eyes: '/src/net/ui/Friends.tsx', carry: '/src/net/carry.ts', players: '/src/net/players.ts' });
  while (!H.M.methods.GameMethods.vigil) await clock.step(50);
  H.clear();
  store.setState({ hearthLit: true, hearthFlame: 1, withFriends: true, missionCard: null });
  if (!H.M.session.currentPlay()) await H.M.session.openWorld();
  H.vigil = (more, loads = []) => { let v = { ...H.M.v.FRESH, ...more }; for (const [kind, x, z, by = null] of loads) { v = H.M.v.lays(v, kind, { x, y: (S().getMobGroundLevel(x, z) ?? 52) + 0.35, z }); if (by !== null) v = H.M.v.takes(v, v.next - 1, by); } store.setState({ vigil: v }); };
  const height = (x, z) => S().getMobGroundLevel(x, z) + H.M.eyes.EYE_OVER_FEET_M;
  H.mates = (list) => {
    H.crew = list.map(([hero, x, z, weapon, load], i) => ({ id: 1 + i, self: false, name: [[2, 1], [13, 4], [20, 7]][i], colour: [2, 5, 4][i], x, y: height(x, z), z, yaw: 0, pitch: 0, alive: true, grounded: true, dodging: false, gliding: false, held: false, away: false, beast: null, hero, weapon, level: 7,
      health: 1, spell: null, swingAt: 0, swingStep: 0, heavy: false, castAt: 0, hurtAt: 0, emote: null, deck: null, seen: true, track: [], slip: { x: 0, y: 0, z: 0 }, ahead: Infinity, behind: 0, swings: null, casts: null, hurts: null, emoteAt: -Infinity, pointAt: -Infinity, load, next: 0 }));
    H.M.session.currentPlay().friends.splice(0, 9, ...H.crew);
    H.M.players.setFriends(H.crew);
    H.M.session.useCoop.setState((c) => ({ version: c.version + 1 }));
  };
  /** Toward \`p\` at a run, no nearer than \`near\`. */
  H.goes = (f, p, dt, near = 2) => {
    const dx = p.x - f.x, dz = p.z - f.z, d = Math.hypot(dx, dz);
    f.yaw = Math.atan2(-dx, -dz);
    if (d > near) { const m = Math.min(d - near, 5.4 * dt); f.x += dx / d * m; f.z += dz / d * m; }
    f.y = height(f.x, f.z);
    return d;
  };
  H.fights = (dt) => { for (const f of H.crew) { const m = H.alive().sort((a, b) => Math.hypot(a.position.x - f.x, a.position.z - f.z) - Math.hypot(b.position.x - f.x, b.position.z - f.z))[0]; if (!m) continue; const d = H.goes(f, m.position, dt, 2.1), t = performance.now();
    if (d < 3 && t > f.next) { f.next = t + 520; f.swingAt = t; f.swingStep = f.swingStep % 3 + 1; H.M.methods.GameMethods.damageMob(m.id, 60, 'physical', 'player'); } } };
}`;
const joined = (fn) => later(`async (o, H) => { await (${together})(o, H); await (${String(fn)})(o, H); }`);
/** By day: logs come in from three sides, the hero's is thrown, and at that the fire grows and the dark goes back. */
const feeding = joined(async (o, H) => {
  H.hero({ weapon: 'Iron Sword', level: 6 });
  await H.stand(5.5, 21, 54, 60);
  H.turn(0.2, -0.02);
  H.vigil({ held: 2, step: 1, fed: 1 }, [['log', 5.5, 21, 0], ['horn', -9, 9, 1], ['log', 12, 12]]);
  H.mates([[1, -12, 13, 'Galewing Knives'], [2, 13, 14, null], [0, -4, -14, 'Iron Sword']]);
  H.script(H.keysFor([[200, 1900, 'KeyW']]), H.blows([[2500, 2580]]));
});
const fed = now(({ ms, S }, H) => {
  const dt = H.dt(ms);
  if (ms < 1) return;
  H.play(ms);
  H.look({ x: 0.5, y: ms > 3600 ? 56 : 53.6, z: -3.9 }, dt, ms > 3600 ? 1.4 : 5, 0.02);
  const [a, b, c] = H.crew;
  if (H.goes(a, { x: 0.5, z: -3.9 }, dt, 2.7) < 2.8 && !H.gave) { H.gave = true; H.vigil({ ...S().vigil, fed: 3 }, S().vigil.loads.filter((l) => l.by === 0).map((l) => [l.kind, l.x, l.z, 0])); }
  H.goes(b, { x: 12, z: 12 }, dt, 1.4); H.goes(c, { x: -2, z: -7 }, dt, 1.6);
});
/** By night: they come out of the dark, and the four stand before the fire. */
const holding = joined(async ({ store }, H) => {
  H.hero({ weapon: 'Worldbreaker', level: 9, health: 2600 });
  await H.stand(-2.5, 11, 54, 60);
  H.turn(Math.PI + 0.1, 0.03);
  H.vigil({ held: 6, step: 0 }, [['log', -2.5, 11, 0]]);
  H.mates([[1, -7, 9, 'Galewing Knives'], [2, 3.5, 9, null], [0, 1.2, 12, 'Iron Sword']]);
  for (const [type, x, z, health] of [['zombie', -3, 25, 160], ['zombie', -5.4, 26, 160], ['skeleton', -0.6, 27, 160], ['duskhound', 3, 26, 200], ['moss_brute', -8, 30, 700], ['zombie', 2, 31, 200], ['duskhound', -11, 28, 200], ['skeleton', 5, 33, 200], ['zombie', -4, 34, 200], ['emberhusk', 0, 37, 420], ['zombie', -7, 38, 200], ['spider', 7, 30, 200]]) H.come(type, x, z, { health });
  H.script(H.blows([[1500, 1580], [2700, 2780], [3150, 3230], [3600, 4350], [5200, 5280], [5650, 5730], [6100, 6850], [7600, 7680], [8000, 8750]]), H.keysFor([[2100, 2600, 'KeyW'], [4600, 5200, 'KeyW'], [7000, 7100, 'ShiftLeft']]));
});
const held = now(({ ms }, H) => {
  const dt = H.dt(ms);
  if (ms < 1) { H.hold(); return; }
  H.play(ms);
  const n = H.near();
  if (n) H.look({ x: n.e.position.x, y: n.e.position.y + 1, z: n.e.position.z }, dt, 5);
  H.fights(dt);
});
/** From over the village: what the fire has eaten, ring by ring, is the land that is theirs. */
const ringed = joined(async (o, H) => { H.vigil({ held: 0, step: 0 }); H.mates([]); });
const opens = now(({ ms, store, S }, H) => {
  const step = ms < 1200 ? 0 : ms < 3000 ? 2 : ms < 4800 ? 4 : ms < 6600 ? 5 : 6;
  if (S().vigil.step !== step) store.setState({ vigil: { ...S().vigil, step } });
});

/** By night the fire burns down, quarter by quarter, and the dark comes in. */
const starved = joined(async (o, H) => { H.vigil({ held: 4, step: 1 }); H.mates([]); });
const sinks = now(({ ms, store, S }) => {
  const left = ms < 1500 ? 1 : ms < 3000 ? 0.75 : ms < 4500 ? 0.5 : 0.25;
  if (S().hearthFlame !== left) store.setState({ hearthFlame: left });
});
/** A friend on the shoulders, thrown into the middle of them. */
const lifted = joined(async ({ store }, H) => {
  H.hero({ weapon: 'Iron Sword', level: 9, health: 2600 });
  await H.stand(-2.5, 9, 54, 60);
  H.turn(Math.PI + 0.05, 0.03);
  H.vigil({ held: 6, step: 1 });
  H.mates([[1, -2.5, 8, 'Galewing Knives'], [2, 3.5, 9, null]]);
  store.setState({ carries: { [H.M.players.me().id]: 1 } });
  for (const [type, x, z] of [['zombie', -3, 27], ['zombie', -5, 28], ['skeleton', -1, 28], ['zombie', -2, 30], ['duskhound', -4, 31], ['skeleton', 0, 31]]) H.come(type, x, z, { health: 160 });
  H.script(H.keysFor([[1200, 1900, 'KeyW'], [4400, 5600, 'KeyW']]), H.blows([[5700, 5780], [6200, 6280], [6700, 7400]]));
});
const thrownIn = now(({ ms, S, store }, H) => {
  const dt = H.dt(ms), [a, b] = H.crew;
  if (ms < 1) { H.hold(); H.toss = H.down = null; return; }
  H.play(ms);
  const foes = H.alive(), n = foes.length || 1, mid = { x: foes.reduce((s, e) => s + e.position.x, 0) / n, z: foes.reduce((s, e) => s + e.position.z, 0) / n };
  if (ms > 2300 && !H.toss) { H.toss = { at: ms, x: a.x, y: a.y, z: a.z, to: { ...mid } }; store.setState({ carries: null }); S().playSpatialSound?.('hurl', [a.x, a.y, a.z], 0.9, 40); }
  const u = H.toss ? (ms - H.toss.at) / 850 : -1;
  if (u >= 0 && u < 1) {
    const { x, y, z, to } = H.toss;
    Object.assign(a, { x: x + (to.x - x) * u, y: y + 13 * u * (1 - u) - 1.1 * u, z: z + (to.z - z) * u, grounded: false, yaw: Math.atan2(-(to.x - x), -(to.z - z)) });
  } else if (u >= 1) {
    if (!H.down) {
      H.down = true; a.grounded = true;
      for (const e of foes) if (Math.hypot(e.position.x - a.x, e.position.z - a.z) < 5) H.M.methods.GameMethods.damageMob(e.id, 150, 'physical', 'player');
      S().playSpatialSound?.('slam', [a.x, a.y, a.z], 0.8, 60); S().triggerGPUSparks?.({ x: a.x, y: a.y - 1.4, z: a.z }, '#FFD98A', 60, 'arcane'); S().triggerCameraShake?.(1.1);
    }
    H.fights(dt);
  }
  const near = H.near();
  // Whom the hero looks at is what the picture shows: them all, then the friend in the air, then the nearest.
  const eye = u < 0 ? { ...mid, y: a.y - 1.2 } : u < 1.4 ? a : near && { x: near.e.position.x, y: near.e.position.y + 1.2, z: near.e.position.z };
  if (eye) H.look(eye, dt, u >= 0 && u < 1.4 ? 9 : 4);
  if (u < 1) H.goes(b, { x: -8, z: 14 }, dt, 1);
});

const wakesWings = later(async (o, H) => { H.M.methods.GameMethods.powers.wake('dragon', 60000); });
const DAWN = (x, o = {}) => ({ eye: [-12, 68, 70], look: [x, 65, -20], fov: 58, ...o });
const COVERS = {
  valley: [ // the ring of the dragon's waking still shows in the first
    { ...DAWN(-8), wing: [8, -2.8, 0.9, -2.1, -0.3] }, { ...DAWN(4), wing: [9, 3.2, 0.9, 2.2, 0.15] }, { ...DAWN(4), wing: [8, 2.9, 0.8, 2.35, 0.22] }, { ...DAWN(2, { eye: [-10, 64, 62], look: [2, 64, -20] }), wing: [8, 2.8, 0.9, 2.1, 0.3] },
  ],
  giant: [
    { isle: [[-1.5, -0.5, 3.4], [0, 18, 8]], fov: 74, roars: 6150 }, { isle: [[-2, -0.3, 5], [0, 17, 8]], fov: 70, roars: 6150 }, { isle: [[2, -0.3, 5], [0, 17, 8]], fov: 70, roars: 6150 }, { isle: [[-1.6, 0.4, 5.5], [1, 13, 8]], fov: 55, roars: 5000 },
  ],
};

const both = (name, shot, tall = {}) => ({ [name]: { size: [1280, 720], begin: nothing, ...shot }, [`${name}-tall`]: { size: [720, 1280], begin: nothing, ...shot, ...tall } });

const AIR = {
  burn: { x: -3, z: -6, yaw: 0.03, pitch: -0.1, moon: true, keys: [[0, 200, 'Space']], blows: [[1100, 5600]] },
  soar: { x: 355, y: 196, z: 2080, yaw: 0.593, pitch: -0.1, sway: 0.16, keys: [[0, 9000, 'KeyW']] },
  home: { x: -14, y: 74, z: 104, yaw: -0.1, pitch: -0.12, sway: 0.1, keys: [[0, 9000, 'KeyW']] },
};
const flies = (air, o) => ({ where: setAir(AIR[air]), ready: asDragon, begin: spreads, each: flown, wait: 5000, ...o });

export const TRAILER = {
  ...both('t-skies', { at: 0.7, weather: 'clear', seconds: 5.8, keep: [[0.3, 5.8]], ready: skies, each: skied, wait: 5000 }, { keep: [[0.2, 1.8], [3.9, 5.5]] }),
  ...both('t-rise', { at: 0.1, weather: 'fair', seconds: 6.5, keep: [[0.4, 6]], where: beach, ready: ashore, begin: wakes, each: rising, wait: 3000 }),
  ...both('t-giant', { at: 0.44, weather: 'fair', seconds: 13, keep: [[0, 3], [6, 8.3], [9.3, 13]], where: beach, ready: ashore, begin: inFight, each: fought, wait: 3000 }, { keep: [[0.4, 2.4], [6.2, 8.2], [10.1, 12.2]] }),
  ...both('t-dragon', { at: 0.5, weather: 'fair', seconds: 12.3, keep: [[1, 4], [8.5, 12.3]], ready: lair, each: duelled, wait: 3000 }, { keep: [[1.2, 3.3], [8.7, 10.4]] }),
  ...both('t-felled', { at: 0.52, weather: 'fair', seconds: 22, ready: field, begin: lands, each: fellIt, wait: 3000 }),
  ...both('t-burn', flies('burn', { at: 0.7, weather: 'clear', seconds: 6.4, keep: [[1, 6.4]] }), { keep: [[1.2, 5]] }),
  ...both('t-soar', flies('soar', { at: 0.02, weather: 'fair', seconds: 4.6, keep: [[1.1, 4.6]] }), { keep: [[1.1, 3.1]] }),
  ...both('t-home', flies('home', { at: 0.02, weather: 'fair', seconds: 6, keep: [[1.1, 6]] })),
  ...both('t-titan', { at: 0.1, weather: 'clear', seconds: 6, ready: crowd, begin: grows, each: grown, wait: 4000 }, { keep: [[0, 3.7]] }),
  ...both('t-whale', { at: 0.3, weather: 'clear', seconds: 7, keep: [[3.4, 7]], ready: under, each: over, wait: 4000, camera: (t) => ({ eye: [-10 + t * 3, 3.5, 74 - t * 6], look: [-5, 88 + t * 14, 0], fov: 57 }) }, { camera: (t) => ({ eye: [-6 + t * 2, 3.5, 74 - t * 6], look: [-4, 92 + t * 14, 0], fov: 88 }) }),
  ...both('t-horde', { at: 0.7, weather: 'clear', seconds: 5, keep: [[2.4, 5]], ready: nothing, each: nothing, wait: 3000, camera: (t) => ({ eye: [-1.2 + t * 0.6, 1.5, -27.6], look: [-3, 53.4, -42], fov: 60 }) }, { keep: [[2.3, 3.9]], camera: (t) => ({ eye: [-1.8 + t * 0.4, 1.5, -26.6], look: [-3, 54.4, -42], fov: 78 }) }),
  ...both('t-crown', { at: 0.43, weather: 'fair', seconds: 10.8, keep: [[1.4, 10.8]], ready: crown, each: crowning, wait: 12000, camera: (t) => ({ eye: [4 - ease(t) * 2.4, 2.5 + ease(t) * 0.6, -22], look: [-8, 61, -60], fov: 45 - ease(t) * 6 }) }, { keep: [[4.8, 10.8]], camera: (t) => ({ eye: [3 - ease(t) * 2, 2.5 + ease(t) * 0.6, -22], look: [-8.6, 62, -60], fov: 68 - ease(t) * 8 }) }),
  ...both('t-climb', { at: 0.27, weather: 'fair', seconds: 3.6, keep: [[0.8, 3.6]], ready: lane, each: homeward, wait: 6000 }),
  ...both('t-tower', { at: 0.2, weather: 'clear', seconds: 3, keep: [[0.6, 3]], where: attic, ready: inside, each: turned, wait: 5000 }, { keep: [[0.6, 2.7]] }),
  ...both('t-hold-feed', { query: '&hold', at: 0.44, weather: 'fair', seconds: 8, keep: [[0.2, 8]], ready: feeding, each: fed, wait: 5000 }),
  ...both('t-hold-night', { query: '&hold', at: 0.7, weather: 'clear', seconds: 10, keep: [[0.3, 10]], ready: holding, each: held, wait: 5000 }),
  ...both('t-hold-open', { query: '&hold', at: 0.47, weather: 'fair', seconds: 9, ready: ringed, each: opens, wait: 5000, camera: (t) => ({ eye: [-30 + t * 26, 62 + ease(t) * 40, 96 + ease(t) * 50], look: [0, 50, -10], fov: 58 }) }),
  ...both('t-hold-low', { query: '&hold', at: 0.72, weather: 'clear', seconds: 7, ready: starved, each: sinks, wait: 5000, camera: (t) => ({ eye: [-16 + t * 10, 92 - ease(t) * 12, 88 - ease(t) * 16], look: [0, 50, -8] }) }),
  ...both('t-carry', { query: '&hold', at: 0.7, weather: 'clear', seconds: 8, keep: [[0.3, 8]], ready: lifted, each: thrownIn, wait: 5000 }),
  // For a cover: pictures, not films (`--scale 2 --fps 30`); an angle is held 1.4 s, and its still is best at 0.45 or 0.94 of that.
  'cover-valley': { size: [1280, 720], at: 0.02, weather: 'fair', ...angles(COVERS.valley), where: fresh(setAir(AIR.home)), ready: both2(asDragon, covered), begin: wakesWings, each: posing(COVERS.valley), wait: 5000 },
  'cover-giant': { size: [1280, 720], at: 0.1, weather: 'fair', ...angles(COVERS.giant), where: fresh(beach), ready: both2(ashore, covered), begin: wakes, each: posing(COVERS.giant), wait: 3000 },
};
