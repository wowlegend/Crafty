// _scenes.js: what the playtester plays, in the page (scripts/play/playtest.mjs loads it). Each scene sets the game up
// through its own doors, plays it with _bot.js on the stepped clock (_steppedClock.js) and returns plain numbers.
import { makeBot, mobsQuery, S, body, bossCombat, HEARTH_BRAZIER, isHostile } from './_bot.js';
import { ecs, lootDropsQuery, xpOrbsQuery } from '../../src/ecs/world.ts';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { on, EVENTS } from '../../src/game/eventBus.ts';
import { subscribeMobKill } from '../../src/game/mobKillBus.js';
import { HALF_CYCLE_UNITS } from '../../src/game/dayNight.js';
import { worldNow } from '../../src/game/worldClock.js';
import { setSimSeed } from '../../src/game/simRandom.js';
import { mightOf } from '../../src/night/might.ts';
import { fierceness, toughness } from '../../src/night/siegeDirector.ts';
import { loadNight } from '../../src/night/nightLoader.js';
import { currentBeat } from '../../src/night/questSpine.js';
import { placesAt } from '../../src/game/soulbind.ts';
import { isOpen } from '../../src/powers/book.ts';
import { HEART_OF, PLACES, WAKES, runeOf } from '../../src/powers/runes.ts';
import { CRATE } from '../../src/game/crates.ts';
import { onBlow } from '../../src/fight/playerFight.ts';

const clock = window.__clock;
const now = () => performance.now();
const r2 = (x) => +x.toFixed(2);
const r1 = (x) => +x.toFixed(1);
const since = (t0) => r1((now() - t0) / 1000);
/** How long a dead player looks at the death screen before pressing Respawn. */
const DEATH_SCREEN_MS = 3000;

/** Everything that happens to the player in a run, counted as it happens. */
function watch() {
  const w = { t0: now(), told: 0, lowest: 1, taken: 0, hits: 0, kills: [], deaths: 0, by: {}, met: {}, landed: 0, engaged: 0, longestLull: 0, lull: 0, nearSum: 0, nearTicks: 0, coins: S().coins || 0 };
  let hp = S().playerHealth, alive = S().isAlive;
  const offKill = subscribeMobKill((type) => w.kills.push({ t: since(w.t0), type }));
  // What became of each blow at the player: hit, guarded, guardBroke, parried, dodged.
  // And of the player's own: how many bodies its blade met.
  const offBlow = onBlow((l) => { if (l.to.id === 'me') w.met[l.answer] = (w.met[l.answer] || 0) + 1; else if (l.by.id === 'me') w.landed += 1; });
  const offTell = on(EVENTS.windupStart, () => { w.told += 1; });
  const offStore = useGameStore.subscribe((s) => {
    if (s.playerHealth < hp - 0.01) { w.taken += hp - s.playerHealth; w.hits += 1; const by = s.lastDamageSource || 'hit'; w.by[by] = Math.round((w.by[by] || 0) + hp - s.playerHealth); }
    hp = s.playerHealth;
    w.lowest = Math.min(w.lowest, hp / (s.maxHealth || 1));
    if (alive && !s.isAlive) w.deaths += 1;
    alive = s.isAlive;
  });
  w.tick = (dt) => {
    const p = body();
    const n = mobsQuery.entities.filter((e) => isHostile(e) && Math.hypot(e.position.x - p.x, e.position.z - p.z) < 8).length;
    if (n > 0) { w.nearSum += n; w.nearTicks += 1; }
    if (n > 0 || (bossCombat.active && bossCombat.health > 0)) { w.engaged += dt; w.lull = 0; } else { w.lull += dt; w.longestLull = Math.max(w.longestLull, w.lull); }
  };
  w.end = () => {
    offKill?.();
    offTell?.();
    offBlow();
    offStore();
    return { sec: since(w.t0), kills: w.kills.length, told: w.told, hits: w.hits, taken: Math.round(w.taken), lowest: +Math.max(0, w.lowest).toFixed(2), deaths: w.deaths, by: w.by, met: w.met, landed: w.landed, coins: S().coins - w.coins,
      engaged: r1(w.engaged), longestLull: r1(w.longestLull), meanNear: w.nearTicks ? r1(w.nearSum / w.nearTicks) : 0,
      firstKill: w.kills[0]?.t ?? null, lastKill: w.kills.at(-1)?.t ?? null, killTimes: w.kills.map((x) => x.t) };
  };
  return w;
}

