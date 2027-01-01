// _shots.mjs: every moving picture of the game shown outside it (the README's), as the camera and the scene that make it. media.mjs
// films them in the running game. A look that changes, or a new thing to see, is a line here and one run of it.
//
//   size      the window filmed, CSS pixels        at        the time of day held, 0 dawn, .25 noon, .5 dusk, .75 midnight; null: the game's own clock
//   seconds   of the finished film                 weather   game/weather.ts, held
//   camera    t (0 to 1, over the film) to { eye: [x, metres over the ground, z], look: [x, y, z], fov }
//   where     runs in the page first and answers with the frame the camera's path is in (then `eye` is a place, not a height over the ground)
//   ready     runs in the page before the film, with { S, store, use, clock, step }: what stands in the picture
//   wait      ms of real time for what `ready` put there to load, `each` keeping its place
//   begin     runs in the page as the film starts
//   each      runs in the page before every frame, with { t, ms, ...the same }; `window.__film.over = true` ends it sooner
//   keep      the seconds of it that will be shown, [[from, to], ...]: the rest is played and not drawn
//   loop      the seconds its end is laid over its beginning, so it comes round with no cut (0: it does not)

import { TRAILER } from './_trailer.mjs';

const TAU = Math.PI * 2;
/** Once round a slow path and back to where it began. */
const sway = (t, by, turns = 1, lag = 0) => Math.sin((t * turns + lag) * TAU) * by;

/** The path up to the village with the Ember Rift over it: the first thing anyone sees. The same way by day and by night. */
const home = (look, fov) => (t) => ({ eye: [-9.5 + sway(t, 0.9), 11 + sway(t, 0.3, 1, 0.25), 62 + sway(t, 0.9, 1, 0.25)], look, fov });
const WIDE = home([-5.5, 50.4, 0], 64), TALL = home([-5.5, 50, 0], 76);
/** By day nothing hunts. */
const calm = ({ L }) => { L.clearHostiles({ radius: 400 }); };
/** Night's own come up the path to the village, their backs to us. */
const comers = async ({ S, store, use }) => {
  const { mobsQuery, ecs } = await use('/src/ecs/world.ts');
  store.setState({ hearthLit: true, hearthFlame: 1 });
  for (const e of [...mobsQuery.entities]) if (!e.isNPC) ecs.remove(e);
  window.__comers = [['zombie', -7.4, 19], ['zombie', -9.6, 24], ['zombie', -10.8, 28.5], ['skeleton', -8.9, 30], ['duskhound', -6.4, 29], ['zombie', -11.6, 34], ['duskhound', -7.6, 36], ['zombie', -10.2, 40], ['zombie', -6.2, 33], ['moss_brute', -12.8, 38], ['skeleton', -12.6, 44], ['zombie', -11.4, 48]].map(([type, x, z]) => {
    const id = S().spawnMob(x, z, type);
    return [[...mobsQuery.entities].find((e) => e.id === id), x, z];
  }).filter(([m]) => m);
};
/** They wait where they stand till the film begins. */
const coming = ({ ms }) => { if (ms < 1) for (const [m, x, z] of window.__comers) { m.position.x = x; m.position.z = z; m.rotation = Math.atan2(-4 - x, -z); } };

/** All twenty-eight you can befriend, in rows before the village gate like a class for its picture, each breathing its own way. */
const family = async ({ S, use }) => {
  const [{ CREATURE_IDS, CREATURES }, { mobsQuery, ecs }, { loadCreatures }] = await Promise.all(['/src/game/creatures.ts', '/src/ecs/world.ts', '/src/creatures/creatureLoader.ts'].map(use));
  await loadCreatures();
  for (const e of [...mobsQuery.entities]) if (!e.isNPC) ecs.remove(e);
  const rows = [[], [], []];
  for (const id of CREATURE_IDS) rows[CREATURES[id].legend ? 2 : CREATURES[id].stage - 1].push(id);
  window.__family = rows.flatMap((row, r) => row.map((type, i) => {
    const x = -1.6 + (i - (row.length - 1) / 2) * [1.15, 1.35, 1.6][r], z = [22, 20, 17.5][r];
    const id = S().spawnMob(x, z, type);
    return [[...mobsQuery.entities].find((e) => e.id === id), x, z];
  })).filter(([m]) => m);
};
const stay = ({ t }) => {
  for (const [m, x, z] of window.__family) { m.speed = 0; m.passive = true; m.position.x = x; m.position.z = z; m.rotation = Math.atan2(-3 + Math.sin(t * 6.283) * 2 - x, 29 - z); }
};

/** The three a player may be, before the village gate: each a friend's body as another player sees it, doing one thing it does best. */
const heroes = async ({ L, S, store, use, clock }) => {
  const [{ openWorld, currentPlay, useCoop }, { mobsQuery, ecs }, { EYE_OVER_FEET_M }] = await Promise.all(['/src/net/session.ts', '/src/ecs/world.ts', '/src/net/ui/Friends.tsx'].map(use));
  for (const e of [...mobsQuery.entities]) if (!e.isNPC) ecs.remove(e);
  store.setState({ withFriends: true });
  await openWorld();
  window.__heroes = [[1, -4.6, 24.6, 'Galewing Knives'], [0, -3, 24.9, 'Iron Sword'], [2, -1.4, 24.3, null]].map(([hero, x, z, weapon], i) => ({
    id: 900 + i, self: false, name: ['', ''], colour: [2, 5, 4][i], x, y: S().getMobGroundLevel(x, z) + EYE_OVER_FEET_M, z, yaw: Math.atan2(x + 3.2, z - 31), pitch: 0, alive: true, grounded: true,
    dodging: false, gliding: false, held: false, away: false, beast: null, hero, weapon, level: 5, health: 1, spell: null, swingAt: 0, swingStep: 0, heavy: false, castAt: 0, hurtAt: 0,
    emote: null, deck: null, seen: true, track: [], slip: { x: 0, y: 0, z: 0 }, ahead: Infinity, behind: 0, swings: null, casts: null, hurts: null, emoteAt: -Infinity, pointAt: -Infinity,
  }));
  currentPlay().friends.splice(0, 9, ...window.__heroes);
  useCoop.setState((c) => ({ version: c.version + 1 }));
  for (let i = 0; i < 30; i++) await clock.step(33);
  L.three().scene.traverse((o) => { if (/^friend-(tag|marker)$/.test(o.name)) o.traverse((m) => m.layers.disableAll()); }); // no names over them
};

const showing = ({ ms }) => {
  if (ms < 1) { window.__did = 0; return; }
  const [wayfinder, warden, spellblade] = window.__heroes, now = performance.now();
  const swing = (f, step, heavy = false) => () => Object.assign(f, { swingAt: now, swingStep: step, heavy }), cast = (f, spell) => () => Object.assign(f, { castAt: now, spell });
  const acts = [[500, swing(warden, 1)], [950, swing(warden, 2)], [1300, swing(wayfinder, 1)], [1600, swing(warden, 3, true)], [1700, swing(wayfinder, 2)], [2150, swing(wayfinder, 3)], [2400, cast(spellblade, 'lightning')], [3300, cast(spellblade, 'arcane')]];
  while (acts[window.__did]?.[0] <= ms) acts[window.__did++][1]();
};

/** The night the moon comes up red, and what comes over the snow with it. */
const horde = async ({ S, store, use }) => {
  const [{ mobsQuery, ecs }, { FIRST_BLOOD_NIGHT }] = await Promise.all(['/src/ecs/world.ts', '/src/game/bloodMoon.ts'].map(use));
  store.setState({ nightCount: FIRST_BLOOD_NIGHT, hearthLit: true, hearthFlame: 1 });
  for (const e of [...mobsQuery.entities]) if (!e.isNPC) ecs.remove(e);
  window.__horde = [['moss_brute', 2.4, -37], ['emberhusk', -2.8, -38], ['skeleton', -6.4, -38], ['duskhound', -5, -35.5], ['duskhound', 0.6, -41], ['zombie', -0.4, -39.5], ['spider', -9.5, -39], ['moss_brute', -7.5, -43], ['duskhound', -2.4, -43], ['skeleton', -0.6, -45], ['zombie', 2.4, -46], ['zombie', -5, -47], ['emberhusk', 5.5, -48], ['duskhound', -10, -48], ['skeleton', 8, -45]].map(([type, x, z]) => {
    const id = S().spawnMob(x, z, type);
    return [[...mobsQuery.entities].find((e) => e.id === id), x, z];
  }).filter(([m]) => m);
};
/** They stand where they are until the film begins, and then come. */
const nearing = ({ ms }) => { if (ms < 1) for (const [m, x, z] of window.__horde) { m.position.x = x; m.position.z = z; m.rotation = Math.atan2(-4 - x, -20 - z); } };

