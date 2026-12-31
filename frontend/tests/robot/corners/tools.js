// tools.js: what a scene has in its hands (`t`), and the clean start before each: a world of its own, loaded by the game's own loading of a save, with the
// hero where the scene wants them and holding what it needs. Setting a scene is done to the game; whatever the scene is about is done through the hands.
import { buildSaveData } from '../../../src/game/saveSchema.ts';
import { STUMP } from '../../../src/world/treeCut.ts';
import { TREE_STRIDE } from '../../../src/world/treeKinds.ts';
import { runeOf, familyOf, placeOf } from '../../../src/powers/runes.ts';
import { STEP_MS } from '../page/player.js';
import { S, body, eyes, far, mobs, openPanel, nearestShrine } from '../page/see.js';
import { byId } from '../page/hands.js';
import { landAt, levels, shore, treeNear } from './places.js';

/** The land every scene is played in: open meadows near home, and the sea in reach. */
export const SEED = 42;
/** The slot the scenes' world is kept in. */
export const SLOT = 'local_corner';
const SOLES = 0.9, SKY = 100;
const EL = ['fire', 'frost', 'storm', 'void'];
const set = (o) => window.useGameStore.setState(o);
const hero = () => eyes().hero();
/** On their feet and ready, with the spells in. */
const armed = () => hero()?.ready && hero().powers;
const PAGES = {
  powers: ['showPowers', 'KeyK'], bag: ['showInventory', 'Tab'], quests: ['showQuestLog', 'KeyJ'], build: ['showBuildingTools', 'KeyB'], controls: ['showControls', 'KeyH'],
  trade: ['showTradingInterface'], forge: ['showForge'], crates: ['showCrates'], settings: ['showSettings'], worlds: ['showWorldManager'], friends: ['showFriends'], feats: ['showAchievements'], guide: ['showFieldGuide'],
};
const HOUR = { dawn: 20, morning: 120, noon: 300, dusk: 585, night: 900, midnight: 900, late: 1180 };

// What the page has sounded since it opened: this runs before the game does. A loop is a bed and no sound of its own.
const sounded = [], tunes = new Set();
if (typeof AudioBufferSourceNode !== 'undefined') {
  const { start } = AudioBufferSourceNode.prototype, { play } = HTMLMediaElement.prototype;
  AudioBufferSourceNode.prototype.start = function begin(...a) { if (!this.loop) { sounded.push({ at: performance.now(), take: this.buffer }); if (sounded.length > 2000) sounded.splice(0, 1000); } return start.apply(this, a); };
  HTMLMediaElement.prototype.play = function begin() { tunes.add(this); return play.call(this); };
}
// A laptop whose glass can be touched, for a page opened on such a start (`from.glass`); the game asks once, as it loads.
if (localStorage.getItem('corner-glass')) Object.defineProperty(Navigator.prototype, 'maxTouchPoints', { configurable: true, get: () => 10 });

/** How far down the list of meadows the one is that has no tree in the way; the next page begins there. */
let meadowAt = Number(localStorage.getItem('corner-meadow') ?? 0);
const nextMeadow = () => { meadowAt += 1; localStorage.setItem('corner-meadow', String(meadowAt)); };

/** The floor in the sky: `half` metres each way round (x, z), one block thick, for what must be level, or have a wall or a roof just so. */
function floorAt(x, z, half, build) {
  const cx = Math.floor(x), cz = Math.floor(z), blocks = [];
  const put = (dx, dy, dz, id = 3) => { blocks.push([`${cx + dx}_${SKY + dy}_${cz + dz}`, id]); };
  for (let i = -half; i <= half; i++) for (let j = -half; j <= half; j++) put(i, 0, j);
  build?.(put);
  return blocks;
}

