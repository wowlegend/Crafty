// _trailer.mjs: the shots of the trailer, beside those of the README (_shots.mjs, which says what a shot is). Most are play as the player
// sees it, from behind the hero, with the keys a player has; the rest are a camera sent through the land. `-tall` is the same for a phone held upright.

const ease = (t) => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };
const lerp = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);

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
    H.come(type, A.x + (i % 6 - 2.5) * 3 + (row % 2) * 1.4, A.z - 25 - row * 4.4, { health: type === 'moss_brute' ? 620 : 300 });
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
  if (A.moon && all.length) { const n = all.length; H.look({ x: all.reduce((k, e) => k + e.position.x, 0) / n, y: all[0].position.y + 1.5, z: all.reduce((k, e) => k + e.position.z, 0) / n }, dt, 1.6); H.level(-0.3); }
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

/** The mountain's crown comes home, a piece for each of the six places (world/crown.ts), as the gold climbs; and then it stands. */
const crown = later(async ({ use }, H) => {
  await H.load();
  const { crownLive } = await use('/src/world/crown.ts');
  (await use('/src/world/isleback.ts')).islebackLive.clock = 440; // the beast is elsewhere
  window.__crown = 0;
  Object.defineProperty(crownLive, 'mended', { configurable: true, get: () => window.__crown, set() {} }); // the ring at the fire is whole in no world this young
});
const crowning = now(({ ms, L }, H) => { H.dt(ms); L.clearHostiles({ radius: 400 }); window.__crown = Math.min(1, Math.max(0, (ms - 200) / 3300)); });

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

const both = (name, shot, tall = {}) => ({ [name]: { size: [1280, 720], begin: nothing, ...shot }, [`${name}-tall`]: { size: [720, 1280], begin: nothing, ...shot, ...tall } });
/** A camera from one place to the next. */
const drift = (from, to) => (t) => ({ eye: lerp(from.eye, to.eye, ease(t)), look: lerp(from.look, to.look, ease(t)), fov: from.fov ?? 60 });

const AIR = {
  burn: { x: -3, z: -6, yaw: 0.03, pitch: -0.1, moon: true, keys: [[0, 800, 'Space'], [250, 700, 'KeyW'], [3000, 3600, 'KeyD']], blows: [[900, 5600]] },
  soar: { x: 355, y: 196, z: 2080, yaw: 0.593, pitch: -0.1, sway: 0.16, keys: [[0, 9000, 'KeyW']] },
  home: { x: -14, y: 74, z: 104, yaw: -0.1, pitch: -0.12, sway: 0.1, keys: [[0, 9000, 'KeyW']] },
};
const flies = (air, o) => ({ where: setAir(AIR[air]), ready: asDragon, begin: spreads, each: flown, wait: 5000, ...o });

export const TRAILER = {
  ...both('t-skies', { at: 0.7, weather: 'clear', seconds: 5.8, keep: [[0.3, 5.8]], ready: skies, each: skied, wait: 5000 }),
  ...both('t-rise', { at: 0.1, weather: 'fair', seconds: 6.5, keep: [[0.4, 6]], where: beach, ready: ashore, begin: wakes, each: rising, wait: 3000 }),
  ...both('t-giant', { at: 0.44, weather: 'fair', seconds: 13, keep: [[0, 3], [6, 8.3], [9.3, 13]], where: beach, ready: ashore, begin: inFight, each: fought, wait: 3000 }),
  ...both('t-dragon', { at: 0.5, weather: 'fair', seconds: 12.3, keep: [[1, 4], [8.5, 12.3]], ready: lair, each: duelled, wait: 3000 }),
  ...both('t-burn', flies('burn', { at: 0.7, weather: 'clear', seconds: 6.4, keep: [[1, 6.4]] })),
  ...both('t-soar', flies('soar', { at: 0.02, weather: 'fair', seconds: 4.6, keep: [[1.1, 4.6]] })),
  ...both('t-home', flies('home', { at: 0.02, weather: 'fair', seconds: 6, keep: [[1.1, 6]] })),
  ...both('t-titan', { at: 0.1, weather: 'clear', seconds: 6, ready: crowd, begin: grows, each: grown, wait: 4000 }),
  ...both('t-whale', { at: 0.3, weather: 'clear', seconds: 7, keep: [[3.4, 7]], ready: under, each: over, wait: 4000, camera: (t) => ({ eye: [-10 + t * 3, 3.5, 74 - t * 6], look: [-5, 88 + t * 14, 0], fov: 57 }) }, { camera: (t) => ({ eye: [-6 + t * 2, 3.5, 74 - t * 6], look: [-4, 92 + t * 14, 0], fov: 88 }) }),
  ...both('t-horde', { at: 0.7, weather: 'clear', seconds: 5, keep: [[2.4, 5]], ready: nothing, each: nothing, wait: 3000, camera: (t) => ({ eye: [-1.2 + t * 0.6, 1.5, -27.6], look: [-3, 53.4, -42], fov: 60 }) }, { camera: (t) => ({ eye: [-1.8 + t * 0.4, 1.5, -26.6], look: [-3, 54.4, -42], fov: 78 }) }),
  ...both('t-crown', { at: 0.43, weather: 'fair', seconds: 9.5, ready: crown, each: crowning, wait: 12000, camera: (t) => ({ eye: [4 - ease(t) * 2.4, 2.5 + ease(t) * 0.6, -22], look: [-8, 61, -60], fov: 45 - ease(t) * 6 }) }, { camera: (t) => ({ eye: [3 - ease(t) * 2, 2.5 + ease(t) * 0.6, -22], look: [-8.6, 62, -60], fov: 68 - ease(t) * 8 }) }),
  ...both('t-climb', { at: 0.27, weather: 'fair', seconds: 3.6, keep: [[0.8, 3.6]], ready: lane, each: homeward, wait: 6000 }),
  ...both('t-tower', { at: 0.2, weather: 'clear', seconds: 3, keep: [[0.6, 3]], where: attic, ready: inside, each: turned, wait: 5000 }),
  ...both('t-storm', { at: 0.47, weather: 'fair', seconds: 5, camera: drift({ eye: [2322, 30, 770], look: [2365, 34, 1043] }, { eye: [2334, 24, 840], look: [2365, 40, 1043] }) }),
};