/** The great stone by the Upside-Down Tower: broken, then joined in gold, and its tree in leaf. */
const stone = async ({ store, S, use, clock }) => {
  const { GameMethods } = await use('/src/GameMethods.ts');
  while (!GameMethods.mission) await clock.step(50); // their code comes once the world is up
  store.setState({ missions: { ...S().missions, tower: { ...S().missions?.tower, done: true } } });
  return GameMethods.mission.mend.places().find((p) => p.id === 'tower');
};
const mend = async ({ use }) => { (await use('/src/net/role.ts')).act('missions.mend', { id: 'tower' }); };
/** A point of a place's own frame in the world. */
const inPlace = (p, [x, h, z]) => [p.x + Math.cos(p.yaw) * x + Math.sin(p.yaw) * z, p.y + h, p.z - Math.sin(p.yaw) * x + Math.cos(p.yaw) * z];
/** The ship out from her cove on an evening, all sail set, and the sea she is on. */
const SAIL_MS = 7.5;
const atSea = async ({ use, clock, store }) => {
  const { GameMethods } = await use('/src/GameMethods.ts');
  while (!GameMethods.ship || !store.getState().shipViews) await clock.step(50);
  const [{ seaHere }, { shipHull, look }] = await Promise.all(['/src/sea/seaHere.ts', '/src/ship/ship.ts'].map(use));
  const sea = seaHere(), { berth } = sea.cove;
  // Halfway from her berth to the middle of the sea, and off across it.
  const x = berth.x + (sea.x - berth.x) * 0.45, z = berth.z + (sea.z - berth.z) * 0.45, out = Math.atan2(-(sea.x - berth.x), -(sea.z - berth.z));
  window.__hull = shipHull(); window.__sails = look;
  store.setState({ ship: { x, z, yaw: out + 0.5 } });
  window.__from = { x, z, yaw: out + 0.5 };
  return { ...window.__from, y: 30 };
};
const sailing = ({ ms }) => {
  const h = window.__hull, { x, z, yaw } = window.__from, run = (ms / 1000) * 7.5;
  h.x = x - Math.sin(yaw) * run; h.z = z - Math.cos(yaw) * run; h.yaw = yaw;
  h.vx = -Math.sin(yaw) * 7.5; h.vz = -Math.cos(yaw) * 7.5; h.set = window.__sails.fill = 1;
};
/** The treasure island, whose hill is a giant asleep, last in the story: it wakes as the film starts. */
const island = async ({ store, S, use, clock }) => {
  const { missionRuns } = await use('/src/missions/live.ts');
  while (!missionRuns().giant?.site?.()) await clock.step(50);
  store.setState({ bossTier: 1, missions: { ...S().missions, ...Object.fromEntries(['bell', 'mirror', 'pup', 'tower', 'maps'].map((id) => [id, { ...S().missions?.[id], done: true }])), giant: { heard: true, seen: true, woke: true } } });
  const { x, z, floor } = missionRuns().giant.site();
  return { x, y: floor, z, yaw: 0 };
};
const wake = async ({ use, store }) => {
  const [{ wakeFight }, { worldNow }] = await Promise.all(['/src/missions/giant/brain.ts', '/src/game/worldClock.ts'].map(use));
  store.setState({ giantFight: wakeFight(worldNow(), 0, 0) });
};
/** A fight on the path below the village, from behind the hero: what the player does, by the millisecond. */
const duel = async ({ S, store, use, clock }) => {
  const { mobsQuery, ecs } = await use('/src/ecs/world.ts');
  for (const e of [...mobsQuery.entities]) if (!e.isNPC) ecs.remove(e);
  store.setState((s) => ({ ambientGroups: { place: () => null }, _spawnTime: 0, level: 5, equipment: { ...s.equipment, weapon: 'Iron Sword' }, playerHealth: s.maxHealth, mana: s.maxMana }));
  const rb = S().playerRigidBodyRef.current, y = S().getMobGroundLevel(-26, 44);
  rb.setTranslation({ x: -26, y: y + 1.6, z: 44 }, true);
  const cam = S().gameCamera; cam.rotation.order = 'YXZ'; cam.rotation.set(-0.04, -0.46, 0);
  for (let i = 0; i < 20; i++) await clock.step(33);
  window.__foes = [['zombie', -23.9, 39.6], ['zombie', -25.8, 37.4], ['zombie', -24.2, 34.6], ['moss_brute', -21.6, 34.4]].map(([type, x, z]) => { const id = S().spawnMob(x, z, type); return [[...mobsQuery.entities].find((e) => e.id === id), x, z]; }).filter(([m]) => m);
  const key = (code, down) => () => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: code.slice(-1), bubbles: true }));
  const down = (s) => s.pressPrimary(0, 'mouse'), up = (s) => s.releasePrimary('mouse');
  // Storm thrown into them, three cuts, a heavy that breaks what they hold. The next blow that comes is met with the guard as it lands (`fighting`); then fire, and in again.
  window.__now = (await use('/src/game/worldClock.ts')).worldNow;
  window.__do = [[250, key('Digit3', true)], [330, key('Digit3', false)], [1000, down], [1080, up], [1450, down], [1530, up], [1950, down], [2030, up], [2450, down], [3200, up]];
  window.__guard = (ms) => { window.__guard = null; window.__do.push([ms, key('KeyE', true)], [ms + 420, key('KeyE', false)], [ms + 560, key('Digit1', true)], [ms + 640, key('Digit1', false)], [ms + 1050, down], [ms + 1130, up], [ms + 1450, down], [ms + 1530, up]); };
};
const fighting = ({ S, ms }) => {
  if (ms < 1) { window.__did = 0; for (const [m, x, z] of window.__foes ?? []) { m.position.x = x; m.position.z = z; m.rotation = Math.atan2(-26 - x, 44 - z); } return; }
  const soon = window.__foes.some(([m]) => { const left = (m.windupUntil ?? 0) - window.__now(); return m.health > 0 && left > 0 && left < 180; });
  if (window.__guard && ms > 3250 && (soon || ms > 4100)) window.__guard(ms);
  while (window.__do[window.__did]?.[0] <= ms) window.__do[window.__did++][1](S());
  // The player looks at whoever is nearest, as a player does.
  const cam = S().gameCamera, at = S().playerRigidBodyRef.current.translation();
  const near = window.__foes.map(([m]) => m).filter((m) => m.health > 0).map((m) => [Math.hypot(m.position.x - at.x, m.position.z - at.z), m]).sort((a, b) => a[0] - b[0])[0]?.[1];
  if (near) { const off = Math.atan2(at.x - near.position.x, at.z - near.position.z) - cam.rotation.y; cam.rotation.y += Math.atan2(Math.sin(off), Math.cos(off)) * 0.03; }
};
/** A whole fight on the path below the village, from behind the hero, played by one who knows it (`dueller`): who comes, and when. */
const battle = async ({ S, store, use, clock }) => {
  const [{ mobsQuery, ecs }, { playerFight }, { onBlow }] = await Promise.all(['/src/ecs/world.ts', '/src/fight/playerFight.ts', '/src/fight/strike.ts'].map(use));
  for (const e of [...mobsQuery.entities]) if (!e.isNPC) ecs.remove(e);
  store.setState((s) => ({ ambientGroups: { place: () => null }, _spawnTime: 0, level: 5, equipment: { ...s.equipment, weapon: 'Iron Sword' }, maxHealth: 240, playerHealth: 240, mana: s.maxMana }));
  const at = { x: -26, z: 44 }, rb = S().playerRigidBodyRef.current;
  rb.setTranslation({ x: at.x, y: S().getMobGroundLevel(at.x, at.z) + 1.6, z: at.z }, true);
  const cam = S().gameCamera; cam.rotation.order = 'YXZ'; cam.rotation.set(-0.08, -0.46, 0);
  for (let i = 0; i < 20; i++) await clock.step(33);
  const said = [];
  onBlow((l) => { said.push(`${Math.round(window.__fight.ms)} ${l.by === playerFight.me ? 'hero' : 'foe'} ${l.blow.force} ${l.answer}`); });
  window.__fight = {
    ms: 0, me: playerFight.me, foes: [], keys: new Set(), down: false, said,
    come: (type, x, z) => { const id = S().spawnMob(x, z, type), e = [...mobsQuery.entities].find((m) => m.id === id); if (e) { if (type === 'moss_brute') e.health = e.maxHealth = 420; const p = rb.translation(); e.rotation = Math.atan2(p.x - x, p.z - z); window.__fight.foes.push([e, x, z]); } },
    waves: [[['zombie', 7, -0.5], ['duskhound', 9, 0.35]], [['emberhusk', 9, 0.3], ['zombie', 8, -0.35]], [['moss_brute', 10, 0.1]]],
  };
  window.__film.told = () => said.join('\n');
  for (const [x, z] of [[-24.2, 38.2], [-22.6, 36.2], [-25.8, 35]]) window.__fight.come('zombie', x, z);
};
/** By night, on an empty road: what comes, comes together out of its dark fire before the hero's eyes, cracks open blow by blow and burns away. */
const unmade = `async (o) => {
  await (${battle})(o);
  const F = window.__fight; F.castAt = Infinity; // no fire before the lens
  const { worldNow } = await o.use('/src/game/worldClock.ts'), { setView } = await o.use('/src/fight/viewPick.ts'), come = F.come;
  setView('behind');
  for (const [e] of F.foes.splice(0)) o.S().removeMob?.(e.id);
  const { mobsQuery, ecs } = await o.use('/src/ecs/world.ts');
  for (const e of [...mobsQuery.entities]) if (!e.isNPC) ecs.remove(e);
  o.store.setState({ hearthLit: true, hearthFlame: 1, maxHealth: 900, playerHealth: 900, level: 7 });
  F.come = (type, x, z) => { come(type, x, z); const e = F.foes.at(-1)?.[0]; if (e) { e.cameAt = worldNow(); e.health = e.maxHealth *= type === 'moss_brute' ? 1 : 1.7; } };
  F.waves = [[['zombie', 5.2, 0.08]]];
  F.more = [[['skeleton', 6, 0.3], ['zombie', 6.6, -0.28]], [['moss_brute', 8, 0.1]]];
}`;
/** The player: turns blows aside, cuts in strings, breaks a guard with the great blow, leaps in, throws fire at whoever is still far. */
const dueller = ({ S, ms }) => {
  const F = window.__fight, dt = Math.max(0, ms - F.ms) / 1000, s = S();
  if (ms < 1) { for (const [m, x, z] of F.foes) { m.position.x = x; m.position.z = z; } F.ms = 0; return; }
  F.ms = ms;
  const key = (code, on) => { if (on === F.keys.has(code)) return; if (on) F.keys.add(code); else F.keys.delete(code); document.body.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code, key: code === 'Space' ? ' ' : code.slice(-1).toLowerCase(), bubbles: true })); };
  const press = () => { s.pressPrimary(0, 'mouse'); F.down = true; }, lift = () => { s.releasePrimary('mouse'); F.down = false; };
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const cam = s.gameCamera, at = s.playerRigidBodyRef.current.translation();
  const near = F.foes.map(([e]) => e).filter((e) => e.health > 0).map((e) => ({ e, d: Math.hypot(e.position.x - at.x, e.position.z - at.z) })).sort((a, b) => a.d - b.d);
  // The next of them come as the last of these falls, from where the player looks.
  if (near.length < 2 && F.waves.length) for (const [type, far, aside] of F.waves.shift()) F.come(type, at.x - Math.sin(cam.rotation.y + aside) * far, at.z - Math.cos(cam.rotation.y + aside) * far);
  const f = near[0];
  if (!f) { key('KeyW', false); if (F.down) lift(); return; }
  const way = wrap(Math.atan2(at.x - f.e.position.x, at.z - f.e.position.z) - 0.14 - cam.rotation.y);
  cam.rotation.y += Math.max(-3.2 * dt, Math.min(3.2 * dt, way * Math.min(1, 4.5 * dt)));
  cam.rotation.x += (-0.13 - cam.rotation.x) * Math.min(1, 3 * dt);
  // A blow is on its way. The guard goes up just before it lands; from under a brute's fists the player rolls.
  for (const { e, d } of near) if (e.windupUntil && (F.seen ??= new Map()).get(e.id) !== e.windupUntil) {
    F.seen.set(e.id, e.windupUntil);
    const lands = ms + (e.windupMs || 520);
    if (d > 3.8) continue;
    if (e.type === 'moss_brute') F.roll = lands - 170;
    else if (F.guardTo && ms < F.guardTo) F.guardTo = Math.max(F.guardTo, lands + 180);
    else if (ms > (F.guardTo ?? -1e9) + 500) { F.guardAt = lands - 80; F.guardTo = lands + 180; }
  }
  if (F.roll && ms > F.roll) {
    if (F.down) lift();
    key('KeyD', ms < F.roll + 120); key('ShiftLeft', ms < F.roll + 120); key('KeyW', false);
    if (ms > F.roll + 430) { F.roll = 0; F.great = true; F.next = ms; }
    return;
  }
  const guard = ms >= (F.guardAt ?? 1e9) && ms < F.guardTo;
  if (guard && F.down) lift();
  if (!guard && F.keys.has('KeyE')) { F.next = ms; F.great = (F.turned = (F.turned ?? 0) + 1) % 2 === 0; }
  key('KeyE', guard);
  if (guard) return;
  if (F.cast && ms > F.cast + 80) { key('Digit1', false); F.cast = 0; }
  if (!F.down && f.d > 4 && f.d < 11 && Math.abs(way) < 0.25 && ms > (F.castAt ?? -9e3) + 5200) { key('Digit1', true); F.cast = F.castAt = ms; F.great = true; }
  if (F.leap) {
    const k = ms - F.leap;
    key('KeyW', k < 400); key('Space', k < 120);
    if (k > 330 && !F.down && !F.struck) { press(); F.struck = ms; }
    if (F.down && ms > F.struck + 60) lift();
    if (k > 1050) { F.leap = 0; F.leapt = ms; F.next = ms; }
    return;
  }
  F.n ??= 0;
  if (!F.down && F.n > 5 && f.d > 2.4 && f.d < 4.8 && ms > (F.leapt ?? -9e3) + 5000) { F.leap = ms; F.struck = 0; return; }
  key('KeyW', f.d > 2.3 && !F.down);
  if (F.down && ms >= F.up) { lift(); F.next = ms + (F.long ? 380 : 170); } else if (!F.down && ms >= (F.next ?? 0) && f.d < 3.2 && Math.abs(way) < 0.7) {
    F.n += 1;
    F.long = !!F.great || F.n % 5 === 0;
    F.great = false;
    press();
    F.up = ms + (F.long ? 620 : 60);
  }
};
/** The mine nearest home, as a player finds it: up the hillside and in, ore struck from the gallery's walls, the giant woken, beaten, and its vein mined. */
const mine = async ({ S, store, use, clock }) => {
  const [{ homeCaves }, { climateNoise, surfaceBlockAt }, { loadedOre }, { setIntent, setActive }, { mobsQuery, ecs }, { makeBot }] = await Promise.all(['/src/world/caves/where.ts', '/src/world/climate.ts', '/src/world/caves/loadedOre.ts', '/src/input/inputState.ts', '/src/ecs/world.ts', '/scripts/play/_bot.js'].map(use));
  for (const e of [...mobsQuery.entities]) if (!e.isNPC) ecs.remove(e);
  store.setState((s) => ({ ambientGroups: { place: () => null }, _spawnTime: 0, level: 4, equipment: { ...s.equipment, weapon: 'Iron Sword' }, maxHealth: 240, playerHealth: 240, mana: s.maxMana }));
  const cave = homeCaves(climateNoise())[0], rb = S().playerRigidBodyRef.current, cam = S().gameCamera;
  const x = cave.nodes[0].x - cave.into.x * 13, z = cave.nodes[0].z - cave.into.z * 13, y = surfaceBlockAt(x, z).groundY + 2;
  cam.rotation.order = 'YXZ';
  const at = () => rb.translation();
  const M = window.__mine = {
    cave, setIntent, setActive, ms: 0, i: 0, does: 'in', since: 0, next: 0, down: false,
    bot: makeBot({ skill: 'skilled', seed: 3, tune: { aimDeg: 1, turn: 320, cast: 0.5, great: 0.4, roam: 0.6 } }),
    guard: () => [...mobsQuery.entities].find((e) => e.missionCave === cave.id && e.missionOre && e.health > 0 && !e.dyingUntil),
    look: (p, dt, quick) => {
      const b = at(), dx = p.x - b.x, dz = p.z - b.z, off = Math.atan2(-dx, -dz) - cam.rotation.y, way = Math.atan2(Math.sin(off), Math.cos(off)), k = 1 - Math.exp(-quick * dt);
      cam.rotation.y += way * k; cam.rotation.x += (Math.atan2(p.y - b.y - 0.67, Math.hypot(dx, dz)) - cam.rotation.x) * k;
      return Math.abs(way);
    },
    /** The nearest lump of ore to `p` a sword reaches from the floor, within `far` metres. */
    ore: (p, far) => {
      let best = null;
      for (const [key, seats] of loadedOre.chunks) for (let [cx, cz] = key.split('_').map(Number), o = 0; o < seats.length; o += 9) {
        const q = { x: cx * 16 + seats[o] + seats[o + 3] * 0.3, y: seats[o + 1] + seats[o + 4] * 0.3, z: cz * 16 + seats[o + 2] + seats[o + 5] * 0.3 }, d = Math.hypot(q.x - p.x, q.z - p.z), up = q.y - at().y;
        if (d < far && up < 2.4 && up > -1.4) { far = d; best = q; }
      }
      return best;
    },
  };
  M.bot.mind.sight = 17;
  for (let i = 0; i < 400; i++) { rb.setTranslation({ x, y, z }, true); rb.setLinvel({ x: 0, y: 0, z: 0 }, true); await clock.step(33); }
  M.look({ x: cave.mouth.x, y: cave.mouth.y + 1.2, z: cave.mouth.z }, 1, 50);
  window.__film.told = () => `the vein was won at ${M.over ?? 'no time'}`;
};
const mining = ({ S, ms }) => {
  const M = window.__mine, { cave: c, setIntent } = M, dt = Math.max(0, ms - M.ms) / 1000, b = S().playerRigidBodyRef.current.translation(), far = (p) => Math.hypot(p.x - b.x, p.z - b.z), s = S();
  M.ms = ms;
  if (ms < 1) return;
  const lift = () => { if (M.down) s.releasePrimary('mouse'); M.down = false; }, rest = () => { M.bot.release(); s.releasePrimary('mouse'); M.down = false; };
  const go = (does) => { lift(); for (const k of ['moveF', 'moveB', 'moveL', 'moveR', 'dodge', 'jump']) setIntent(k, false); M.does = does; M.since = ms; };
  const strike = (o) => {
    setIntent('moveF', !!o && far(o) > 2.15);
    if (o) M.look(o, dt, 3);
    if (M.down && ms > M.next) { lift(); M.next = ms + 400; } else if (!M.down && ms > M.next && o && far(o) < 2.7) { s.pressPrimary(0, 'mouse'); M.down = true; M.next = ms + 60; }
  };
  const guard = M.guard();
  M.setActive(true);
  if (s.showCrates) s.setShowCrates(false);
  if (M.does === 'in') {
    if (guard && !guard.missionSleeps) return go('woken');
    if (!s.missionShot && M.i < c.hall && M.bot.targets().some((t) => !t.e.missionSleeps && t.d < 9)) { M.bot.tick(performance.now(), dt); M.fought = true; return; }
    if (M.fought) { M.fought = false; rest(); }
    const n = c.nodes[M.i], on = c.nodes[Math.min(M.i + 1, c.hall)], d = far(n), w = Math.max(0, Math.min(0.5, 1 - d / 5));
    if (d < 2.8) { if (M.i === c.gallery && !M.struck) { M.struck = true; return go('ore'); } M.i = Math.min(M.i + 1, c.hall); }
    setIntent('moveF', M.look({ x: n.x * (1 - w) + on.x * w, y: Math.min(n.y, on.y) + 1.3, z: n.z * (1 - w) + on.z * w }, dt, 5) < 1.2);
  } else if (M.does === 'ore') {
    strike(M.ore(c.nodes[c.gallery], 9));
    if (ms - M.since > 4600) { M.i = c.gallery + 1; go('in'); }
  } else if (M.does === 'woken') { if (!s.missionShot && ms - M.since > 300) go('fight'); } else if (M.does === 'fight') {
    if (guard) M.bot.tick(performance.now(), dt); else { rest(); go('won'); }
  } else if (M.does === 'won') { if (ms - M.since > 1900) go('heart'); } else {
    const o = M.ore(b, 14);
    strike(o);
    if (!o) M.over ??= ms;
    if (ms > (M.over ?? M.since + 7000) + 1200) window.__film.over = true;
  }
};
const ease = (t) => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };
const lerp = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);