async function run({ bot, seconds, stepMs, until = () => false, each }) {
  const w = watch();
  const t0 = now();
  let diedAt = null;
  while (now() - t0 < seconds * 1000 && !until(w)) {
    const doing = bot.tick(now(), stepMs / 1000);
    each?.(doing, w, (now() - t0) / 1000);
    if (S().isAlive) diedAt = null;
    else if (diedAt === null) diedAt = now();
    else if (now() - diedAt > DEATH_SCREEN_MS) S().respawn?.();
    await clock.step(stepMs);
    w.tick(stepMs / 1000);
  }
  bot.release();
  return { ...w.end(), ...bot.m };
}

const settle = async (ms, stepMs) => { for (let t = 0; t < ms; t += stepMs) await clock.step(stepMs); };

// What a fight changes about the player. Kept from the page's first moment and put back before each duel, so the twelfth
// is fought by the same level 1 as the first.
const PLAYER_KEYS = ['level', 'currentXP', 'totalXP', 'coins', 'equipment', 'relicTiers', 'binds', 'runeBook', 'inventory',
  'maxHealth', 'playerHealth', 'maxMana', 'mana', 'ember', 'fieldGuide', 'questState', 'questSpine', 'damageLockouts', 'lastHurtAt',
  'hitstopUntil', 'hitstopStart', 'slowMoStart', 'isAlive', 'gameTime', 'isDay'];
let kept = null;

async function freshDuel(seed, stepMs) {
  if (!kept) {
    kept = { state: Object.fromEntries(PLAYER_KEYS.map((k) => [k, S()[k]])), at: body() };
    await loadNight(); // publishes the ambient groups, which are then replaced: nothing wanders into a duel
  }
  useGameStore.setState({ ...kept.state, hearthLit: true, hearthFlame: 1, ambientGroups: { place: () => null } });
  for (const q of [mobsQuery, xpOrbsQuery, lootDropsQuery]) for (const e of [...q.entities]) if (!e.isStatic) ecs.remove(e);
  setSimSeed(seed);
  clock.seed(seed);
  await settle(200, stepMs); // a respawn moves the body on the next frame: let it, then stand where every duel starts
  const rb = S().playerRigidBodyRef.current;
  rb.setTranslation({ x: 0, y: kept.at.y + 0.3, z: 0 }, true);
  rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
  S().gameCamera.rotation.set(0, 0, 0);
  await settle(1300, stepMs);
}

async function outfit({ level, weapon, stepMs, family = null }) {
  for (let i = 0; i < 200 && S().level < level; i++) S().grantXP?.(50, 'test');
  if (weapon) useGameStore.setState((s) => ({ equipment: { ...s.equipment, weapon } }));
  useGameStore.setState({ binds: placesAt(level) });
  // By level eight the forge and the crates have dressed them.
  if (level >= 8) useGameStore.setState((s) => ({ equipment: { ...s.equipment, head: 'Iron Helmet', chest: 'Iron Chestplate', boots: 'Iron Boots' } }));
  await settle(4 * stepMs, stepMs); // what they wear is in their health a frame later
  // _spawnTime 0: the five safe seconds after a spawn are over, so the first blow counts.
  // A rune for each place their level has opened, the first of the three every time, so two runs at a level are one build.
  for (let i = 0; i < 60 && S().runeBook.owed.length; i++) { S().offerRunes(); const o = S().runeBook.offer; if (!o?.length) break; S().takeRune(o[0]); }
  // One family's rune in every place that is open, and its Heart; 'none' is the four spells and the beast alone.
  if (family) useGameStore.setState((s) => {
    const worn = family === 'none' ? {} : Object.fromEntries(PLACES.filter((p) => isOpen(p, s.level)).map((p) => [p, runeOf(family, p)]));
    return { runeBook: { ...s.runeBook, owed: [], offer: null, worn, owned: Object.fromEntries(Object.values(worn).map((r) => [r, 1])), heart: Object.keys(worn).length >= WAKES ? HEART_OF[family] : 'beast' } };
  });
  useGameStore.setState((s) => ({ playerHealth: s.maxHealth, mana: s.maxMana ?? s.mana, _spawnTime: 0 }));
}

const SPELL_FOR = { fire: 'fireball', ice: 'iceball', lightning: 'lightning', arcane: 'arcane' };