/** The place a start is at, as { x, y, z, yaw }: `y` where the soles stand. */
function placeOfStart(at) {
  if (at && typeof at === 'object') return { yaw: 0, ...at, y: at.y ?? landAt(at.x, at.z).y };
  if (at === 'home') return { x: 2.5, y: 52, z: 6.5, yaw: 0 };
  if (at === 'shore') return shore(SEED);
  const m = levels(SEED)[meadowAt % levels(SEED).length];
  return at === 'floor' ? { x: m.x, y: SKY + 1, z: m.z, yaw: 0 } : { ...m, yaw: 0 };
}

/**
 * A start, as the save it is loaded from. What a scene may say of it:
 *   at      'meadow' (open level land), 'floor' (a stone floor in the sky, `half` metres each way, with what `build(put)` puts on it: put(dx, dy, dz, block)),
 *           'home', 'shore' (looking out to sea), or { x, z, y, yaw }
 *   time    'dawn' 'morning' 'noon' 'dusk' 'night' 'late', or the clock itself; `night` how many nights were begun
 *   level, coins, bag { 'Health Potion': 3 }, weapon, offhand, head, chest, boots, relic, relicTier, temper { weapon: 5 }
 *   runes   { 'steel-blow': 3 } worn and that great; owned the same but not worn; heart 'giant'; open ['fire', ...] the elements known
 *   ember, mana, health, flasks     as numbers; full where not said (ember 0)
 *   gear { glider: true, hook: true }, pup { name, stage, wins }, squad ['zombie'], binds, lit [shrine keys], missions {...}, boss { tier, defeated, health }, story 0 to 3
 *   quests, and anything else of the save by its own name under `save(data)`, which may change the whole of it
 */
export function saveOf(from = {}) {
  const at = placeOfStart(from.at ?? 'meadow'), half = from.at === 'floor' ? from.half ?? 18 : 0;
  const store = window.useGameStore, data = buildSaveData(store.getInitialState(), { position: { x: at.x, y: at.y + SOLES + 0.08, z: at.z } });
  const { progression: p, game_state: g, player_data: who } = data;
  g.worldSeed = SEED;
  g.hearthLit = from.hearth !== 'cold';
  g.gameTime = typeof from.time === 'number' ? from.time : HOUR[from.time ?? 'noon'];
  p.nightCount = from.night ?? 1; p.lastRewardedNight = from.paid ?? p.nightCount;
  p.level = from.level ?? 12;
  p.coins = from.coins ?? 0;
  p.ember = from.ember ?? 0;
  if (from.flasks !== undefined) p.flasks = from.flasks;
  const { weapon = 'Iron Sword', offhand = null, head = null, chest = null, boots = null, relic = null } = from;
  p.equipment = { weapon, offhand, head, chest, boots, relic };
  if (relic) p.relicTiers = { [relic]: from.relicTier ?? 1 };
  if (from.temper) p.weaponTemper = from.temper;
  const runes = from.runes ?? {}, owned = { ...from.owned, ...runes };
  const heart = from.heart ?? 'beast';
  p.runeBook = {
    open: from.open ?? EL, owned, worn: Object.fromEntries(Object.keys(runes).map((r) => [placeOf(r), runeOf(familyOf(r), placeOf(r))])),
    won: from.won ?? (heart === 'dragon' || heart === 'giant' ? [heart] : []), owed: from.owed ?? [], offer: null, heart,
  };
  if (from.gear) p.travelGear = from.gear;
  if (from.pup) p.pup = { name: 'Bolt', stage: 1, wins: 0, ...from.pup };
  if (from.squad) p.squad = from.squad.map((type) => ({ type }));
  if (from.boss) { const { tier = 0, defeated = false, health } = from.boss; g.bossState = { health: defeated ? 0 : health ?? 700, active: false, defeated, tier, killNight: defeated ? p.nightCount : null }; }
  if (from.lit) g.shrines = { reached: from.lit, rewarded: from.rewarded ?? [], lit: from.lit };
  if (from.missions) g.missions = from.missions;
  if (from.block) g.selectedBlock = from.block;
  data.questState = { ...data.questState, spine: { index: from.story ?? 3, held: true } };
  who.inventory = { ...who.inventory, blocks: { ...who.inventory?.blocks, ...from.bag } }; // what is worn is out of the bag (store/bag.ts equipItem)
  who.health = from.health ?? 1e6; who.mana = from.mana ?? 1e6; // no more than the level gives
  if (half) data.world_data.blocks.push(...floorAt(at.x, at.z, half, from.build));
  from.save?.(data, at);
  return { data, at };
}
/** No blow in `act` is a lucky one, which would be worth twice another: for whoever measures blow against blow. */
export async function fair(act) { const luck = Math.random; Math.random = () => 0.999; try { return await act(); } finally { Math.random = luck; } }