/** The lens behind the hero where something is always behind them: right round on the lodge's porch, about the trunks of the wood, and three husks with the
 *  house at the hero's back. An upright phone, which has the least room of any. */
const rounds = async ({ S, store, use, clock }) => {
  const legs = [
    { until: 5000, from: [-9.3, 2.5], yaw: 0.6, turn: -1.27 },
    { until: 10000, from: [25.6, -24.2], yaw: 0, way: [[27, -24.9], [29.2, -26], [28.8, -28.2], [26.6, -28], [26, -25.4], [28.4, -24.2], [30.4, -24.2], [32, -22.2], [30.4, -20.8]] },
    { until: 15500, from: [-9.2, 3.4], yaw: -1.9, foes: [[-6.4, 2.6], [-6.8, 5], [-7, 0.6]] },
  ];
  const [{ setIntent }, { mobsQuery, ecs }, { setView }] = await Promise.all(['/src/input/inputState.ts', '/src/ecs/world.ts', '/src/fight/viewPick.ts'].map(use));
  for (const e of [...mobsQuery.entities]) if (!e.isNPC) ecs.remove(e);
  store.setState((s) => ({ ambientGroups: { place: () => null }, hearthLit: true, hearthFlame: 1, _spawnTime: 0, level: 5, equipment: { ...s.equipment, weapon: 'Iron Sword' }, maxHealth: 400, playerHealth: 400 }));
  setView('behind');
  const stand = ([x, z], yaw) => {
    const s = S(), cam = s.gameCamera;
    s.playerRigidBodyRef.current.setTranslation({ x, y: s.getMobGroundLevel(x, z) + 1.6, z }, true);
    cam.rotation.order = 'YXZ'; cam.rotation.set(-0.06, yaw, 0);
  };
  window.__rounds = { legs, leg: -1, at: 0, foes: [], stand, setIntent, come: ([x, z]) => { const id = S().spawnMob(x, z, 'zombie'); return [...mobsQuery.entities].find((e) => e.id === id); } };
  stand(legs[0].from, legs[0].yaw);
  for (let i = 0; i < 30; i++) await clock.step(33);
};
const rounding = ({ S, ms }) => {
  const R = window.__rounds, s = S(), cam = s.gameCamera, dt = Math.max(0, ms - (R.ms ?? 0)) / 1000, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  R.ms = ms;
  const n = Math.max(0, R.legs.findIndex((l) => ms < l.until)), leg = R.legs[n];
  if (n !== R.leg) { R.leg = n; R.at = 0; R.next = ms + 500; if (n) R.stand(leg.from, leg.yaw); R.foes = (leg.foes ?? []).map(R.come); }
  const at = s.playerRigidBodyRef.current.translation(), toward = (x, z, most) => { const way = wrap(Math.atan2(at.x - x, at.z - z) - cam.rotation.y); cam.rotation.y += Math.max(-most * dt, Math.min(most * dt, way * 6 * dt)); return Math.abs(way); };
  if (leg.turn) cam.rotation.y += leg.turn * dt;
  if (leg.way) {
    const [x, z] = leg.way[Math.min(R.at, leg.way.length - 1)];
    if (Math.hypot(x - at.x, z - at.z) < 0.7 && R.at < leg.way.length - 1) R.at++;
    R.setIntent('moveF', toward(x, z, 4.5) < 1.2 && R.at < leg.way.length - 1);
  } else R.setIntent('moveF', false);
  const foe = R.foes.filter((e) => e?.health > 0).sort((a, b) => Math.hypot(a.position.x - at.x, a.position.z - at.z) - Math.hypot(b.position.x - at.x, b.position.z - at.z))[0];
  if (foe) {
    toward(foe.position.x, foe.position.z, 3.2);
    if (ms > R.next) { s.pressPrimary(0, 'mouse'); R.lift = ms + 60; R.next = ms + 420; }
  }
  if (R.lift && ms > R.lift) { s.releasePrimary('mouse'); R.lift = 0; }
};

/** The opening film as the game itself makes it (night/opening.ts), up to the hero's own cut: what a new player is shown while the world gets ready. */
const coldHearth = async ({ store, use }) => {
  const { mobsQuery, ecs } = await use('/src/ecs/world.ts');
  for (const e of [...mobsQuery.entities]) if (!e.isNPC) ecs.remove(e);
  store.setState({ hearthLit: false, hearthFlame: 0, opened: false, musicVolume: 0 }); // the game plays its own music under it
  await (await use('/src/dragon/model.ts')).loadDragonModel();
};
const rolls = async ({ S, store, clock, use }) => {
  const { opening } = await use('/src/night/opening.ts');
  store.setState({ gameStarted: true });
  opening.due();
  window.__film.blind(); // the ring wants frames, not pictures
  for (let i = 0; i < 120 && !S().missionShot; i++) { await clock.step(50); }
  if (!S().missionShot) throw new Error(`the opening film did not begin: ${JSON.stringify([opening.wanted(), S().hearthLit, S().opened, S().gameStarted, S().isAlive, performance.getEntriesByType('mark').map((m) => m.name).filter((n) => /film/.test(n))])}`);
};

/** The same with no dragon in it, though everything it does is done. */
const rollsBare = (0, eval)(`(${String(rolls).replace('opening.due();', 'opening.due(); const flies = opening.dragon; opening.dragon = () => { flies(); return null; };')})`);
/** Seven tenths of its size, with more of the land about it. */
const further = ({ L }) => { const { camera } = L.three(); if (camera.zoom !== 0.7) { camera.zoom = 0.7; camera.updateProjectionMatrix(); } };

/** The end of a night: a lord of the dark (night/lords) comes up by the fire, the hero fights it with blade, guard and spell till it falls, and the sun
 *  rises. It has a fifth of the health it has in play, so that one film holds the whole of it. */
const lord = async ({ S, store, use, clock }) => {
  const [{ HALF_CYCLE_UNITS }, { lordOf }, { mobsQuery, ecs }, { playerFight }, { loadNight }] = await Promise.all(['/src/game/dayNight.ts', '/src/night/lords/rules.ts', '/src/ecs/world.ts', '/src/fight/playerFight.ts', '/src/night/nightLoader.ts'].map(use));
  await loadNight();
  const n = 5, type = 'pyrehorn', at = { x: -3, z: -7 }, rb = S().playerRigidBodyRef.current, cam = S().gameCamera;
  store.setState((s) => ({ hearthLit: true, hearthFlame: 1, nightCount: n - 1, lords: { coming: { ...lordOf({ seed: 12345, night: n }), natures: ['unburnt'], type }, marks: [], tally: {} },
    level: 9, equipment: { ...s.equipment, weapon: 'Iron Sword' }, maxHealth: 420, playerHealth: 420, mana: s.maxMana }));
  rb.setTranslation({ x: at.x, y: S().getMobGroundLevel(at.x, at.z) + 1.6, z: at.z }, true);
  cam.rotation.order = 'YXZ'; cam.rotation.set(-0.06, -2.6, 0);
  S().setGameTime(HALF_CYCLE_UNITS - 1);
  S().setGameTime((t) => t + 2);
  for (let i = 0; i < 8; i++) await clock.step(33);
  for (const e of [...mobsQuery.entities]) if (!e.isNPC) ecs.remove(e);
  S().spawnMob(at.x + 40, at.z + 40, type); // its body is here before it is
  window.__fight = { ms: 0, me: playerFight.me, foes: [], keys: new Set(), down: false, waves: [], mobs: mobsQuery, castAt: Infinity, come() {},
    late() { for (const e of [...mobsQuery.entities]) if (!e.isNPC) ecs.remove(e); store.setState({ _spawnTime: 0 }); S().setGameTime((t) => t + HALF_CYCLE_UNITS * 0.72); } };
  window.__film.told = () => JSON.stringify({ day: S().isDay, lords: S().lords, health: S().playerHealth, foes: window.__fight.foes.map(([e]) => [e.type, !!e.missionLord, e.health, e.maxHealth]) });
};
/** `dueller` against whoever the night sends, and nobody while the game shows a film of its own. */
const lordling = `(o) => {
  const F = window.__fight, s = o.S();
  if (o.ms < 1) return;
  for (const e of F.mobs.entities) if (!e.isNPC && !e.passive && e.health > 0 && !F.foes.some(([m]) => m === e)) { if (e.missionLord) e.health = e.maxHealth *= 0.2; F.foes.push([e, e.position.x, e.position.z]); }
  if (s.missionShot) { F.ms = o.ms; return; }
  // It has fallen: the hero lets go of everything and looks to the fire, where its stone goes up as the sun rises.
  if (F.foes.some(([e]) => e.missionLord && !(e.health > 0))) {
    F.fell ??= o.ms;
    for (const code of F.keys) document.body.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true }));
    F.keys.clear();
    if (F.down) { s.releasePrimary('mouse'); F.down = false; }
    const at = s.playerRigidBodyRef.current.translation(), cam = s.gameCamera, way = Math.atan2(at.x - 0.5, at.z + 3.9) - cam.rotation.y, k = Math.min(1, (o.ms - F.ms) / 1000);
    if (o.ms > F.fell + 1500) cam.rotation.y += Math.atan2(Math.sin(way), Math.cos(way)) * k * 1.3;
    F.ms = o.ms;
    if (o.ms > F.fell + 8500) window.__film.over = true;
    return;
  }
  (${dueller})(o);
}`;