/** A group stands up round the player on open ground and is fought to the end. */
async function duel({ skill, seed, stepMs, tune, group = ['zombie'], level = 1, weapon = null, dist = 9, seconds = 60, form = null, family = null, ember = 80, asNight = 0 }) {
  await freshDuel(seed, stepMs);
  await outfit({ level, weapon, stepMs, family });
  useGameStore.setState({ ember }); // 80: short of an awakening, and a fight fills the rest
  if (form) useGameStore.setState({ activeSpell: SPELL_FOR[form], ember: 100 });
  const p = body();
  const ids = [];
  group.forEach((type, i) => {
    for (let k = 0; k < 24; k++) {
      const a = seed * 2.399 + (i / group.length) * Math.PI * 2 + k * 0.35;
      const id = S().spawnMob(p.x + Math.cos(a) * dist, p.z + Math.sin(a) * dist, type);
      const e = id != null && mobsQuery.entities.find((q) => q.id === id);
      if (e && Math.abs(e.position.y - p.y) < 2.5) {
        // As tough and as fierce as that night would send them against this player.
        if (asNight) { const { hit, hold } = mightOf(S(), [{ self: true }]); e.health = e.maxHealth = Math.round(e.maxHealth * toughness(asNight, hit)); e.damage = Math.round(e.damage * fierceness(asNight, hold)); }
        ids.push(id);
        return;
      }
      if (e) ecs.remove(e);
    }
  });
  const bot = makeBot({ skill, seed, tune });
  bot.mind.eager = !!form;
  const left = () => mobsQuery.entities.filter((e) => ids.includes(e.id) && e.health > 0).length;
  const out = await run({ bot, seconds, stepMs, until: (w) => left() === 0 || w.deaths > 0 });
  return { placed: ids.length, left: left(), ...out };
}

const pressTalk = () => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyG', key: 'g', bubbles: true }));

/** A new profile's first minutes, played as the game asks (night/firstFight.js): the husk, the pack, the brute, its crate,
 *  then Old Pike. It ends when his first errand is handed in. */
async function opening({ skill, seed, stepMs, tune, seconds = 240 }) {
  setSimSeed(seed);
  clock.seed(seed);
  const beats = [];
  const t0 = now();
  const beat = (name) => { if (!beats.some((b) => b.name === name)) beats.push({ name, t: since(t0) }); };
  useGameStore.setState({ gameStarted: true }); // as the first pointer lock does
  const cold = S().hearthLit === false;
  const bot = makeBot({ skill, seed, tune });
  const off = on(EVENTS.kindle, () => { beat('kindled'); bot.mind.sight = 26; });
  const dt = stepMs / 1000;
  // Until the fire is lit it makes for the brazier and fights only what is upon it; then the lent beast form is there to try.
  bot.mind.sight = 10;
  bot.mind.eager = true;
  let nextPress = 0, handedIn = false, first = cold;
  const talkAt = (x, z, reach) => {
    if (bot.walk(x, z, dt, reach) && now() > nextPress) { nextPress = now() + 900; pressTalk(); return true; }
    return false;
  };
  const out = await run({
    bot, seconds, stepMs, until: () => handedIn,
    each: (doing, w) => {
      // The first fight is over once its crate has been opened.
      if (S().crates.opened > 0) first = false;
      if (w.kills.length) beat('first kill');
      if (mobsQuery.entities.some((e) => e.type === 'moss_brute' && e.isAggro)) beat('brute');
      if (S().beastFormActive) beat('beast');
      if (S().level > 1) beat('level 2');
      if (!S().isAlive) beat('died');
      const spine = S().questSpine;
      if (spine?.accepted) beat('errand taken');
      if (spine?.done) beat('errand done');
      if (spine?.index > 0) { beat('errand handed in'); handedIn = true; }
      // The world stands still behind the crate's screen, so whatever was upon the player waits for it.
      if (S().showCrates) { beat('crate'); S().openCrate(); S().setShowCrates(false); return; }
      if (doing !== 'idle') return;
      const box = lootDropsQuery.entities.find((e) => e.item === CRATE);
      if (box) { bot.walk(box.position.x, box.position.z, dt, 0.4); return; }
      if (S().hearthLit === false || first) return;
      if (currentBeat(spine)?.giver && (!spine.accepted || spine.done)) {
        const who = mobsQuery.entities.find((e) => e.isNPC && e.role === currentBeat(spine).giver);
        if (who) talkAt(who.position.x, who.position.z, 2.5);
        return;
      }
      // Something to slay: the nearest hostile the compass would show, however far.
      const p = body();
      const foe = mobsQuery.entities.filter(isHostile).sort((a, b) => Math.hypot(a.position.x - p.x, a.position.z - p.z) - Math.hypot(b.position.x - p.x, b.position.z - p.z))[0];
      if (foe) bot.walk(foe.position.x, foe.position.z, dt, 3);
    },
  });
  off?.();
  return { coldStart: cold, beats, level: S().level, ...out };
}