/** What lies in storage for a page that is opened on this start. */
export function kept(from) {
  const { data } = saveOf(from), entry = { id: SLOT, name: 'Corners', created_at: new Date().toISOString(), is_owner: true, saved_at: new Date().toISOString() };
  return [['crafty_world_saves', JSON.stringify([entry])], [`crafty_world_save_${SLOT}`, JSON.stringify({ ...entry, ...data })], ['crafty_active_world', SLOT], ['corner-meadow', String(meadowAt)], ...(from.glass ? [['corner-glass', '1']] : [])];
}

export function makeTools(player, see) {
  const { hands } = player, faults = [], notes = [];
  let mark = null, quiet = 0, spot = null, metThen = {};
  const r1 = (v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v);

  // ---- what came of it
  const ok = (cond, what) => { if (!cond) faults.push(what); return !!cond; };
  const is = (got, want, what) => ok(JSON.stringify(got) === JSON.stringify(want), `${what}: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`);
  /** Between `a` and `b`. */
  const between = (got, a, b, what) => ok(got >= a && got <= b, `${what}: ${r1(got)}, not ${a} to ${b}`);
  const say = (what) => { notes.push(what); };

  // ---- time
  const { seconds, step } = player;
  /** The first true answer of `cond` within `s` seconds, or null: it stops nothing. */
  async function soon(cond, s = 2) { for (let i = 0, n = Math.round((s * 1000) / STEP_MS); i < n; i++) { const v = cond(); if (v) return v; await step(); } return cond() || null; }
  /** `look()` at every frame for `s` seconds: all it answered. */
  async function watch(look, s = 1) { const out = []; for (let i = 0, n = Math.round((s * 1000) / STEP_MS); i < n; i++) { out.push(look()); await step(); } return out; }
  /** `look()` at every frame while `act` is done and `s` seconds after: all it answered. Two things that wait at once would step the clock twice. */
  async function during(look, act, s = 1) { const out = [look()], id = setInterval(() => out.push(look()), STEP_MS); try { await act(); await seconds(s); } finally { clearInterval(id); } return out; }

  /** The mana that `act` took, and `s` seconds after, by every single change of it. Never by what is left, nor by looking now and then: ten come back at once
   *  every second (src/systems/useVitality.ts), a whole ball of fire, and in the same frame as the ball nothing seems to have gone. */
  async function spends(act, s = 0.2) {
    let paid = 0;
    const off = window.useGameStore.subscribe((now, was) => { paid += Math.max(0, was.mana - now.mana); });
    try { await act(); await seconds(s); } finally { off(); }
    return paid;
  }

  // ---- the start
  /** Nobody walks into a scene who is not in it: what the land puts out by itself goes, until `wild()`. */
  const sweep = () => { for (const e of mobs()) if (e.natural && !e.scene) eyes().mobs.world.remove(e); };
  const wild = () => { clearInterval(quiet); quiet = 0; };
  const alone = () => { for (const e of mobs()) if (!e.isNPC && !e.isAlly) eyes().mobs.world.remove(e); for (const e of [...eyes().loot.entities]) eyes().loot.world.remove(e); };
  /** `closes`: the page goes next, and what it can no longer keep is lost with it. */
  const over = (closes = false) => { wild(); hands.rest(); if (!closes) fits(); };
  /** Load `from` into the game that is running, as Load does; or stand in the world this page was opened on (`opened`). */
  async function start(from = {}, { opened = false } = {}) {
    hands.rest();
    wild();
    if (!opened) {
      // A fall and a rise clear away what no load does, for the game itself loads a world on a page of its own: a Heart that is awake, flames on the
      // ground, what circles the hero, the saddle, the kite and the hook.
      if (S().beastFormActive) S().exitBeastForm();
      set({ isAlive: false }); await step(3);
      S().respawn(); await step(2);
    }
    let at;
    for (let tries = 0; ; tries++) {
      at = saveOf(from).at;
      if (!opened) {
        const shut = Object.fromEntries(Object.keys(S()).filter((k) => /^show[A-Z]/.test(k) && S()[k] === true).map((k) => [k, false]));
        set({ ...shut, endingPending: false, missionShot: null, missionCard: null, screenShake: 0 });
        alone();
        S().loadWorldData({ ...saveOf(from).data, id: SLOT });
      }
      if (!await soon(() => !S().worldReloading && !S().resumeSpawn && body() && far(body(), at) < 12, 40)) player.fail('the start never came: the hero was not set down');
      // The body is put where the save says, and what is drawn of the land about it says whether a tree is in the way.
      if ((from.at ?? 'meadow') !== 'meadow' || opened || treeNear(eyes().trees, at) > 6 || tries > 7) break;
      nextMeadow();
    }
    spot = at;
    set({ _spawnTime: 0, damageLockouts: {} });
    alone();
    if (!from.wild) quiet = setInterval(sweep, 150);
    await player.play();
    if (opened) await down();
    look(at.yaw ?? 0, 0);
    if (!await soon(armed, 8)) say('the hero was not ready to fight 8 s after the start');
    await view(from.view ?? 'behind');
    await seconds(0.3);
    alone();
    metThen = { ...eyes().met };
    mark = { health: S().playerHealth, mana: S().mana, ember: S().ember, coins: S().coins, xp: S().totalXP, at: body() };
    return at;
  }

  /** On a page that has just opened the title's camera comes down to the hero for 1.7 s (src/render/titleView.ts): until then a press is no blow, and a view set outright is
   *  taken for a turn of it. And the spells' own code comes after the hero's: until then their keys choose one and throw none (src/input/InputManager.tsx). */
  async function down() { await seconds(2); await soon(() => hero()?.powers, 12); }

  // ---- looking and standing
  /** The view that way at once, radians: yaw 0 looks along -z, and pitch up is more. */
  const look = (yaw, pitch = 0) => { S().gameCamera.rotation.set(pitch, yaw, 0, 'YXZ'); };
  const lookAt = (p, up = 0) => { const c = S().gameCamera.position, d = Math.hypot(p.x - c.x, p.z - c.z); look(Math.atan2(-(p.x - c.x), -(p.z - c.z)), Math.atan2(p.y + up - c.y, d)); };
  const yaw = () => S().gameCamera.rotation.y;
  /** `d` metres ahead of the hero and `side` to the right, on a level with the soles. */
  const ahead = (d, side = 0) => { const b = body(), a = yaw(); return { x: b.x - Math.sin(a) * d + Math.cos(a) * side, y: b.feet, z: b.z - Math.cos(a) * d - Math.sin(a) * side }; };
  /** From behind the hero or through their eyes, by the button for it. */
  async function view(which) {
    const want = which !== 'eyes';
    for (let i = 0; i < 4 && hero() && hero().behind !== want; i++) { hands.view(); await seconds(0.7); }
    return hero()?.behind === want;
  }
  /** Set down at (x, z), soles at `y`, as a save is: the body waits for its ground. */
  async function put(p) {
    const y = p.y ?? landAt(p.x, p.z).y;
    set({ resumeSpawn: { x: p.x, y: y + SOLES + 0.08, z: p.z } });
    if (!await soon(() => !S().resumeSpawn && body() && far(body(), p) < 6, 40)) player.fail(`nobody was set down at ${r1(p.x)}, ${r1(p.z)}`);
    await seconds(0.3);
  }
  /** In the air, `up` metres over where the hero is, and falling. */
  async function lift(up) { const b = body(); S().playerRigidBodyRef.current.setTranslation({ x: b.x, y: b.y + up, z: b.z }, true); await step(2); }

  // ---- who is there
  /**
   * A monster of `type` `d` metres ahead and `side` to the right. `still`: it neither walks nor strikes, and takes what comes. `hp` its health,
   * anything else goes onto it (`elite: 'captain'`, `damage: 0`).
   */
  function foe(type = 'zombie', { d = 3, side = 0, at = null, still = false, hp = 0, ...tag } = {}) {
    const p = at ?? ahead(d, side); let e = null;
    const level = Math.abs(landAt(p.x, p.z).y - p.y) > 6; // on a floor or a deck, where the land is far below
    S().spawnMob(p.x, p.z, type, level ? p.y : null, { onAdd: (m) => { e = m; } });
    if (!e) player.fail(`no ${type} would stand at ${r1(p.x)}, ${r1(p.z)}`);
    e.scene = true; // sweep leaves it
    if (hp) e.health = e.maxHealth = hp;
    if (still) Object.assign(e, { speed: 0, damage: 0, readyAt: 1e15, againAt: 1e15 });
    Object.assign(e, tag);
    return e;
  }
  /** Alive and in the world. */
  const up = (e) => e.health > 0 && !e.dyingUntil && mobs().includes(e);
  const chest = (e, h = 0.9) => ({ x: e.position.x, y: e.position.y + h, z: e.position.z });
  const now = () => eyes().now();
  /** What a monster holds: burnUntil, chargedUntil, wetUntil, liftedUntil, frozenUntil, staggerUntil... */
  const holds = (e, what) => (e[`${what}Until`] ?? 0) > now();

  // ---- the hands
  /** The element by its own key, button and face, or petal: a tap, or held `held` seconds. */
  async function cast(el, held = 0) {
    const n = EL.indexOf(el), slides = hands.kind === 'touch' && byId('pad-power')?.dataset.element !== el;
    await hands.spell(n, true, step);
    // A thumb's press is sent after 90 ms. One that slid onto another element rested there till it was thrown (hands.js): any longer and it asks for the great one as well.
    if (hands.kind === 'touch' && !slides) await seconds(0.12);
    if (held) await seconds(held); else await step(2);
    await hands.spell(n, false, step);
    await step(2);
  }
  /** The light blow, and the great one held `s` seconds: 0.9 for its first light, 1.5 the second, 2.2 all it holds. */
  async function strike(s = 0) { hands.primary(true); if (s) await seconds(s); else await step(2); hands.primary(false); await step(2); }
  async function dodge(way = { f: 1 }) { hands.move(way); await step(1); hands.dodge(true); await step(2); hands.dodge(false); await seconds(0.45); hands.move(); }
  async function jump() { hands.jump(true); await step(2); hands.jump(false); await step(1); }
  async function run(way, s) { hands.move(way); await seconds(s); hands.move(); await step(3); }
  /** R, both sticks, or the fire's button. */
  async function wake() { await hands.roar(true); await step(3); await hands.roar(false); await seconds(0.3); }
  /** A short press of a key, by the button that does the same. */
  async function press(code) { hands.key(code); await step(3); }
  /** Talk, and what the prompt had said. */
  const talk = () => player.talk();
  const prompt = () => byId('act-prompt')?.textContent ?? null;
  /** Whether these words are on the screen now. */
  const reads = (words) => (words instanceof RegExp ? words.test(document.body.innerText) : document.body.innerText.includes(words));
  /** A page of the menu by its key, where these hands have one, and else as its own button opens it. */
  async function page(name) {
    const [flag, code] = PAGES[name] ?? player.fail(`no page is called ${name}`);
    if (code && hands.kind === 'keys') hands.key(code); else set({ [flag]: true });
    // Not every page has a button of its own: the Journal of a young hero is all words, and its way out is in the strip over it (src/ui/PanelTabs.tsx).
    const there = () => { const it = document.querySelector('[role="dialog"]'); return it && (it.querySelector('button') || it.textContent.trim().length > 20); };
    if (!await soon(() => S()[flag] && there(), 8)) player.fail(`the page of ${name} never opened`);
    await seconds(0.4);
    arrive();
  }
  /** A page comes in from a few pixels lower by the style sheet's own hand (src/theme/menu.css, page-in), which goes by the browser's frames and not by the stepped clock, and
   *  where nothing is painted it may stand at its beginning. Its time is up by now: it is put at its end. */
  function arrive() { for (const it of document.querySelectorAll('[role="dialog"], .menu-frame')) for (const a of it.getAnimations?.() ?? []) if (a.effect?.getComputedTiming().endTime !== Infinity) a.finish(); }
  /** What a CSS selector finds, pressed as a button is; a controller walks to it. */
  async function tap(css, what = css) {
    if (!await soon(() => document.querySelector(css), 5)) player.fail(`no ${what} on the screen`);
    hands.tap(document.querySelector(css), what);
    await step(2);
    while (hands.busy?.()) await step();
  }
  /** Up on the grown pup, by looking round for it and Talk, and a few steps to and fro when a whole turn found it nowhere (`walks`); false when it never came. `from` has to give
   *  one: pup: { stage: 3 }. */
  async function mountUp({ walks = true } = {}) {
    for (let i = 0; i < 60; i++) {
      if (walks && i % 14 === 13) await run({ f: i % 28 === 13 ? 1 : -1 }, 0.45);
      const say = byId('act-prompt')?.dataset.act;
      if (say === 'climb' || say === 'act.climb' || /climb|骑/i.test(prompt() ?? '')) { await talk(); if (await soon(() => hero().doing === 'ride', 1.5)) return true; }
      look(yaw() + 0.5, -0.2); await seconds(0.35);
    }
    return false;
  }
  /** Every notice that comes while `act` is done and `s` seconds after, as "its key: its words". */
  async function heard(act, s = 1.5) {
    const told = () => [...document.querySelectorAll('[data-testid="notification"]')], old = new Set(told().map((n) => n.dataset.notificationId)), seen = new Map();
    await during(() => { for (const n of told()) if (!old.has(n.dataset.notificationId)) seen.set(n.dataset.notificationId, `${n.dataset.notificationKey}: ${n.textContent.trim()}`); }, act, s);
    return [...seen.values()];
  }

  // ---- the page and what is round it: storage, another tab, the screen's size, the sound, a fall (screens.js, saves.js)
  /** The world as it lies in storage now: `id`, or the one in play. */
  const onDisk = (id = S()._sessionWorldId) => JSON.parse(localStorage.getItem(`crafty_world_save_${id}`) ?? 'null');
  let refused = null;
  function fits() { if (refused) Storage.prototype.setItem = refused; refused = null; }
  /** From here on the browser has no room for anything of the game's, until `fits()` or the end of the scene; with `reload`, until the page is closed. */
  function full() {
    fits();
    const { setItem } = Storage.prototype;
    refused = setItem;
    Storage.prototype.setItem = function put(k, v) { if (String(k).startsWith('crafty')) throw new DOMException('no room', 'QuotaExceededError'); return setItem.call(this, k, v); };
  }
  /** What another tab of the game writes: a page of its own does it, so the browser tells this one as it would. */
  async function otherTab(entries) { await window.__cornersTab?.(entries); await step(4); }
  /** What is held is turned 'upright' or 'sideways'; `size` makes a computer's window another. The next scene finds it as it was. */
  async function turn(way) { await window.__cornersTurn?.(way); hands.forget?.(); await step(20); arrive(); }
  async function size(width, height) { await window.__cornersSize?.(width, height); await step(20); arrive(); }
  /** With `reload: 'leaves'`: `act` presses what makes the page go by itself, and `out` is what `after` gets. Nothing of `play` comes after it. */
  async function leaves(out, act) {
    await window.__cornersLeaves?.({ bad: [...faults], notes: [...notes], out, game: 0, real: 0, gone: true });
    await act();
    for (const until = window.__clock.realNow() + 20_000; window.__clock.realNow() < until;) await step();
    player.fail('the page was not opened anew');
  }
  /** The takes that sounded while `act` was done and `s` seconds after: the same take is the same object. */
  async function sounds(act, s = 1) { await step(); const since = performance.now(); await step(); await act(); await seconds(s); return sounded.filter((x) => x.at > since).map((x) => x.take); }
  /** The pieces of music that play now, by their files: day, night, fight, boss, temple, pirate. */
  const music = () => [...tunes].filter((el) => !el.paused).map((el) => /\/music\/(\w+)/.exec(el.src)?.[1]).filter(Boolean);
  /** The second button with the block in hand: it is taken in hand first (src/input/inHand.ts), but by a thumb, which has a button for it. */
  async function lay() {
    if (!S().building && hands.kind === 'keys') { hands.key('KeyC'); await step(2); }
    if (!S().building && hands.kind === 'pad') hands.press('l2', 'l1'); else hands.use();
  }
  /** A flask, or with none left a potion, by its own press in play; it takes a moment (src/game/flasks.ts). */
  async function drink() { hands.drink(); await seconds(1.1); }
  /** A blow nobody lives through, whatever else is up. */
  async function fell() { set({ _spawnTime: 0, damageLockouts: {} }); S().damagePlayer(1e6, 'zombie'); await step(3); }

  return {
    onDisk, full, fits, otherTab, turn, size, leaves, sounds, music, lay, drink, fell,
    ok, is, between, say, faults, notes, soon, watch, during, spends, start, down, over, alone, wild, look, lookAt, yaw, ahead, view, put, lift, foe, up, chest, now, holds,
    cast, strike, dodge, jump, run, wake, press, talk, prompt, reads, heard, page, tap, mountUp, set, byId, openPanel, nearestShrine, landAt,
    seconds, step, hands, player, picture: player.picture,
    /** The hero, as robotEyes tells: { ready, move, reaction, guard, behind, stage, doing, grounded, body }. */
    hero,
    /** How often `what` has met since the scene began: 'steam', 'thaw', 'burst:fire', 'grow'... (src/powers/met.ts). */
    met: (what) => (eyes().met[what] ?? 0) - (metThen[what] ?? 0),
    /** As it was when the scene began: { health, mana, ember, coins, xp, at }. */
    get was() { return mark; },
    get spot() { return spot; },
    /** The trees that stand, as [x, y, z]. */
    trees: () => [...eyes().trees.values()].flatMap((c) => Array.from({ length: c.length / TREE_STRIDE }, (_, i) => [c[i * TREE_STRIDE], c[i * TREE_STRIDE + 1], c[i * TREE_STRIDE + 2], c[i * TREE_STRIDE + 3]])).filter((tree) => tree[3] < STUMP),
  };
}

// The robot's script has a copy of its own of what tells the land (places.js landAt), and a scene may ask it for a height before anything else has said
// which land that is: the first scene of a page was set down by the heights of another world.
import { seedClimate } from '../../../src/world/climate.ts';
seedClimate(SEED);