/** A waterfall leapt with the gold carp (missions/secrets/carp.ts), and the dragon the hero is at its top. */
const carp = async ({ S, store, use, clock }) => {
  const [{ falls }, { gateOf }, { mobsQuery, ecs }] = await Promise.all(['/src/world/torrents.ts', '/src/missions/secrets/carpWay.ts', '/src/ecs/world.ts'].map(use));
  const rb = S().playerRigidBodyRef.current, cam = S().gameCamera, to = (x, y, z) => { rb.setTranslation({ x, y, z }, true); rb.setLinvel?.({ x: 0, y: 0, z: 0 }, true); };
  const by = { x: -541, z: -827 }; // the foot of one, in the world of the films' seed
  to(by.x, 31, by.z);
  for (let i = 0; i < 240; i++) await clock.step(33); // the land comes in, and what looks for the falls on it finds them
  const g = [...falls].map(([key, f]) => gateOf(key, f)).filter(Boolean).sort((a, b) => Math.hypot(a.foot.x - by.x, a.foot.z - by.z) - Math.hypot(b.foot.x - by.x, b.foot.z - by.z))[0];
  if (!g) throw new Error(`no fall here: ${falls.size} found, at ${JSON.stringify(rb.translation())}`);
  for (const e of [...mobsQuery.entities]) if (!e.isNPC) ecs.remove(e);
  const at = { x: g.foot.x + g.out.x * 17, z: g.foot.z + g.out.z * 17 };
  to(at.x, Math.max(28, S().getMobGroundLevel(at.x, at.z)) + 1.2, at.z);
  cam.rotation.order = 'YXZ'; cam.rotation.set(0.16, Math.atan2(g.out.x, g.out.z), 0);
  window.__carp = { g, to, keys: new Set() };
  window.__film.told = () => JSON.stringify({ foot: g.foot, top: g.up.at(-1), secs: g.secs, at: rb.translation(), gear: S().travelGear, health: S().playerHealth });
};
const leaper = ({ S, ms }) => {
  const C = window.__carp, cam = S().gameCamera, y = S().playerRigidBodyRef.current.translation().y;
  const key = (code, on) => { if (on === C.keys.has(code)) return; if (on) C.keys.add(code); else C.keys.delete(code); document.body.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code, bubbles: true })); };
  const dt = Math.min(0.1, Math.max(0, ms - (C.ms ?? 0)) / 1000); C.ms = ms;
  if (ms < 1) return;
  if (y > C.g.up.at(-1).y - 3) C.over ??= ms;
  key('KeyW', !C.over ? ms > 2200 : ms > C.over + 300);
  // Up along the water; then out over the land, round to where the sun is.
  const pitch = !C.over ? Math.min(0.7, 0.16 + Math.max(0, ms - 4500) / 3000) : ms < C.over + 5000 ? -0.1 : 0.02;
  if (!C.over && y < C.g.up.at(-1).y - 38) cam.rotation.x += (pitch - cam.rotation.x) * Math.min(1, dt * 1.6);
  if (C.over) { cam.rotation.x += (pitch - cam.rotation.x) * Math.min(1, dt); if (ms > C.over + 2500) cam.rotation.y += dt * 0.16; }
};

/** The Isleback comes down over the square, and the hero goes up its water with the carp, over its back and off the edge (missions/secrets/isle.ts). */
const isle = async ({ S, store, use }) => {
  const [{ islebackLive, isle: beast }, { visitAt, SQUARE }, { mobsQuery, ecs }] = await Promise.all(['/src/world/islebackHere.ts', '/src/world/islebackWay.ts', '/src/ecs/world.ts'].map(use));
  const visit = visitAt(1775), rb = S().playerRigidBodyRef.current, cam = S().gameCamera;
  for (const e of [...mobsQuery.entities]) if (!e.isNPC) ecs.remove(e);
  store.setState({ questSpine: { ...S().questSpine, held: true } });
  const x = SQUARE.x + 1.5, z = SQUARE.z + 10;
  rb.setTranslation({ x, y: S().getMobGroundLevel(x, z) + 1.2, z }, true); rb.setLinvel?.({ x: 0, y: 0, z: 0 }, true);
  cam.rotation.order = 'YXZ'; cam.rotation.set(0.5, 0, 0);
  islebackLive.clock = visit.at - 13;
  window.__isle = { beast, live: islebackLive, from: visit.at - 13, keys: new Set() };
  window.__film.told = () => JSON.stringify({ at: rb.translation(), beast: beast.place, solid: beast.solid, t: beast.t, gear: S().travelGear, held: S().questSpine?.held });
};
const rider = ({ S, ms }) => {
  const C = window.__isle, cam = S().gameCamera, rb = S().playerRigidBodyRef.current, p = rb.translation();
  C.live.clock = C.from + (ms / 1000) * 2.5;
  const key = (code, on) => { if (on === C.keys.has(code)) return; if (on) C.keys.add(code); else C.keys.delete(code); document.body.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code, bubbles: true })); };
  const dt = Math.min(0.1, Math.max(0, ms - (C.ms ?? 0)) / 1000); C.ms = ms;
  if (ms < 1) return;
  const up = p.y > C.beast.place.y + 4;
  if (up) C.up ??= ms;
  const on = C.up ? ms - C.up : 0, look = (yaw, pitch, k) => { const off = yaw - cam.rotation.y; cam.rotation.y += Math.atan2(Math.sin(off), Math.cos(off)) * Math.min(1, dt * k); cam.rotation.x += (pitch - cam.rotation.x) * Math.min(1, dt * k); };
  if (!C.up) { if (ms > 3200) look(0, p.y > 60 ? 0.35 : 0.12, 1.4); key('KeyW', ms > 4200 && p.y < 55); key('ShiftLeft', false); return; }
  // Over the pond, past the house and up to the gold tree, and off over the edge, looking down at the land.
  const ahead = Math.atan2(-C.beast.pose.heads.x, -C.beast.pose.heads.y);
  if (on < 3200) look(ahead, -0.08, 1.5); else if (on < 6200) look(ahead - 1.7, -0.02, 1); else if (on < 13500) look(ahead + 2.75, on < 11000 ? 0.12 : 0, 1.1); else look(ahead + Math.PI / 2, on < 16500 ? -0.25 : -0.55, 1.3);
  key('KeyW', (on > 7600 && on < 10300) || on > 14500);
  key('Space', on > 17000 && on < 17400);
};

/** The village with the player's own creatures in it: a walk among them, one that comes along, a hound that is won, and a newt that has grown. */
const pals = async ({ S, store, use }) => {
  const [{ mobsQuery, alliesQuery, ecs }, { loadCreatures }, { residents }] = await Promise.all(['/src/ecs/world.ts', '/src/creatures/creatureLoader.ts', '/src/pets/homeCreatures.ts'].map(use));
  await loadCreatures();
  for (const e of [...mobsQuery.entities]) if (!e.isNPC) ecs.remove(e);
  store.setState({ level: 8, binds: 3, controlsSeen: true, controlsCardDone: true, fieldGuide: { seen: ['scorchnewt'], bound: ['scorchnewt'] }, home: ['aurorel', 'calderox', 'cow', 'runekit', 'geodolith', 'frostkit', 'stormbell', 'pig', 'coalkid'].map((type) => ({ type })), squad: [{ type: 'scorchnewt', wins: 9 }], worldLoadedAt: Date.now() });
  const rb = S().playerRigidBodyRef.current, cam = S().gameCamera, x = -1, z = 19;
  rb.setTranslation({ x, y: S().getMobGroundLevel(x, z) + 1.2, z }, true); rb.setLinvel?.({ x: 0, y: 0, z: 0 }, true);
  cam.rotation.order = 'YXZ'; cam.rotation.set(-0.05, 0, 0);
  window.__pals = { residents, mobs: mobsQuery, allies: alliesQuery, keys: new Set() };
  window.__film.told = () => JSON.stringify({ at: rb.translation(), home: S().home, squad: S().squad, out: residents().map((r) => [r.type, +r.x.toFixed(1), +r.y.toFixed(1), +r.z.toFixed(1)]) });
};
const palling = ({ S, store, ms }) => {
  const C = window.__pals, cam = S().gameCamera, rb = S().playerRigidBodyRef.current, p = rb.translation();
  const key = (code, on) => { if (on === C.keys.has(code)) return; if (on) C.keys.add(code); else C.keys.delete(code); document.body.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code, bubbles: true })); };
  const dt = Math.min(0.1, Math.max(0, ms - (C.ms ?? 0)) / 1000); C.ms = ms;
  if (ms < 1) return;
  const look = (to, k = 2, pitch = -0.08) => { const off = Math.atan2(-(to.x - p.x), -(to.z - p.z)) - cam.rotation.y; cam.rotation.y += Math.atan2(Math.sin(off), Math.cos(off)) * Math.min(1, dt * k); cam.rotation.x += (pitch - cam.rotation.x) * Math.min(1, dt * k); };
  const friend = C.residents().find((r) => r.type === 'aurorel'), far = friend ? Math.hypot(friend.x - p.x, friend.z - p.z) : 0;
  if (ms < 5500) { look({ x: 0, z: -4 }); key('KeyW', ms > 700 && p.z > 9); return; }
  if (ms < 12000) { if (friend) { look(friend); key('KeyW', far > 3.4); if (far < 3.7 && ms > 7500) key('KeyG', true); } else { key('KeyW', false); key('KeyG', false); } return; }
  key('KeyG', false); key('KeyW', false);
  if (ms < 24000) {
    look({ x: 0, z: 40 }, 3);
    if (!C.hound && ms > 13000) { const x = p.x + 0.5, z = p.z + 6.5, id = S().spawnMob(x, z, 'duskhound'); C.hound = [...C.mobs.entities].find((e) => e.id === id); if (C.hound) { C.hound.health = C.hound.maxHealth * 0.2; C.hound.staggerUntil = Infinity; } }
    key('KeyX', ms > 15200 && ms < 17000);
    return;
  }
  const newt = [...C.allies.entities].find((a) => a.type === 'scorchnewt');
  if (newt && ms > 25000) { look(newt.position, 3); newt.creatureWins = 10; }
};

/** The last fire goes out: the village goes dark from it outward; a light is taken at the nearest shrine and carried home through who comes for it. */
const dark = async ({ S, store, use }) => {
  const [{ mobsQuery, ecs }, { nearestShrine }, { HEARTH_BRAZIER, HEARTH_Y }] = await Promise.all(['/src/ecs/world.ts', '/src/world/shrines.ts', '/src/world/homeAnchor.ts'].map(use));
  for (const e of [...mobsQuery.entities]) if (!e.isNPC) ecs.remove(e);
  const s = nearestShrine(0, 0, 40);
  store.setState({ level: 14, controlsSeen: true, controlsCardDone: true, hearthLit: true, hearthFlame: 1, isDay: false, siege: null, litShrines: [`${s.cx}_${s.cz}`] });
  const cam = S().gameCamera; cam.rotation.order = 'YXZ';
  window.__dark = { shrine: s, fire: { ...HEARTH_BRAZIER, y: HEARTH_Y }, mobs: mobsQuery, keys: new Set(), step: 0 };
  const rb = S().playerRigidBodyRef.current; rb.setTranslation({ x: HEARTH_BRAZIER.x + 2.2, y: HEARTH_Y + 1.6, z: HEARTH_BRAZIER.z + 5.6 }, true); rb.setLinvel?.({ x: 0, y: 0, z: 0 }, true);
  cam.rotation.set(0, 0.37, 0);
  window.__film.told = () => JSON.stringify({ at: rb.translation(), flame: S().hearthFlame, carried: S().lightCarried, step: window.__dark.step, day: S().isDay });
};
const darkening = ({ S, store, ms }) => {
  const C = window.__dark, cam = S().gameCamera, rb = S().playerRigidBodyRef.current, p = rb.translation();
  const key = (code, on) => { if (on === C.keys.has(code)) return; if (on) C.keys.add(code); else C.keys.delete(code); document.body.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code, bubbles: true })); };
  const dt = Math.min(0.1, Math.max(0, ms - (C.ms ?? 0)) / 1000); C.ms = ms;
  if (ms < 1) return;
  const look = (to, k = 2, pitch = -0.04) => { const off = Math.atan2(-(to.x - p.x), -(to.z - p.z)) - cam.rotation.y; cam.rotation.y += Math.atan2(Math.sin(off), Math.cos(off)) * Math.min(1, dt * k); cam.rotation.x += (pitch - cam.rotation.x) * Math.min(1, dt * k); };
  const stand = (x, y, z, to) => { rb.setTranslation({ x, y, z }, true); rb.setLinvel?.({ x: 0, y: 0, z: 0 }, true); cam.rotation.set(-0.04, Math.atan2(-(to.x - x), -(to.z - z)), 0); };
  store.setState({ playerHealth: S().maxHealth });
  const once = (n, act) => { if (C.step < n) { C.step = n; act(); } };
  if (ms < 10500) { look(C.fire, 2, 0.02); if (ms > 2600) once(1, () => store.setState({ hearthFlame: 0 })); return; }
  const s = C.shrine;
  if (ms < 18500) {
    once(2, () => stand(s.worldX + 1, s.surfaceY + 2.2, s.worldZ + 11.5, { x: s.worldX, z: s.worldZ }));
    look({ x: s.worldX, z: s.worldZ }); key('KeyW', ms > 13200 && Math.hypot(p.x - s.worldX, p.z - s.worldZ) > 7.6);
    key('KeyG', ms > 15200 && ms < 15500);
    if (ms > 16600) look({ x: p.x * 2 - s.worldX - 9, z: p.z * 2 - s.worldZ }, 2.4);
    return;
  }
  once(3, () => {
    key('KeyG', false); store.setState({ lightCarried: true });
    stand(C.fire.x + 0.6, C.fire.y + 1.6, C.fire.z + 27, C.fire);
    for (const [x, z] of [[-6, 21], [6.5, 17], [-7, 12], [8, 9], [-4, -7]]) S().spawnMob(C.fire.x + x, C.fire.z + z, 'zombie');
  });
  look(C.fire); key('ShiftLeft', ms > 20600); key('KeyW', ms > 20600 && S().lightCarried && Math.hypot(p.x - C.fire.x, p.z - C.fire.z) > 3);
};