/** Night `n`, from just before the horn to dawn, by a player who holds the Hearth. */
async function night({ skill, seed, stepMs, tune, n = 1, nights = 1, level = 1, weapon = null }) {
  setSimSeed(seed);
  clock.seed(seed);
  const waves = [];
  let broken = null;
  await loadNight();
  useGameStore.setState({ hearthLit: true, hearthFlame: 1, nightCount: n - 1 });
  await outfit({ level, weapon, stepMs });
  S().setGameTime(HALF_CYCLE_UNITS - 6);
  const t0 = now();
  const offs = [
    on(EVENTS.siegeWave, (_n, w, ids) => waves.push({ w, count: ids.length, t: since(t0) })),
    on(EVENTS.siegeBroken, () => { broken = since(t0); }),
  ];
  const bot = makeBot({ skill, seed, tune, home: { x: HEARTH_BRAZIER.x, z: HEARTH_BRAZIER.z }, leash: 22 });
  let flameLow = 1, fell = false;
  const health = [];
  const out = await run({
    bot, seconds: 300, stepMs,
    until: () => { if (!S().isDay) fell = true; return fell && S().isDay; },
    each: (_d, _w, t) => {
      flameLow = Math.min(flameLow, S().hearthFlame ?? 1);
      if (Math.floor(t / 10) >= health.length) health.push(+(S().playerHealth / S().maxHealth).toFixed(2));
    },
  });
  // The nights after it, rested by day: what a player meets who comes back each evening.
  const row = [`${n}: ${out.lowest}${out.deaths ? ` died ${out.deaths}` : ''}`];
  for (let k = 1; k < nights; k++) {
    await settle(3000, stepMs);
    useGameStore.setState((s) => ({ playerHealth: s.maxHealth, mana: s.maxMana ?? s.mana, hearthLit: true, hearthFlame: 1 }));
    S().setGameTime((t) => (Math.floor(t / HALF_CYCLE_UNITS) + 1) * HALF_CYCLE_UNITS - 6); // the end of this same day: crossing a half turns it
    fell = false;
    const next = await run({ bot, seconds: 300, stepMs, until: () => { if (!S().isDay) fell = true; return fell && S().isDay; } });
    row.push(`${n + k}: ${next.lowest}${next.deaths ? ` died ${next.deaths}` : ''}`);
  }
  offs.forEach((f) => f?.());
  return { ...(nights > 1 ? { row } : null), night: S().nightCount, dawn: fell && S().isDay, level: S().level, waves, broken, flameLow: +flameLow.toFixed(2), hearthLit: S().hearthLit, health, ...out };
}

/** The Shadow Dragon, on open ground, from its waking to its end or the player's. Counts what each phase is made of: how
 *  long it lasted, how much of it the dragon was in a sword's reach, and which moves it made. */
async function dragon({ skill, seed, stepMs, tune, level = 6, weapon = 'Iron Sword', tier = 0, seconds = 240 }) {
  await freshDuel(seed, stepMs);
  await outfit({ level, weapon, stepMs });
  const p = body();
  useGameStore.setState({ ember: 100 });
  S().setBossEncounter({ health: 0, active: false, defeated: false, tier });
  await settle(100, stepMs);
  window.__craftyTest.call('spawnDragonAt', [p.x, p.y + 14, p.z - 18]);
  const phases = [];
  const moves = {};
  const hurtBy = {};
  let last = null, hp = S().playerHealth;
  const bot = makeBot({ skill, seed, tune });
  const out = await run({
    bot, seconds, stepMs, until: (w) => w.deaths > 0 || S().bossDefeated,
    each: () => {
      const max = window.__dragonMax ??= S().bossHealth;
      const f = S().bossHealth / max;
      const i = f > 0.6 ? 0 : f > 0.3 ? 1 : 2;
      const ph = (phases[i] ??= { sec: 0, reach: 0, down: 0, strain: 0 });
      ph.strain = Math.max(ph.strain, r2(bossCombat.strain));
      ph.sec += stepMs / 1000;
      const at = body();
      if (bossCombat.hitPoints.some((h) => Math.hypot(h.x - at.x, h.y - at.y, h.z - at.z) < 4.2)) ph.reach += stepMs / 1000;
      if (bossCombat.staggerUntil > worldNow()) ph.down += stepMs / 1000;
      if (bossCombat.move && bossCombat.move !== last) moves[bossCombat.move] = (moves[bossCombat.move] || 0) + 1;
      last = bossCombat.move;
      if (S().playerHealth < hp - 0.5) { const by = S().lastDamageSource || 'hit'; hurtBy[by] = (hurtBy[by] || 0) + Math.round(hp - S().playerHealth); }
      hp = S().playerHealth;
    },
  });
  delete window.__dragonMax;
  const result = { won: !!S().bossDefeated, bossLeft: Math.round(S().bossHealth), phases: phases.map((q) => q && { sec: r1(q.sec), reach: +(q.reach / q.sec).toFixed(2), down: r1(q.down), strain: q.strain }), moves, hurtBy, ...out };
  S().setBossEncounter({ health: 0, active: false, defeated: false, tier: 0 });
  await settle(3500, stepMs);
  useGameStore.setState({ endingPending: false, gameWon: false });
  return result;
}