/** A gold chest on open grass: walked up to, and opened; or, `wakes`, one that is none. */
const chest = async ({ S, store, use }, wakes = false) => {
  const [{ mobsQuery, ecs }, { kindAt, bitesAt }, { surfaceBlockAt }, { emit }] = await Promise.all(['/src/ecs/world.ts', '/src/drops/chestFind.ts', '/src/world/climate.ts', '/src/game/eventBus.ts'].map(use));
  for (const e of [...mobsQuery.entities]) if (!e.isNPC) ecs.remove(e);
  const high = (x, z) => surfaceBlockAt(x, z).surfaceY;
  let at = null, best = 9;
  for (let x = -110; x <= 110; x++) for (let z = 40; z <= 120; z++) {
    if (wakes ? bitesAt(x, z, S().worldSeed) !== 'lockjaw' : kindAt(x, z, S().worldSeed) !== 'gold' || bitesAt(x, z, S().worldSeed)) continue;
    const y = high(x, z), rough = Math.max(...[[0, 3], [0, 6], [0, 9], [0, 12], [3, 3], [-3, 3], [0, -4], [4, 0], [-4, 0]].map(([a, b]) => Math.abs(high(x + a, z + b) - y)));
    if (y > 40 && rough < best) { best = rough; at = { x, y, z }; }
  }
  store.setState({ level: 14, nightCount: 3, controlsSeen: true, controlsCardDone: true, hearthLit: true, hearthFlame: 1, firstChestOpened: true });
  window.__chest = { at, mobs: mobsQuery, ecs };
  const rb = S().playerRigidBodyRef.current; rb.setTranslation({ x: at.x + 0.8, y: at.y + 2.4, z: at.z + 11 }, true); rb.setLinvel?.({ x: 0, y: 0, z: 0 }, true);
  const cam = S().gameCamera; cam.rotation.order = 'YXZ'; cam.rotation.set(-0.06, 0.05, 0);
  setTimeout(() => emit('chestLies', at.x, at.z, 77), 3000);
  window.__film.told = () => JSON.stringify({ at, rough: best, me: rb.translation(), shut: S().treasureChestsList.length, open: S().chestsOpened.length, coins: S().coins });
};
const opening = ({ S, ms }) => {
  const C = window.__chest, cam = S().gameCamera, p = S().playerRigidBodyRef.current.translation(), dt = Math.min(0.1, Math.max(0, ms - (C.ms ?? 0)) / 1000); C.ms = ms;
  for (const e of [...C.mobs.entities]) if (!e.isNPC) C.ecs.remove(e);
  const key = (code, on) => { if (on === !!C[code]) return; C[code] = on; document.body.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code, bubbles: true })); };
  if (ms < 1) return;
  const there = Math.hypot(p.x - C.at.x, p.z - C.at.z) < 3.5, off = Math.atan2(-(C.at.x - p.x), -(C.at.z - p.z)) + (there ? 0.42 : 0) - cam.rotation.y; // past the hero's shoulder
  cam.rotation.y += Math.atan2(Math.sin(off), Math.cos(off)) * Math.min(1, dt * 2); cam.rotation.x += (-0.1 - cam.rotation.x) * Math.min(1, dt * 2);
  key('KeyW', ms > 700 && Math.hypot(p.x - C.at.x, p.z - C.at.z) > 3.4);
  key('KeyG', ms > 4200 && ms < 4500);
};

/** It snores; it is opened; it opens the hero back, and gives up what it ate. */
const waking = ({ S, store, ms }) => {
  const C = window.__chest, cam = S().gameCamera, p = S().playerRigidBodyRef.current.translation(), dt = Math.min(0.1, Math.max(0, ms - (C.ms ?? 0)) / 1000); C.ms = ms;
  const it = [...C.mobs.entities].find((e) => e.type === 'lockjaw' && e.isAggro);
  for (const e of [...C.mobs.entities]) if (!e.isNPC && e !== it) C.ecs.remove(e);
  if (ms < 1) return;
  store.setState({ playerHealth: Math.max(S().playerHealth, S().maxHealth * 0.6) });
  const key = (code, on) => { if (on === !!C[code]) return; C[code] = on; document.body.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code, bubbles: true })); };
  const to = it?.position ?? C.at, far = Math.hypot(p.x - to.x, p.z - to.z), off = Math.atan2(-(to.x - p.x), -(to.z - p.z)) + (far < 5.6 ? 0.36 : 0) - cam.rotation.y;
  cam.rotation.y += Math.atan2(Math.sin(off), Math.cos(off)) * Math.min(1, dt * 3); cam.rotation.x += (-0.12 - cam.rotation.x) * Math.min(1, dt * 2);
  key('KeyW', !it && far > (ms < 7000 ? 3.5 : 2.2)); key('KeyG', ms > 8600 && ms < 8800);
  // It bites twice before the hero has had enough of it.
  if (it && !C.woke) C.woke = ms;
  if (it && ms > C.woke + 3600) { if (it.health > 40) it.health = 40; const swing = Math.floor((ms - C.woke) / 420) % 2 === 0; if (swing !== !!C.swing) { C.swing = swing; if (swing) S().pressPrimary(0, 'mouse'); else S().releasePrimary('mouse'); } }
};

/** What a weapon does that no other does (game/wonders.ts), one after another: `ms` to stand, the blow each answers, and who stands before the hero. */
const wonders = async ({ S, store, use, clock }) => {
  const [{ mobsQuery, ecs }, { useWonderNews }, { GameMethods }] = await Promise.all(['/src/ecs/world.ts', '/src/ui/wonderNews.ts', '/src/GameMethods.ts'].map(use));
  for (const e of [...mobsQuery.entities]) if (!e.isNPC) ecs.remove(e);
  useWonderNews.setState({ waiting: [], up: null });
  store.setState((s) => ({ ambientGroups: { place: () => null }, _spawnTime: 0, level: 12, equipment: { ...s.equipment, weapon: 'Everfrost' }, maxHealth: 400, playerHealth: 400, mana: s.maxMana, controlsSeen: true, controlsCardDone: true }));
  const at = { x: 90, z: -64 }, rb = S().playerRigidBodyRef.current;
  rb.setTranslation({ x: at.x, y: S().getMobGroundLevel(at.x, at.z) + 1.6, z: at.z }, true);
  const cam = S().gameCamera; cam.rotation.order = 'YXZ'; cam.rotation.set(-0.14, 0.08, 0);
  for (let i = 0; i < 20; i++) await clock.step(33);
  const acts = window.__wonders ?? ['moonfall:last', 'riptide:great', 'smallwonder:great', 'longarm:last', 'bellringer:great', 'dragonbreath:great', 'bubble:parry', 'porcupine:parry', 'shackle:last', 'broadside:great', 'firework:kill', 'irongarden:kill'];
  window.__act = { ms: 0, at, acts: acts.map((a) => a.split(':')), i: -1, foes: [], mobs: mobsQuery, ecs, said: [], GameMethods };
  window.__film.told = () => window.__act.said.join('\n');
};
const wondering = ({ S, store, ms }) => {
  const WONDER_MS = 3400, A = window.__act, s = S(), rb = s.playerRigidBodyRef.current, cam = s.gameCamera, i = Math.floor(ms / WONDER_MS), t = ms - i * WONDER_MS;
  if (ms < 1) return;
  store.setState({ playerHealth: s.maxHealth });
  const press = () => { s.pressPrimary(0, 'mouse'); A.down = true; }, lift = () => { s.releasePrimary('mouse'); A.down = false; };
  if (i !== A.i && A.acts[i]) {
    A.i = i; A.n = 0; A.did = false;
    if (A.down) lift();
    for (const e of [...A.mobs.entities]) if (!e.isNPC) A.ecs.remove(e);
    store.setState({ wonders: { known: { [A.acts[i][0]]: 3 }, on: { Everfrost: [A.acts[i][0]] } } });
    rb.setTranslation({ x: A.at.x, y: s.getMobGroundLevel(A.at.x, A.at.z) + 1.2, z: A.at.z }, true); rb.setLinvel?.({ x: 0, y: 0, z: 0 }, true);
    cam.rotation.set(-0.14, 0.08, 0);
    A.foes = [[0, 2.7], [-1.5, 3.9], [1.5, 3.7], [0.4, 5.4]].map(([side, far]) => {
      const a = 0.08, x = A.at.x - Math.sin(a) * far + Math.cos(a) * side, z = A.at.z - Math.cos(a) * far - Math.sin(a) * side;
      const id = s.spawnMob(x, z, side ? 'zombie' : 'skeleton'), e = [...A.mobs.entities].find((m) => m.id === id);
      if (e) { e.health = e.maxHealth = A.acts[i][1] === 'kill' ? 30 : 4000; Object.assign(e, { speed: 0, damage: 0, readyAt: 1e15, againAt: 1e15 }); }
      return e;
    }).filter(Boolean);
    A.said.push(`${i} ${A.acts[i]} ${A.foes.length}`);
  }
  const how = A.acts[i]?.[1];
  if (how === 'last' || how === 'kill') { const beat = Math.floor((t - 350) / 170); if (t > 350 && A.n < 8 && beat > (A.beat ?? -1) % 1000) { A.beat = beat; A.n += 1; if (A.n % 2) press(); else lift(); } if (t < 300) A.beat = -1; }
  if (how === 'great') { if (t > 700 && t < 1300 && !A.down) press(); if (t > 1400 && A.down) lift(); }
  if (how === 'parry' && t > 500 && !A.did) { A.did = true; A.GameMethods.powers?.parried(A.foes[0]); }
};

/** Every element held, before four who stand still: the ridge of ice, the stone torn out of an empty field and thrown, the fire and the storm. */
const spells = `async (o) => {
  const P = await o.use('/src/powers/spells.ts');
  o.store.setState((s) => ({ runeBook: { ...s.runeBook, open: ['fire', 'frost', 'storm', 'void'] } }));
  await (${wonders})(o);
  Object.assign(window.__act, { P, acts: [['frost', 'foes', 900], ['void', 'none', 2200], ['fire', 'foes', 900], ['storm', 'foes', 900], ['frost', 'foes', 900]] });
}`;
const spelling = ({ S, store, ms }) => {
  const EACH_MS = 4600, A = window.__act, s = S(), i = Math.floor(ms / EACH_MS), t = ms - i * EACH_MS, act = A.acts[i];
  if (ms < 1 || !act) return;
  store.setState({ playerHealth: s.maxHealth, mana: s.maxMana });
  if (i !== A.i) {
    A.i = i; A.held = A.done = false;
    for (const e of [...A.mobs.entities]) if (!e.isNPC) A.ecs.remove(e);
    s.playerRigidBodyRef.current.setTranslation({ x: A.at.x, y: s.getMobGroundLevel(A.at.x, A.at.z) + 1.2, z: A.at.z }, true);
    s.gameCamera.rotation.set(-0.14, 0.08, 0);
    if (act[1] === 'foes') for (const [side, far] of [[0, 6], [-1.6, 7.4], [1.7, 7.2], [0.3, 9.5]]) {
      const a = 0.08, id = s.spawnMob(A.at.x - Math.sin(a) * far + Math.cos(a) * side, A.at.z - Math.cos(a) * far - Math.sin(a) * side, side ? 'zombie' : 'skeleton'), e = [...A.mobs.entities].find((m) => m.id === id);
      if (e) { e.health = e.maxHealth = 260; Object.assign(e, { speed: 0, damage: 0, readyAt: 1e15, againAt: 1e15 }); }
    }
  }
  if (t > 600 && !A.held) { A.held = true; A.P.press(act[0]); }
  if (t > 600 + act[2] && A.held && !A.done) { A.done = true; A.P.release(act[0]); }
};

/** Three crates of the bag before the hero, broken open: a common one, a legendary one and a mythic one (night/crateBreak.ts). */
const crates = async ({ S, store, use, clock }) => {
  const [{ mobsQuery, ecs, cratesQuery }, { GameMethods }] = await Promise.all(['/src/ecs/world.ts', '/src/GameMethods.ts'].map(use));
  for (const e of [...mobsQuery.entities]) if (!e.isNPC) ecs.remove(e);
  store.setState((s) => ({ ambientGroups: { place: () => null }, _spawnTime: 0, level: 6, controlsSeen: true, controlsCardDone: true, fightSize: 0, inventory: { ...s.inventory, blocks: { ...s.inventory.blocks, 'Weapon Crate': 3 } }, crates: { opened: 4, gift: false, rare: 0, legendary: 0, mythic: 0 } }));
  const at = { x: -26, z: 44 }, rb = S().playerRigidBodyRef.current;
  rb.setTranslation({ x: at.x, y: S().getMobGroundLevel(at.x, at.z) + 1.6, z: at.z }, true);
  const cam = S().gameCamera; cam.rotation.order = 'YXZ'; cam.rotation.set(-0.22, -0.46, 0);
  for (let i = 0; i < 20; i++) await clock.step(33);
  window.__crates = { all: cratesQuery, GameMethods, said: [], i: 0, next: 0 };
  window.__film.told = () => window.__crates.said.join('\n');
};
const breaking = ({ S, store, ms }) => {
  const C = window.__crates, s = S(), cam = s.gameCamera;
  if (ms < 1) return;
  if (!C.laid && ms > 300) { C.laid = true; C.said.push(`laid ${C.GameMethods.layCrates()}`); }
  if (C.down && ms > C.down + 60) { s.releasePrimary('mouse'); C.down = 0; }
  const p = s.playerRigidBodyRef.current.translation(), all = [...C.all.entities].filter((c) => c.landedAt !== undefined).sort((a, b) => a.id - b.id), open = all.find((c) => c.strike?.burstAt !== undefined && c.age - c.strike.burstAt < 2.2), it = open ?? all.find((c) => !c.strike?.burstAt);
  if (!it || ms < 1500) return;
  const off = Math.atan2(-(it.position.x - p.x), -(it.position.z - p.z)) - cam.rotation.y + 0.2, d = Math.atan2(Math.sin(off), Math.cos(off)); cam.rotation.y += d * 0.12;
  if (open || C.down || Math.abs(d) > 0.15 || ms < C.next) return;
  if (!it.strike) store.setState({ crates: { ...s.crates, owed: [['common'], ['legendary'], ['mythic']][C.i++] ?? [] } });
  s.pressPrimary(0, 'mouse'); C.down = ms; C.next = ms + 620;
  C.said.push(`${Math.round(ms)} ${it.id} ${it.strike?.n ?? 0} ${it.strike?.won.weapon.name ?? ''}`);
};