/** A run of the Ember Rift, from its heart to the player's fall: how long each wave took and what it cost. `picks: 'rough'` takes
 *  the first power there is, anything else the golden one or one already begun. */
async function rift({ skill, seed, stepMs, tune, level = 3, weapon = 'Iron Sword', seconds = 420, from = 1, boons = null, family = null }) {
  await freshDuel(seed, stepMs);
  await outfit({ level, weapon, stepMs, family });
  const { missionRuns } = await import('../../src/missions/live.ts');
  const { toWorld } = await import('../../src/missions/sites.ts');
  for (let i = 0; i < 400 && !missionRuns().rift; i++) { await clock.step(stepMs); await fetch(`/favicon.svg?${i}`, { cache: 'no-store' }); }
  const R = missionRuns().rift, site = R.site(), rb = S().playerRigidBodyRef.current;
  const p = toWorld(site, 0, 8);
  for (let i = 0; i < 12; i++) { rb.setTranslation({ x: p.x, y: site.floor + 1.5, z: p.z }, true); await settle(300, stepMs); }
  const waves = [], picks = [];
  R.use();
  if (from > 1) useGameStore.setState((q) => ({ missions: { ...q.missions, rift: { ...q.missions.rift, run: { ...q.missions.rift.run, wave: from } } } }));
  // A run already under way has its powers with it: the picks of the waves before, all of one build.
  if (boons) {
    const { powersOf } = await import('../../src/missions/rift/powers.ts');
    for (let i = 0; i < 200 && !R.view(); i++) await clock.step(stepMs);
    Object.assign(R.view().boons, boons);
    useGameStore.setState({ riftPowers: powersOf(R.view().boons) });
  }
  const bot = makeBot({ skill, seed, tune, home: { x: site.x, z: site.z }, leash: 20 });
  bot.mind.sight = 40;
  bot.mind.eager = true;
  let at = 0, hp = 0;
  const out = await run({
    bot, seconds, stepMs, until: () => !R.record().run,
    each: (doing, w, t) => {
      const v = R.view();
      if (v && v.phase === 'fight' && waves.length < v.wave - from + 1) { waves.push({ wave: v.wave, sec: 0, taken: 0, foes: v.left }); at = t; hp = w.taken; }
      const last = waves.at(-1);
      if (last && v?.phase === 'fight') { last.sec = r1(t - at); last.taken = Math.round(w.taken - hp); }
      const offers = R.offers();
      bot.mind.stay = offers.length > 0;
      if (!offers.length || (doing !== 'idle' && doing !== 'home')) return;
      const pick = offers.find((o) => ['blizzard', 'firestorm', 'bladestorm', 'bloodthorn'].includes(o.id)) ?? offers.find((o) => v?.boons[o.id]) ?? offers[0];
      if (picks.at(-1) !== `${v?.wave}:${pick.id}`) picks.push(`${v?.wave}:${pick.id}`);
      if (bot.walk(pick.x, pick.z, stepMs / 1000, 2.6)) R.use();
    },
  });
  delete out.killTimes;
  return { level, reached: waves.at(-1)?.wave ?? 0, waves: waves.map((w) => `${w.wave}: ${w.sec}s -${w.taken}`), picks, card: S().missionCard, ...out };
}

export const SCENES = { duel, opening, night, dragon, rift };