/** What a new player's first evening holds: a crate won far off comes hopping to its player and is struck open, and a creature of theirs comes to the hand that waits for it. */
const evening = async ({ S, store, use }) => {
  const [{ mobsQuery, alliesQuery, cratesQuery, ecs }, { loadCreatures }, { GameMethods }] = await Promise.all(['/src/ecs/world.ts', '/src/creatures/creatureLoader.ts', '/src/GameMethods.ts'].map(use));
  await loadCreatures();
  for (const e of [...mobsQuery.entities]) if (!e.isNPC) ecs.remove(e);
  store.setState((s) => ({ ambientGroups: { place: () => null }, _spawnTime: 0, level: 5, controlsSeen: true, controlsCardDone: true, squad: [{ type: 'jackalumen', wins: 3 }], inventory: { ...s.inventory, blocks: { ...s.inventory.blocks, 'Weapon Crate': 1 } }, crates: { opened: 4, gift: false, rare: 0, legendary: 0, mythic: 0, owed: ['legendary'] } }));
  const rb = S().playerRigidBodyRef.current, cam = S().gameCamera, x = -1, z = 19;
  rb.setTranslation({ x, y: S().getMobGroundLevel(x, z) + 1.2, z }, true); rb.setLinvel?.({ x: 0, y: 0, z: 0 }, true);
  cam.rotation.order = 'YXZ'; cam.rotation.set(-0.1, 0, 0);
  window.__evening = { mobs: mobsQuery, allies: alliesQuery, crates: cratesQuery, GameMethods, ecs, said: [] };
  window.__film.told = () => JSON.stringify({ said: window.__evening.said, at: rb.translation(), allies: [...alliesQuery.entities].map((a) => [a.type, a.position.x, a.position.z]) });
};
const evenings = ({ S, ms }) => {
  const C = window.__evening, s = S(), cam = s.gameCamera, p = s.playerRigidBodyRef.current.translation(), dt = Math.min(0.1, Math.max(0, ms - (C.ms ?? 0)) / 1000); C.ms = ms;
  for (const e of [...C.mobs.entities]) if (!e.isNPC && !e.passive) C.ecs.remove(e);
  if (ms < 1) return;
  const look = (to, k = 2.4, pitch = -0.12, by = 0.3) => { const off = Math.atan2(-(to.x - p.x), -(to.z - p.z)) + by - cam.rotation.y, d = Math.atan2(Math.sin(off), Math.cos(off)); cam.rotation.y += d * Math.min(1, dt * k); cam.rotation.x += (pitch - cam.rotation.x) * Math.min(1, dt * k); return Math.abs(d); };
  if (!C.laid && ms > 300) {
    C.laid = true; C.said.push(`laid ${C.GameMethods.layCrates()}`);
    for (const c of C.crates.entities) { c.position.x = p.x + 5; c.position.z = p.z - 9.5; c.position.y = s.getMobGroundLevel(p.x + 5, p.z - 9.5) + 1.4; }
  }
  if (C.down && ms > C.down + 60) { s.releasePrimary('mouse'); C.down = 0; }
  const all = [...C.crates.entities], it = all[0], far = it && Math.hypot(it.position.x - p.x, it.position.z - p.z), burst = it?.strike?.burstAt !== undefined;
  if (burst && !C.open) { C.open = ms; C.said.push(`open ${Math.round(ms)}`); }
  if (!C.open || ms < C.open + 3800) {
    if (!it) return;
    const off = look(it.position);
    if (burst || C.down || off > 0.3 || far > 2.7 || it.hop || ms < (C.next ?? 0)) return;
    s.pressPrimary(0, 'mouse'); C.down = ms; C.next = ms + 620; C.said.push(`blow ${Math.round(ms)} ${far.toFixed(1)}`);
    return;
  }
  const pal = [...C.allies.entities][0], offer = C.GameMethods.mission?.pat?.offer?.();
  if (!pal) return;
  look(pal.position, 2.4, -0.16, C.pat ? 0.3 : 0);
  if (offer && !C.seen) { C.seen = ms; C.said.push(`offer ${Math.round(ms)}`); }
  if (C.seen && ms > C.seen + 1100 && !C.pat) { C.pat = ms; document.body.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyG', bubbles: true })); C.said.push(`pat ${Math.round(ms)}`); }
  if (C.pat && ms > C.pat + 200 && !C.up) { C.up = true; document.body.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyG', bubbles: true })); }
};

/** One flight of the Lantern Road (missions/lanterns): up from the gate by the lantern's handle, the first island fought under the laws of that day, a power taken, and on
 *  through the air to the next. */
const road = async ({ S, store, use, clock }) => {
  const [{ missionRuns }, { mobsQuery, ecs }] = await Promise.all(['/src/missions/live.ts', '/src/ecs/world.ts'].map(use));
  while (!missionRuns().lanterns?.site()) await clock.step(50);
  const run = missionRuns().lanterns, rb = S().playerRigidBodyRef.current, cam = S().gameCamera;
  for (const e of [...mobsQuery.entities]) if (!e.isNPC) ecs.remove(e);
  store.setState((s) => ({
    ambientGroups: { place: () => null }, _spawnTime: 0, level: 12, equipment: { ...s.equipment, weapon: 'Everfrost' }, maxHealth: 400, playerHealth: 400, mana: s.maxMana, controlsSeen: true, controlsCardDone: true,
    coach: null, hearthLit: true, hearthFlame: 1, questSpine: { ...s.questSpine, held: true }, wonders: { known: { riptide: 3 }, on: { Everfrost: ['riptide'] } },
  }));
  run.ask('heard');
  const post = run.post(), site = run.site(), a = (site.turn * Math.PI) / 2, { mid } = run.isles()[0];
  const first = { x: site.x + mid.x * Math.cos(a) + mid.z * Math.sin(a), y: site.floor + mid.h, z: site.z - mid.x * Math.sin(a) + mid.z * Math.cos(a) }, yaw = Math.atan2(post.x - first.x, post.z - first.z);
  rb.setTranslation({ x: post.x + Math.sin(yaw) * 2.4, y: post.y + 1.2, z: post.z + Math.cos(yaw) * 2.4 }, true); rb.setLinvel?.({ x: 0, y: 0, z: 0 }, true);
  cam.rotation.order = 'YXZ'; cam.rotation.set(0.12, yaw, 0);
  for (let i = 0; i < 30; i++) await clock.step(33);
  window.__road = { run, said: [], last: '' };
  window.__fight = { ms: 0, foes: [], waves: [], keys: new Set(), down: false, mobs: mobsQuery };
  window.__film.told = () => window.__road.said.join('\n');
};
const flight = `(o) => {
  const F = window.__fight, R = window.__road, s = o.S(), cam = s.gameCamera, at = s.playerRigidBodyRef.current.translation(), dt = Math.min(0.1, Math.max(0, o.ms - F.ms) / 1000);
  if (o.ms < 1) return;
  const rec = R.run.record().run, now = [rec?.at, rec?.phase, !!R.run.ride()].join(' ');
  if (now !== R.last) { R.last = now; R.said.push(Math.round(o.ms) + ' ' + now); }
  const key = (code, on) => { if (on === F.keys.has(code)) return; if (on) F.keys.add(code); else F.keys.delete(code); document.body.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code, bubbles: true })); };
  const look = (p, up, by) => { const off = Math.atan2(at.x - p.x, at.z - p.z) - cam.rotation.y; cam.rotation.y += Math.atan2(Math.sin(off), Math.cos(off)) * Math.min(1, dt * by); cam.rotation.x += (up - cam.rotation.x) * Math.min(1, dt * by); };
  const done = () => { for (const code of [...F.keys]) key(code, false); if (F.down) { s.releasePrimary('mouse'); F.down = false; } F.ms = o.ms; };
  o.store.setState({ playerHealth: Math.max(s.playerHealth, s.maxHealth * 0.6) });
  if (R.run.ride()) { done(); return; }
  if (!rec) { cam.rotation.x += (0.34 - cam.rotation.x) * Math.min(1, dt * 1.4); F.ms = o.ms; if (o.ms > 2200 && !R.took) { R.took = true; R.run.use(); } return; }
  for (const e of F.mobs.entities) if (e.mission === 'lanterns' && e.health > 0 && !F.foes.some(([m]) => m === e)) F.foes.push([e, e.position.x, e.position.z]);
  if (rec.phase === 'trial') { (${dueller})(o); return; }
  done();
  const offer = R.run.offers()[1], way = R.run.ways().at(-1);
  if (offer) { R.rose ??= o.ms; look(offer, -0.12, 4); if (o.ms > R.rose + 1900) { R.rose = undefined; R.run.use(); } } else if (way) { R.came ??= o.ms; look(way, 0.06, 3); key('KeyW', o.ms > R.came + 1500); }
}`;

/** Two of the beasts have wings (powers/soar.ts): a dragon up from the village gate and round over the valley, down again, and up once more as the hawk. */
const wings = async ({ S, store, use, clock }) => {
  const { mobsQuery, ecs } = await use('/src/ecs/world.ts'), rb = S().playerRigidBodyRef.current, cam = S().gameCamera, x = -4, z = 30;
  for (const e of [...mobsQuery.entities]) if (!e.isNPC && !e.passive) ecs.remove(e);
  store.setState((s) => ({ ambientGroups: { place: () => null }, _spawnTime: 0, level: 5, ember: 100, activeSpell: 'fireball', controlsSeen: true, controlsCardDone: true, coach: null, hearthLit: true, hearthFlame: 1, questSpine: { ...s.questSpine, held: true } }));
  rb.setTranslation({ x, y: S().getMobGroundLevel(x, z) + 1.2, z }, true); rb.setLinvel?.({ x: 0, y: 0, z: 0 }, true);
  cam.rotation.order = 'YXZ'; cam.rotation.set(-0.05, 0, 0);
  for (let i = 0; i < 20; i++) await clock.step(33);
  window.__wings = { keys: new Set(), ms: 0, said: [] };
  window.__film.told = () => window.__wings.said.join('\n');
};
const winging = ({ S, store, ms }) => {
  const C = window.__wings, s = S(), cam = s.gameCamera, p = s.playerRigidBodyRef.current.translation(), dt = Math.min(0.1, Math.max(0, ms - C.ms) / 1000); C.ms = ms;
  if (ms < 1) return;
  const key = (code, on) => { if (on === C.keys.has(code)) return; if (on) C.keys.add(code); else C.keys.delete(code); document.body.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code, key: code === 'Space' ? ' ' : code.slice(-1), bubbles: true })); };
  const within = (a, b) => ms > a * 1000 && ms < b * 1000, high = p.y - s.getMobGroundLevel(p.x, p.z);
  if (Math.floor(ms / 1000) !== C.at) { C.at = Math.floor(ms / 1000); C.said.push(`${C.at} ${s.activeBeastForm} high ${high.toFixed(1)} at ${p.x.toFixed(0)} ${p.z.toFixed(0)}`); }
  if (ms > 16800 && !C.bird) { C.bird = true; s.exitBeastForm(); store.setState({ ember: 100, activeSpell: 'lightning' }); }
  key('KeyR', within(0.5, 0.7) || within(17.2, 17.4));
  key('KeyW', within(2.4, 16.4) || within(19.2, 40));
  key('Space', within(2.6, 6.4) || within(8.6, 10) || within(19.3, 24) || within(27, 28.2));
  const dives = within(12.6, 16.4), up = dives ? -0.62 : within(3, 7) || within(19.6, 24) ? -0.2 : within(24.5, 27) ? -0.34 : -0.14;
  cam.rotation.x += (up - cam.rotation.x) * Math.min(1, dt * 1.6);
  const turn = within(6, 12.4) ? 0.24 : within(22, 31) ? -0.22 : 0;
  C.turn = (C.turn ?? 0) + (turn - (C.turn ?? 0)) * Math.min(1, dt * 1.5); cam.rotation.y += C.turn * dt;
};

/** The first minute's small dragon: from behind the village up over its roofs, on to the wave that never fell, and along its face (world/standingWave.ts). */
const overTheRoofs = async ({ S, store, use, clock }) => {
  const [{ mobsQuery, ecs }, { waveHere }, { fromWave }] = await Promise.all(['/src/ecs/world.ts', '/src/world/standingWaveHere.ts', '/src/world/standingWave.ts'].map(use)), rb = S().playerRigidBodyRef.current, cam = S().gameCamera;
  for (const e of [...mobsQuery.entities]) if (!e.isNPC && !e.passive) ecs.remove(e);
  store.setState((s) => ({ ambientGroups: { place: () => null }, _spawnTime: 0, level: 5, ember: 100, activeSpell: 'fireball', controlsSeen: true, controlsCardDone: true, coach: null, hearthLit: true, hearthFlame: 1, questSpine: { ...s.questSpine, held: true } }));
  for (let i = 0; i < 1200 && !waveHere(); i++) await clock.step(50);
  const w = waveHere(), far = Math.hypot(w.x, w.z), x = (-w.x / far) * 26 - (w.z / far) * 4, z = 6 + (-w.z / far) * 26 + (w.x / far) * 4, yaw = Math.atan2(-w.x, -w.z), pass = [[-30, 62], [-6, 29], [80, 17]];
  rb.setTranslation({ x, y: S().getMobGroundLevel(x, z) + 1.2, z }, true); rb.setLinvel?.({ x: 0, y: 0, z: 0 }, true);
  cam.rotation.order = 'YXZ'; cam.rotation.set(-0.02, yaw, 0);
  for (let i = 0; i < 20; i++) await clock.step(33);
  window.__roofs = { keys: new Set(), ms: 0, said: [`wave ${JSON.stringify(w)} ${far.toFixed(0)} m`], way: pass.map(([a, b]) => fromWave(w, [a, 0, b])), turn: 0 };
  window.__film.told = () => window.__roofs.said.join('\n');
};
const roofing = ({ S, ms }) => {
  const C = window.__roofs, s = S(), cam = s.gameCamera, p = s.playerRigidBodyRef.current.translation(), dt = Math.min(0.1, Math.max(0, ms - C.ms) / 1000); C.ms = ms;
  if (ms < 1) return;
  const key = (code, on) => { if (on === C.keys.has(code)) return; if (on) C.keys.add(code); else C.keys.delete(code); document.body.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code, key: code === 'Space' ? ' ' : code.slice(-1), bubbles: true })); };
  const ground = Math.max(s.getMobGroundLevel(p.x, p.z), 0), at = C.way[0], left = at ? Math.hypot(at[0] - p.x, at[2] - p.z) : 0;
  if (Math.floor(ms / 1000) !== C.at) { C.at = Math.floor(ms / 1000); C.said.push(`${C.at} ${s.activeBeastForm} at ${p.x.toFixed(0)} ${p.y.toFixed(0)} ${p.z.toFixed(0)} over ${ground.toFixed(0)}, ${left.toFixed(0)} m to go`); }
  key('KeyR', ms > 400 && ms < 600);
  key('KeyW', ms > 2400);
  const wants = ms < 8000 ? 19 : C.way.length > 1 ? 30 : 21;
  C.ups = ms > 1400 && (C.ups ? p.y - ground < wants + 2 : p.y - ground < wants - 2);
  key('Space', C.ups);
  if (!at) return;
  if (left < 26 && C.way.length > 1) C.way.shift();
  const off = ((Math.atan2(-(at[0] - p.x), -(at[2] - p.z)) - cam.rotation.y + Math.PI * 3) % (Math.PI * 2)) - Math.PI, most = 0.55;
  C.turn += (Math.max(-most, Math.min(most, off * 1.1)) * (ms > 3600 ? 1 : 0) - C.turn) * Math.min(1, dt * 1.6);
  cam.rotation.y += C.turn * dt;
  const up = ms < 1500 ? -0.02 : ms < 7000 ? -0.24 : C.way.length > 2 ? -0.1 : C.way.length > 1 ? 0.04 : 0.1;
  cam.rotation.x += (up - cam.rotation.x) * Math.min(1, dt * 1.3);
};

/** The ship in the great wave is melted free (missions/secrets/icebound.ts): three fires from the ice under her, and then the game's own film of how she goes. */
const unfreezing = async ({ S, store, use, clock }) => {
  const [{ mobsQuery, ecs }, { waveHere }, { fromWave }, { berthIn }] = await Promise.all(['/src/ecs/world.ts', '/src/world/standingWaveHere.ts', '/src/world/standingWave.ts', '/src/ship/caught.ts'].map(use)), rb = S().playerRigidBodyRef.current, cam = S().gameCamera;
  for (const e of [...mobsQuery.entities]) if (!e.isNPC && !e.passive) ecs.remove(e);
  store.setState((s) => ({ ambientGroups: { place: () => null }, _spawnTime: 0, level: 9, mana: s.maxMana, activeSpell: 'fireball', controlsSeen: true, controlsCardDone: true, coach: null, hearthLit: true, hearthFlame: 1, questSpine: { ...s.questSpine, held: true } }));
  for (let i = 0; i < 1200 && !waveHere(); i++) await clock.step(50);
  const w = waveHere(), her = berthIn(w).at, [x, y, z] = fromWave(w, [-7, 3, 16]), yaw = Math.atan2(-(her.x - x), -(her.z - z));
  for (let i = 0; i < 60; i++) { rb.setTranslation({ x, y: y + 1, z }, true); rb.setLinvel?.({ x: 0, y: 0, z: 0 }, true); await clock.step(50); } // until its ice is solid
  cam.rotation.order = 'YXZ'; cam.rotation.set(Math.atan2(her.y - y - 3, Math.hypot(her.x - x, her.z - z)), yaw, 0);
  for (let i = 0; i < 40; i++) await clock.step(33);
  window.__unfrozen = { said: [`wave ${JSON.stringify(w)}`], keys: new Set() };
  window.__film.told = () => window.__unfrozen.said.join('\n');
};
const melting = ({ S, ms }) => {
  const C = window.__unfrozen, s = S(), key = (code, on) => { if (on === C.keys.has(code)) return; if (on) C.keys.add(code); else C.keys.delete(code); document.body.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code, key: code.slice(-1), bubbles: true })); };
  key('Digit1', [900, 2900, 4900].some((t) => ms > t && ms < t + 120));
  if (Math.floor(ms / 1000) !== C.at) { C.at = Math.floor(ms / 1000); const p = s.playerRigidBodyRef.current.translation(); C.said.push(`${C.at} at ${p.x.toFixed(0)} ${p.y.toFixed(0)} ${p.z.toFixed(0)}, sail ${!!s.travelGear.skysail}, film ${!!s.missionShot}`); }
};

/** And what she leaves: the hero's own ship goes up from the village square, and out over the land to the wave. */
const goesUp = async ({ S, store, use, clock }) => {
  const [{ mobsQuery, ecs }, { GameMethods }, { waveHere }, { fromWave }] = await Promise.all(['/src/ecs/world.ts', '/src/GameMethods.ts', '/src/world/standingWaveHere.ts', '/src/world/standingWave.ts'].map(use)), cam = S().gameCamera;
  for (const e of [...mobsQuery.entities]) if (!e.isNPC && !e.passive) ecs.remove(e);
  for (let i = 0; i < 1200 && !(waveHere() && GameMethods.ship); i++) await clock.step(50);
  const w = waveHere(), yaw = Math.atan2(-w.x, -w.z), at = [Math.sin(yaw) * 6 + 7, 59, Math.cos(yaw) * 6 - 2, yaw];
  store.setState((s) => ({
    ambientGroups: { place: () => null }, _spawnTime: 0, level: 9, travelGear: { ...s.travelGear, skysail: true }, ship: { ...(s.ship ?? GameMethods.ship.hull()), up: [...at, 1] }, worldLoadedAt: Number(s.worldLoadedAt) + 1,
    controlsSeen: true, controlsCardDone: true, coach: null, hearthLit: true, hearthFlame: 1, questSpine: { ...s.questSpine, held: true },
  }));
  cam.rotation.order = 'YXZ'; cam.rotation.set(-0.1, yaw, 0);
  for (let i = 0; i < 60; i++) await clock.step(33);
  window.__goesUp = { ms: 0, ship: GameMethods.ship, to: fromWave(w, [62, 0, -6]), keys: new Set(), said: [`aboard ${GameMethods.ship.aboard()}`] };
  window.__film.told = () => window.__goesUp.said.join('\n');
};
const flying = ({ S, ms }) => {
  const C = window.__goesUp, s = S(), cam = s.gameCamera, h = C.ship.hull(), dt = Math.min(0.1, Math.max(0, ms - C.ms) / 1000); C.ms = ms;
  const key = (code, on) => { if (on === C.keys.has(code)) return; if (on) C.keys.add(code); else C.keys.delete(code); document.body.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code, key: code === 'Space' ? ' ' : code.slice(3).toLowerCase(), bubbles: true })); };
  if (Math.floor(ms / 1000) !== C.at) { C.at = Math.floor(ms / 1000); C.said.push(`${C.at} ${s.shipState} at ${h.x.toFixed(0)} ${h.y.toFixed(0)} ${h.z.toFixed(0)}`); }
  key('KeyG', ms > 300 && ms < 500);
  key('Space', ms > 1300 && ms < 6200);
  key('KeyW', ms > 3600);
  const off = ((Math.atan2(-(C.to[0] - h.x), -(C.to[2] - h.z)) - h.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI, turns = ms > 5200 && ms < 15_000 ? off : ms >= 15_000 ? 1 : 0;
  key('KeyA', turns > 0.06); key('KeyD', turns < -0.06);
  // Round her side as she goes, and back behind her.
  const round = ms < 7000 ? 0 : Math.sin(Math.min(1, (ms - 7000) / 9000) * Math.PI) * 1.25;
  cam.rotation.y += (round - (C.round ?? 0)); C.round = round;
  cam.rotation.x += (-0.16 - cam.rotation.x) * Math.min(1, dt * 1.2);
};

/** The sword a player wakes with, at dusk before the fire, as the dark makes it stronger: +4, and its four marks (game/plus.ts, render/BladeLife.tsx). */
const marks = async ({ S, store, use, clock }) => {
  const [{ mobsQuery, ecs }, { HEARTH_BRAZIER: fire }] = await Promise.all(['/src/ecs/world.ts', '/src/world/homeAnchor.ts'].map(use)), rb = S().playerRigidBodyRef.current, cam = S().gameCamera, x = fire.x + 1.5, z = fire.z + 7;
  for (const e of [...mobsQuery.entities]) if (!e.isNPC && !e.passive) ecs.remove(e);
  store.setState((s) => ({
    ambientGroups: { place: () => null }, _spawnTime: 0, level: 12, equipment: { ...s.equipment, weapon: 'Iron Sword' }, weaponTemper: { 'Iron Sword': 4 }, controlsSeen: true, controlsCardDone: true, coach: null,
    hearthLit: true, hearthFlame: 1, questSpine: { ...s.questSpine, held: true },
  }));
  rb.setTranslation({ x, y: S().getMobGroundLevel(x, z) + 1.2, z }, true); rb.setLinvel?.({ x: 0, y: 0, z: 0 }, true);
  cam.rotation.order = 'YXZ'; cam.rotation.set(-0.08, -0.35, 0);
  for (let i = 0; i < 20; i++) await clock.step(33);
  window.__marks = { ms: 0, next: 900, down: 0 };
};
const marking = ({ S, store, ms }) => {
  const M = window.__marks, s = S(), cam = s.gameCamera, dt = Math.min(0.1, Math.max(0, ms - M.ms) / 1000), plus = ms < 2600 ? 4 : ms < 6000 ? 5 : ms < 9400 ? 10 : ms < 12800 ? 15 : 20; M.ms = ms;
  if (s.weaponTemper['Iron Sword'] !== plus) store.setState({ weaponTemper: { 'Iron Sword': plus } });
  cam.rotation.y += 0.07 * dt;
  if (M.down && ms > M.down + 70) { s.releasePrimary('mouse'); M.down = 0; }
  const since = ms - (plus === 4 ? 0 : plus === 5 ? 2600 : plus === 10 ? 6000 : plus === 15 ? 9400 : 12800);
  if (ms > M.next && since > 900 && since < 2700) { s.pressPrimary(0, 'mouse'); M.down = ms; M.next = ms + 430; }
};

/** On the second island of a day's road (missions/lanterns): the stone king's, or with SIDE 0 the storm bells'. */
const isleTrial = async ({ S, store, use, clock }) => {
  const SIDE = 1, [{ missionRuns }, { mobsQuery, ecs }] = await Promise.all(['/src/missions/live.ts', '/src/ecs/world.ts'].map(use));
  while (!missionRuns().lanterns?.site()) await clock.step(50);
  const run = missionRuns().lanterns, rb = S().playerRigidBodyRef.current, cam = S().gameCamera, post = run.post(), at = () => run.record().run;
  for (const e of [...mobsQuery.entities]) if (!e.isNPC) ecs.remove(e);
  store.setState((s) => ({
    ambientGroups: { place: () => null }, _spawnTime: 0, level: 12, equipment: { ...s.equipment, weapon: 'Everfrost' }, maxHealth: 400, playerHealth: 400, mana: s.maxMana, controlsSeen: true, controlsCardDone: true,
    coach: null, hearthLit: true, hearthFlame: 1, questSpine: { ...s.questSpine, held: true },
  }));
  rb.setTranslation({ x: post.x, y: post.y + 1.2, z: post.z + 2 }, true); rb.setLinvel?.({ x: 0, y: 0, z: 0 }, true);
  cam.rotation.order = 'YXZ';
  for (let i = 0; i < 20; i++) await clock.step(33);
  run.ask('begin', { id: 7, day: run.day() });
  const there = async (n) => { for (let i = 0; i < 900 && !(at()?.at === n && !run.ride() && run.view()); i++) await clock.step(33); };
  await there(0); run.ask('lit', 0); await clock.step(100); run.ask('open', 0); await clock.step(100); run.ask('go', SIDE); await clock.step(300); await there(1);
  window.__trial = { run, said: [], last: '', down: 0, next: 0, ms: 0 };
  window.__film.told = () => window.__trial.said.join('\n');
};
/** By a player with a good eye: the star is struck as it is there; by a bell they wait for the ring, and are gone when it closes. */
const trialling = `(o) => {
  const R = window.__trial, s = o.S(), ms = o.ms, cam = s.gameCamera, at = s.playerRigidBodyRef.current.translation(), dt = Math.min(0.1, Math.max(0, ms - R.ms) / 1000), t = R.run.trial();
  R.ms = ms;
  o.store.setState({ playerHealth: Math.max(s.playerHealth, s.maxHealth * 0.7) });
  const now = [R.run.record().run?.phase, t?.king?.().broken ?? t?.bells?.().filter((b) => b.rung).length].join(' ');
  if (now !== R.last) { R.last = now; R.said.push(Math.round(ms) + ' ' + now); }
  R.keys ??= new Set();
  const key = (code, on) => { if (on === R.keys.has(code)) return; if (on) R.keys.add(code); else R.keys.delete(code); document.body.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code, bubbles: true })); };
  const look = (p, up, by) => { const off = Math.atan2(at.x - p.x, at.z - p.z) - cam.rotation.y; cam.rotation.y += Math.atan2(Math.sin(off), Math.cos(off)) * Math.min(1, dt * by); cam.rotation.x += (up - cam.rotation.x) * Math.min(1, dt * by); };
  const press = () => { s.pressPrimary(0, 'mouse'); R.down = ms; };
  if (R.down && ms > R.down + 70) { s.releasePrimary('mouse'); R.down = 0; }
  const king = t?.king?.(), bells = t?.bells?.();
  if (king) {
    const star = king.star, far = star ? Math.hypot(star.x - at.x, star.z - at.z) : 99;
    look(king, 0.1, 3.2);
    key('KeyW', ms > 900 && ms < 1700);
    if (star && !star.goes && star.grows === undefined && far < 4.4 && ms > R.next) { press(); R.next = ms + 520; }
  } else if (bells) {
    const next = bells.find((b) => !b.rung), last = bells.filter((b) => b.rung).sort((a, b) => b.at - a.at)[0], fresh = last && R.rang !== last.i;
    if (fresh) { R.rang = last.i; R.off = ms + 500; }
    if (!next || ms < (R.off ?? 0)) { key('KeyW', false); if (last) look(last, 0.12, 4); return; }
    const d = Math.hypot(next.x - at.x, next.z - at.z), ring = ms - (R.ring ?? -9999);
    if (d < 2.7 && ring > 2600) R.ring = ms;
    const leaves = ring > 1900 && ring < 2600;
    look(leaves ? { x: at.x * 2 - next.x, z: at.z * 2 - next.z } : next, 0.08, leaves ? 9 : 4); key('KeyW', leaves || d > 2.5);
  } else { for (const code of [...R.keys]) key(code, false); }
}`;

export const SHOTS = {
  ...TRAILER,
  ...Object.fromEntries(['t-horde', 't-horde-tall'].map((k) => [k, { ...TRAILER[k], ready: horde, each: nearing }])),
  ...Object.fromEntries([['t-lord', [1280, 720]], ['t-lord-tall', [720, 1280]]].map(([k, size]) => [k, { size, at: null, weather: 'clear', seconds: 4, keep: [[1.4, 4]], ready: lord, each: lordling, begin: () => window.__fight.late(), wait: 6000 }])),
  't-ship': { size: [1280, 720], at: 0.47, weather: 'fair', seconds: 6, keep: [[2.4, 6]], where: atSea, each: sailing, wait: 1500,
    camera: (t, p) => { const run = t * 6 * SAIL_MS; return { eye: inPlace(p, [13 - ease(t) * 6, 2.6, -20 - run + t * 5]), look: inPlace(p, [0, 6.5, 1 - run]), fov: 62 }; } },
  opening: { size: [1280, 720], at: 0.02, weather: 'clear', seconds: 9.8, ready: coldHearth, begin: rolls, wait: 3000 },
  'opening-tall': { size: [720, 1280], at: 0.02, weather: 'clear', seconds: 9.8, ready: coldHearth, begin: rolls, wait: 3000 },
  // Seen from further back, and once more without its dragon: what differs between the two is the dragon, so a trailer can let it out of its frame.
  'opening-out': { size: [1280, 720], at: 0.02, weather: 'clear', seconds: 9.8, ready: coldHearth, begin: rolls, each: further, wait: 3000 },
  'opening-out-bare': { size: [1280, 720], at: 0.02, weather: 'clear', seconds: 9.8, ready: coldHearth, begin: rollsBare, each: further, wait: 3000 },
  'opening-out-tall': { size: [720, 1280], at: 0.02, weather: 'clear', seconds: 9.8, ready: coldHearth, begin: rolls, each: further, wait: 3000 },
  'opening-out-tall-bare': { size: [720, 1280], at: 0.02, weather: 'clear', seconds: 9.8, ready: coldHearth, begin: rollsBare, each: further, wait: 3000 },
  fight: { size: [1280, 640], query: '&powers=weave', at: 0.07, weather: 'clear', seconds: 5.4, ready: duel, each: fighting, begin: () => {}, wait: 2500 },
  rounds: { size: [480, 960], at: 0.12, weather: 'clear', seconds: 15.5, ready: rounds, each: rounding, begin: () => {}, wait: 20000 },
  battle: { size: [1280, 720], at: 0.07, weather: 'clear', seconds: 17, ready: battle, each: dueller, begin: () => {}, wait: 2500 },
  unmade: { size: [1280, 720], at: 0.7, weather: 'clear', seconds: 19, ready: unmade, each: `(o) => { const F = window.__fight; if (o.ms > 5600 && F.more) { F.waves.push(...F.more); F.more = null; } if (o.ms < 1 || o.ms > 600) (${dueller})(o); }`, begin: () => {}, wait: 3000 },
  lord: { size: [1280, 720], at: null, weather: 'clear', seconds: 34, ready: lord, each: lordling, begin: () => window.__fight.late(), wait: 6000 },
  'carp-tall': { size: [720, 1280], at: 0.1, weather: 'fair', seconds: 14.2, keep: [[1.9, 14.2]], ready: carp, each: leaper, begin: () => {}, wait: 6000 },
  carp: { size: [1280, 720], at: 0.1, weather: 'fair', seconds: 14.2, keep: [[3.2, 6.6], [7.1, 9.2], [9.7, 14.2]], ready: carp, each: leaper, begin: () => {}, wait: 6000 },
  isle: { size: [1280, 720], at: 0.42, weather: 'fair', seconds: 34, ready: isle, each: rider, begin: () => {}, wait: 4000 },
  pals: { size: [1280, 720], at: 0.1, weather: 'fair', seconds: 34, ready: pals, each: palling, begin: () => {}, wait: 4000 },
  dark: { size: [1280, 720], at: 0.72, weather: 'clear', seconds: 33, keep: [[1, 9.4], [13, 18.4], [20.4, 32]], ready: dark, each: darkening, begin: () => {}, wait: 6000 },
  chest: { size: [1280, 720], at: 0.1, weather: 'clear', seconds: 9, ready: chest, each: opening, begin: () => {}, wait: 7000 },
  lockjaw: { size: [1280, 720], at: 0.1, weather: 'clear', seconds: 19, ready: String(chest).replace('wakes = false', 'wakes = true'), each: waking, begin: () => {}, wait: 7000 },
  evening: { size: [1280, 720], at: 0.12, weather: 'fair', seconds: 22, ready: evening, each: evenings, begin: () => {}, wait: 7000 },
  wings: { size: [1280, 720], at: 0.1, weather: 'fair', seconds: 31, ready: wings, each: winging, begin: () => {}, wait: 9000 },
  roofs: { size: [1280, 720], at: 0.1, weather: 'fair', seconds: 26, ready: overTheRoofs, each: roofing, begin: () => {}, wait: 9000 },
  unfrozen: { size: [1280, 720], at: 0.27, weather: 'fair', seconds: 31, ready: unfreezing, each: melting, begin: () => {}, wait: 9000 },
  skyship: { size: [1280, 720], at: 0.4, weather: 'fair', seconds: 20, ready: goesUp, each: flying, begin: () => {}, wait: 9000 },
  marks: { size: [1280, 720], at: 0.52, weather: 'clear', seconds: 17, ready: marks, each: marking, begin: () => {}, wait: 7000 },
  crates: { size: [1280, 720], at: 0.12, weather: 'clear', seconds: 18, ready: crates, each: breaking, begin: () => {}, wait: 7000 },
  spells: { size: [1280, 720], at: 0.12, weather: 'clear', seconds: 23, ready: spells, each: spelling, begin: () => {}, wait: 7000 },
  wonders: { size: [1280, 720], at: 0.12, weather: 'clear', seconds: 40.8, ready: wonders, each: wondering, begin: () => {}, wait: 7000 },
  road: { size: [1280, 720], query: '&road=20829', at: 0.1, weather: 'fair', seconds: 36, ready: road, each: flight, begin: () => {}, wait: 7000 },
  king: { size: [1280, 720], query: '&road=20940', at: 0.1, weather: 'fair', seconds: 27, ready: isleTrial, each: trialling, begin: () => {}, wait: 7000 },
  bells: { size: [1280, 720], query: '&road=20940', at: 0.1, weather: 'fair', seconds: 27, ready: String(isleTrial).replace('SIDE = 1', 'SIDE = 0'), each: trialling, begin: () => {}, wait: 7000 },
  mine: { size: [1280, 720], at: 0.17, weather: 'clear', seconds: 60, ready: mine, each: mining, begin: () => {}, wait: 12000 },
  giant: { size: [1280, 640], at: 0.1, weather: 'fair', seconds: 7.2, loop: 0.8, where: island, begin: wake, wait: 1500,
    camera: (t, p) => ({ eye: inPlace(p, [13 - ease(t) * 3, 2.4 + ease(t) * 0.6, 72 - ease(t) * 5]), look: inPlace(p, [0, 9 + ease(t * 1.4) * 7.5, 0]), fov: 63 }) },
  ship: { size: [1280, 640], at: 0.44, weather: 'fair', seconds: 5, loop: 0.8, where: atSea, each: sailing, wait: 1500,
    camera: (t, p) => { const run = t * 5 * SAIL_MS; return { eye: inPlace(p, [15 - ease(t) * 3.4, 3.2, -14 - run]), look: inPlace(p, [0, 5, 1 - run]), fov: 56 }; } },
  dragon: { size: [1280, 640], at: 0.52, seconds: 6, loop: 0.8, wait: 1500,
    where: async ({ use }) => { const [{ lookbookDragonSpot }, { surfaceBlockAt }] = await Promise.all(['/src/dragon/encounter.ts', '/src/world/climate.ts'].map(use)); const [x, z] = lookbookDragonSpot(); return { x, y: surfaceBlockAt(x, z).groundY, z, yaw: Math.atan2(-x, -z) }; },
    ready: ({ L }) => { L.dragon({ pose: 'roar' }); },
    camera: (t, p) => ({ eye: inPlace(p, [10.5 - t * 2.5, 9.5, 7.5]), look: inPlace(p, [-0.5, 13.6, 0]), fov: 58 }) },
  mend: { size: [1280, 640], at: 0.34, weather: 'fair', seconds: 7, loop: 0.8, where: stone, begin: mend,
    camera: (t, p) => ({ eye: inPlace(p, lerp([-5.2, 1.5, 9], [1.2, 2.6, 11], ease(t))), look: inPlace(p, lerp([0.8, 2.2, 0], [2, 3.4, 0], ease(t))), fov: 52 }) },
  'blood-moon': { size: [1280, 600], at: 0.7, weather: 'clear', seconds: 5, loop: 0.8, ready: horde, each: nearing, begin: () => {}, wait: 3000, camera: (t) => ({ eye: [-1.2 + sway(t, 0.6), 1.5, -27.6], look: [-3, 52.6, -42], fov: 56 }) },
  family: { size: [1280, 600], at: 0.08, weather: 'fair', seconds: 6, loop: 1, ready: family, each: stay, wait: 5000, camera: (t) => ({ eye: [-4 + sway(t, 0.8), 2.5, 30], look: [-2.6 + sway(t, 0.3), 51.15, 18], fov: 40 }) },
  heroes: { size: [1280, 640], at: 0.08, weather: 'fair', seconds: 6, loop: 0.8, ready: heroes, each: showing, begin: () => {}, wait: 3000, camera: (t) => ({ eye: [-3.3 + sway(t, 0.4), 2.1, 29.9], look: [-3, 49.8, 24.6], fov: 34 }) },
  'home-day': { size: [1280, 720], at: 0.17, weather: 'clear', seconds: 7, loop: 1, each: calm, camera: WIDE },
  'home-day-tall': { size: [640, 800], at: 0.17, weather: 'clear', seconds: 7, loop: 1, each: calm, camera: TALL },
  'home-night': { size: [1280, 720], at: 0.74, weather: 'clear', seconds: 7, loop: 1, ready: comers, each: coming, begin: () => {}, wait: 3000, camera: WIDE },
  'home-night-tall': { size: [640, 800], at: 0.74, weather: 'clear', seconds: 7, loop: 1, ready: comers, each: coming, begin: () => {}, wait: 3000, camera: TALL },
};
