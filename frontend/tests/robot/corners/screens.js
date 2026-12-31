// screens.js: the pages, the screens and the sound where two things meet: a page that must let go, a phone turned, a controller's way in and out, a fall behind a page.
import { S, body, count, far, openPanel } from '../page/see.js';
import { HOME_RING } from '../../../src/world/hubLayout.ts';
import { shrineOf } from './places.js';

const css = (id) => `[data-testid="${id}"]`;
/** The way out that a hand can press: the same one the robot's `close` takes. */
const wayOut = (t) => t.byId('choice-later') ?? [...document.querySelectorAll('[role="dialog"] button, [data-testid$="-close"]')].find((b) => /close|关闭/i.test(b.getAttribute('aria-label') ?? '') || /-close$/.test(b.dataset.testid ?? ''));
/** Nothing of `el` is past the edge of the screen. */
const whole = (el) => { const r = el?.getBoundingClientRect(); return !!r && r.width > 1 && r.left > -1.5 && r.top > -1.5 && r.right < innerWidth + 1.5 && r.bottom < innerHeight + 1.5; };
let there = 1;
/** Where `el` lies and how large the screen is, for whoever reads that it is not whole. */
const lies = (el) => { const r = el?.getBoundingClientRect(); return r ? `${[r.left, r.top, r.right, r.bottom].map(Math.round)} on a screen of ${innerWidth} by ${innerHeight}` : 'nothing is there'; };
/** The hands are the game's again: nothing is up, nobody runs by themselves, and a push of the stick is a walk. Whoever has just walked glides on for most of a metre. */
async function mine(t, after) {
  t.is(openPanel(), [], `what is up ${after}`);
  await t.seconds(0.4);
  const a = body(); await t.seconds(0.3);
  t.ok(far(a, body()) < 0.3, `the hero runs by themselves ${after}`);
  t.look((there = -there) > 0 ? 0 : Math.PI, 0);
  const b = body(); await t.run({ f: 1 }, 0.5);
  t.ok(far(b, body()) > 1, `the hero cannot be walked ${after}: ${far(b, body()).toFixed(1)} m in half a second`);
}
/** Whether the world goes on: its clock, over a second. */
async function runs(t) { const a = t.now(); await t.seconds(1); return t.now() - a > 600; }
/** Up from the death screen by its button, and whatever was open before put away. */
async function rises(player, t, after) {
  const button = await t.soon(() => t.byId('death-respawn'), 5);
  if (!t.ok(button, `no way to rise ${after}`)) return;
  await t.seconds(1.5);
  t.ok(t.hands.free(t.byId('death-respawn')), `the button to rise cannot be pressed ${after}`);
  await t.tap(css('death-respawn'), 'Respawn');
  t.ok(await t.soon(() => S().isAlive, 5), `nobody rose ${after}`);
  await t.seconds(1);
  if (openPanel().length) await player.close(); else await player.play();
  await t.soon(() => t.hero()?.grounded, 5);
}
const rich = { 'Weapon Crate': 1 };
const gained = (before) => Object.entries(S().inventory.blocks).filter(([k, n]) => n > (before[k] ?? 0) && k !== 'Weapon Crate').map(([k]) => k);
const FLAGS = ['showInventory', 'showPowers', 'showQuestLog', 'showAchievements', 'showFieldGuide', 'showBuildingTools', 'showLandMap', 'showSettings'];

export const screens = [
  // ---- in, round and out
  {
    id: 'screens-round-the-tabs', hands: ['keys', 'pad'], from: {}, limit: 120,
    proves: ['screens-tabs-qe', 'screens-tabs-l1r1', 'screens-bag-open-pad', 'screens-powers-open-pad', 'screens-journal-open-pad', 'screens-feats-open-pad', 'screens-creatures-open-pad', 'screens-build-open-pad', 'screens-settings-open-pad'],
    does: 'from the bag every page is gone round by one button and back by the other, each of them drawn, and Esc gives the game back',
    async play(player, _s, t) {
      const on = () => (t.hands.kind === 'pad' ? t.hands.press('r1') : t.hands.key('KeyE')), before = () => (t.hands.kind === 'pad' ? t.hands.press('l1') : t.hands.key('KeyQ'));
      t.hands.key('Tab');
      if (!t.ok(await t.soon(() => S().showInventory, 5), 'the bag did not open')) return;
      const seen = [];
      for (let i = 0; i < FLAGS.length; i++) {
        const [flag, more] = openPanel();
        t.ok(!more, `two pages at once: ${openPanel()}`);
        t.ok(await t.soon(() => document.querySelector('[role="dialog"]')?.textContent.trim().length > 20, 8), `${flag} is empty`);
        seen.push(flag);
        on(); await t.soon(() => openPanel()[0] !== flag, 2); await t.seconds(0.3);
      }
      t.is([...seen].sort(), [...FLAGS].sort(), 'the pages on the way round');
      t.is(openPanel(), ['showInventory'], 'once round');
      before(); await t.seconds(0.4);
      t.is(openPanel(), ['showSettings'], 'one step back from the bag');
      await player.close();
      await mine(t, 'after the last page was closed');
    },
  },
  {
    id: 'screens-every-page-lets-go', proves: ['screens-controls-open-pad', 'screens-controls-open-touch', 'screens-tabs-friends'], from: {}, limit: 240,
    does: 'each of twelve pages can be closed, and then the hero walks; while one is up no press moves them',
    async play(player, _s, t) {
      for (const name of ['bag', 'powers', 'quests', 'feats', 'guide', 'build', 'settings', 'controls', 'worlds', 'friends', 'crates', 'forge']) {
        await t.page(name);
        if (t.hands.kind !== 'touch') { const a = body(); t.hands.move({ f: 1 }); await t.seconds(0.35); t.hands.move(); t.ok(far(a, body()) < 0.2, `the hero walks behind the page of ${name}`); }
        t.is(openPanel().length, 1, `pages up as ${name} is read`);
        await player.close();
        await mine(t, `after ${name}`);
      }
    },
  },
  {
    id: 'screens-pause-by-thumb', proves: ['screens-thumb-pause-settings', 'screens-controls-touch-pause'], hands: ['touch'], from: {},
    does: 'the pause button stops the world and brings the settings, and Resume gives the game back',
    async play(player, _s, t) {
      await t.tap(css('touch-pause'), 'the pause button');
      t.ok(await t.soon(() => S().showSettings && t.byId('settings-resume'), 6), `the pause button brought ${openPanel()} and no settings`);
      t.is(await runs(t), false, 'the world goes on behind it');
      await t.tap(css('settings-resume'), 'Resume'); await t.seconds(0.6);
      await player.play();
      await mine(t, 'after Resume');
    },
  },
  {
    id: 'screens-pause-by-pad', proves: ['screens-pause-pad'], hands: ['pad'], from: {},
    does: 'Start stops the world and opens the settings, and Start again goes on',
    async play(_p, _s, t) {
      t.hands.press('start');
      t.ok(await t.soon(() => S().showSettings, 4), 'Start did not open the settings');
      await t.seconds(0.5);
      t.is(await runs(t), false, 'the world goes on behind them');
      t.hands.press('start');
      t.ok(await t.soon(() => !S().showSettings, 4), 'Start did not close them');
      t.is(await runs(t), true, 'the world goes on after');
      await mine(t, 'after Start');
    },
  },
  {
    id: 'screens-pad-goes-dead', proves: ['screens-pause-pad-lost'], hands: ['pad'], from: {},
    does: 'a controller whose battery runs out in a fight stops the world, and the game goes on with it once it is back',
    async play(player, _s, t) {
      t.foe('zombie', { d: 6 });
      const pads = navigator.getGamepads;
      t.hands.move({ f: 1 }); await t.seconds(0.2);
      try {
        navigator.getGamepads = () => [null, null, null, null];
        await t.seconds(0.6);
        const a = body(), health = S().playerHealth;
        t.is(await runs(t), false, 'the world goes on with nobody holding anything');
        await t.seconds(2);
        t.ok(far(a, body()) < 0.3, `the hero ran on, ${far(a, body()).toFixed(1)} m`);
        t.ok(S().playerHealth >= health, 'the hero was hurt meanwhile');
      } finally { t.hands.move(); navigator.getGamepads = pads; window.dispatchEvent(new Event('gamepadconnected')); }
      t.alone();
      await t.seconds(0.4);
      if (openPanel().length) await player.close(); else { t.hands.press('south'); await t.seconds(0.3); await player.play(); }
      t.is(await runs(t), true, 'the world goes on once it is back');
      await mine(t, 'once it is back');
    },
  },
  {
    id: 'screens-two-buttons-at-once', proves: ['screens-mix-two-pages-pad'], hands: ['pad'], from: {},
    does: 'Select and Start pressed together open one page, which lets go again',
    async play(player, _s, t) {
      t.hands.press('select', 'start'); await t.seconds(0.8);
      t.ok(openPanel().length <= 1, `both are up: ${openPanel()}`);
      t.ok(openPanel().length === 1, 'neither is up');
      if (openPanel().length) await player.close();
      await mine(t, 'after it');
    },
  },
  {
    id: 'screens-dial-by-pad', proves: ['screens-set-dial-pad', 'sound-vol-pad-dial'], hands: ['pad'], from: {},
    does: 'left and right turn the music\'s dial by a step and down leaves it; what it stands at is kept',
    async play(player, _s, t) {
      try {
        await t.page('settings');
        await t.tap('input[aria-label="Music volume"]', 'the music\'s dial');
        const dial = document.querySelector('input[aria-label="Music volume"]'), at = S().musicVolume;
        t.ok(document.activeElement === dial, 'the ring is not on the dial');
        for (let i = 0; i < 4; i++) { t.hands.press('left'); await t.seconds(0.2); }
        t.hands.press('right'); await t.seconds(0.2);
        t.between(S().musicVolume, at - 0.16, at - 0.14, 'the music after four steps down and one up');
        t.hands.press('down'); await t.seconds(0.2);
        t.ok(document.activeElement !== dial && document.activeElement !== document.body, 'the ring would not leave the dial');
        t.is(JSON.parse(localStorage.getItem('crafty_settings') ?? '{}').musicVolume, S().musicVolume, 'the music in storage');
        await player.close();
      } finally { S().setMusicVolume(1); S().setSfxVolume(1); S().setLookSensitivity(1); S().setJuiceIntensity(1); }
    },
  },
  {
    id: 'screens-read-by-pad', proves: ['screens-panel-pad-scroll'], hands: ['pad'], from: {},
    does: 'the Feats have nothing to press, and the right stick reads them to their end',
    async play(player, _s, t) {
      await t.size(1024, 576);
      await player.play();
      await t.page('feats');
      const lists = () => [...document.querySelectorAll('[role="dialog"] *')].filter((el) => el.scrollHeight > el.clientHeight + 8 && /auto|scroll/.test(getComputedStyle(el).overflowY));
      const [list] = lists();
      if (!t.ok(list, 'they all fit in a small window: this shows nothing')) return;
      for (let i = 0; i < 150; i++) { t.hands.turn(0, -0.06); await t.step(); }
      t.ok(list.scrollTop + list.clientHeight > list.scrollHeight - 4, `after five seconds of the stick ${Math.round(list.scrollTop)} of ${list.scrollHeight - list.clientHeight} dots are read`);
      await player.close();
      await mine(t, 'after it');
    },
  },
  {
    id: 'screens-title-by-hand', proves: ['screens-title-pad', 'saves-continue-pad', 'screens-title-friends', 'screens-tabs-title'], from: { level: 14 }, reload: 'title', limit: 120,
    does: 'on the title Friends, Worlds and Settings open and lead back to it, nobody\'s game begins meanwhile, and Continue goes into the same world',
    async play() { return {}; },
    async after(player, _s, t) {
      t.ok(t.byId('title-screen'), 'there is no title');
      for (const [line, flag] of [['title-friends', 'showFriends'], ['title-worlds', 'showWorldManager'], ['title-settings', 'showSettings']]) {
        await t.tap(css(line), line);
        if (!t.ok(await t.soon(() => S()[flag] && document.querySelector('[role="dialog"] button'), 8), `${line} opened nothing`)) continue;
        await t.seconds(0.5);
        if (flag === 'showSettings') t.is(document.querySelectorAll('[role="tab"]').length, 1, 'tabs before a game has begun');
        if (t.hands.kind === 'touch') t.hands.tap(wayOut(t), 'the way back'); else t.hands.key('Escape');
        t.ok(await t.soon(() => !S()[flag], 3), `${line} would not close`);
        t.ok(await t.soon(() => t.byId('title-continue') && t.hands.free(t.byId('title-continue')), 4), `no Continue after ${line}`);
        t.is(S().gameStarted, false, `the game began behind ${line}`);
      }
      await t.tap(css('title-continue'), 'Continue');
      t.ok(await t.soon(() => S().gameStarted && body(), 10), 'Continue began nothing');
      await player.play();
      t.is(S().level, 14, 'the level of the world it opened');
      await mine(t, 'after Continue');
    },
  },
  {
    id: 'screens-map-light', proves: ['screens-map-carries'], limit: 150, from: () => ({ lit: [shrineOf(42).key] }),
    does: 'from the map of the land the old light carries whoever asks home, out of the air too, and out again to a shrine they lit; what they walked past is on it',
    async play(player, _s, t) {
      const open = async () => {
        if (t.hands.kind === 'keys') t.hands.key('KeyM'); else if (t.hands.kind === 'pad') t.hands.press('l2', 'down'); else await t.tap(css('map-open'), 'the small map');
        return t.ok(await t.soon(() => S().showLandMap && t.byId('land-board'), 8), 'no map of the land');
      };
      const by = async (id, at, name) => {
        if (!await open()) return false;
        await t.seconds(0.6);
        await t.tap(css(id), name); await t.tap(css('land-go'), 'Go by the light');
        t.ok(await t.soon(() => S().journey && !openPanel().length, 3), `no light came for ${name}, and open are ${openPanel().join() || 'no pages'}`);
        t.ok(await t.soon(() => far(body(), at) < 16 && !S().journey && !S().resumeSpawn, 60), `they are ${far(body(), at).toFixed(0)} m from ${name}`);
        return t.ok(await t.soon(() => t.hero().grounded, 8), `they stand on nothing by ${name}`);
      };
      t.ok(S().landSeen.length > 100, 'nothing is seen of the land');
      if (t.hands.kind === 'pad') { // it moves the land by the right stick, and marks the middle
        if (!await open()) return;
        await t.tap(css('land-mark-here'), 'the mark');
        t.ok(await t.soon(() => S().landMark && far(S().landMark, body()) < 12, 3), 'the mark is not where they stand');
        await player.close();
      }
      await t.lift(12);
      if (!await by('land-home', HOME_RING, 'home')) return;
      await mine(t, 'after the light');
      const s = shrineOf(42);
      if (await by(`land-lit:${s.key}`, s, 'the shrine')) await mine(t, 'after the second light');
    },
  },
  {
    id: 'screens-treasure-map', proves: ['screens-map-open-touch', 'screens-map-open-pad', 'screens-map-turned'], from: { missions: { maps: { heard: true, seen: true, m1: true } } },
    does: 'the map of the land opens by a key, by the controller and by a press on the small map, and from it the treasure map, which is sharp and whole however the glass is turned, and folds up again',
    async play(player, _s, t) {
      if (t.hands.kind === 'keys') t.hands.key('KeyM'); else if (t.hands.kind === 'pad') t.hands.press('l2', 'down'); else await t.tap(css('map-open'), 'the small map');
      if (!t.ok(await t.soon(() => S().showLandMap && t.byId('land-board'), 8), 'no map of the land')) return;
      await t.tap(css('land-pirates'), 'the treasure map on it');
      if (!t.ok(await t.soon(() => S().showSeaMap && t.byId('sea-map')?.width > 0, 8), 'no map')) return;
      await t.seconds(0.5);
      const seen = (how) => {
        const c = t.byId('sea-map'), needs = Math.min(1600, c.clientWidth * Math.min(2, devicePixelRatio));
        t.ok(c.width > needs * 0.92, `${how} it is drawn ${c.width} dots wide where the screen shows ${Math.round(needs)}`);
        t.ok(whole(c), `${how} it is cut off`);
        t.ok(t.hands.free(t.byId('sea-map-close')), `${how} its way out cannot be pressed`);
      };
      seen('as it opens');
      if (t.hands.kind === 'touch') { await t.turn('upright'); seen('turned upright'); await t.turn('sideways'); seen('turned back'); }
      await player.close();
      await mine(t, 'after the map');
    },
  },

  // ---- the glass turned, the window dragged
  {
    id: 'screens-turned-with-a-page', proves: ['screens-worlds-many'], hands: ['touch'], from: { bag: { 'Health Potion': 2 } }, limit: 180,
    does: 'the glass turned with a page up: the page is whole both ways, its way out can be pressed, and every button is under the thumb after',
    async play(player, _s, t) {
      for (const name of ['bag', 'powers', 'quests', 'settings', 'worlds', 'forge']) {
        await t.page(name);
        for (const way of ['upright', 'sideways']) {
          await t.turn(way);
          t.ok(openPanel().length === 1, `${name}, turned ${way}: ${openPanel().length} pages are up`);
          t.ok(whole(document.querySelector('[role="dialog"]')), `${name}, turned ${way}, is not whole on the screen: ${lies(document.querySelector('[role="dialog"]'))}`);
          t.ok(wayOut(t) && t.hands.free(wayOut(t)), `${name}, turned ${way}: its way out cannot be pressed`);
          t.ok(document.documentElement.scrollWidth <= innerWidth + 1, `${name}, turned ${way}: the page is wider than the glass`);
        }
        await player.close();
      }
      for (const b of ['touch-action', 'touch-jump', 'touch-bag', 'touch-pause']) t.ok(t.byId(b) && whole(t.byId(b)) && t.hands.free(t.byId(b)), `${b} cannot be pressed after it`);
      await mine(t, 'after six pages turned');
    },
  },
  {
    id: 'screens-turned-in-the-reel', proves: ['screens-turn-crate', 'screens-turn-choice'], hands: ['touch'], from: { bag: rich, level: 9, owed: ['any'] }, limit: 120,
    does: 'the glass turned while a crate\'s reel runs, and while a rune is chosen: the reel stops on the weapon that is in the bag, and the three can all be pressed',
    async play(player, _s, t) {
      const had = { ...S().inventory.blocks };
      await t.page('crates');
      await t.tap(css('crate-open'), 'Open');
      t.ok(await t.soon(() => t.byId('crate-reel'), 4), 'no reel');
      await t.seconds(0.5); await t.turn('upright'); await t.turn('sideways');
      const won = await t.soon(() => t.byId('crate-won')?.dataset.weapon, 12);
      t.ok(won && gained(had).includes(won), `the reel stopped on ${won}, and what is new in the bag is ${gained(had)}`);
      await player.close();
      await t.page('powers');
      t.ok(await t.soon(() => t.byId('rune-choice'), 5), 'no runes to choose from');
      for (const way of ['upright', 'sideways']) {
        await t.turn(way);
        const cards = [...document.querySelectorAll('.choice-card')];
        t.is(cards.length, 3, `runes, turned ${way}`);
        t.ok(cards.every((c) => t.hands.free(c)) && t.hands.free(t.byId('choice-later')), `turned ${way} not all of them can be pressed`);
      }
      await player.close();
      await mine(t, 'after it');
    },
  },
  {
    id: 'screens-window-dragged', proves: ['screens-layout-window', 'screens-zoom-browser'], hands: ['keys'], from: { bag: { 'Health Potion': 1 } }, limit: 180,
    does: 'a computer\'s window made small, or its zoom set to twice, keeps every piece of the HUD in it, and every page can be read to its end and left',
    async play(player, _s, t) {
      for (const [w, h] of [[640, 360], [853, 480], [700, 900], [1920, 992]]) {
        await t.size(w, h);
        await player.play();
        t.is(t.byId('hud')?.dataset.hud, 'keys', `the layout at ${w} by ${h}`);
        for (const id of ['stat-stack', 'hotbar', 'hud-compass', 'radial-minimap']) t.ok(whole(t.byId(id)), `${id} is ${t.byId(id) ? 'cut off' : 'not there'} at ${w} by ${h}`);
        for (const name of ['bag', 'powers', 'quests', 'settings']) {
          await t.page(name);
          t.ok(wayOut(t) && t.hands.free(wayOut(t)), `at ${w} by ${h} the way out of ${name} cannot be pressed`);
          // The last thing to press; and of a page that is all words, the last of them.
          const last = ['button:not([disabled])', 'li, p'].map((all) => [...document.querySelector('[role="dialog"]').querySelectorAll(all)].filter((b) => b.getClientRects().length).at(-1)).find(Boolean);
          t.ok(last && t.hands.free(last), `at ${w} by ${h} the end of ${name}, "${last?.textContent.trim().slice(0, 30)}", is out of reach`);
          await player.close();
        }
      }
    },
  },
  {
    id: 'screens-laptop-with-glass', proves: ['screens-layout-touch-laptop', 'screens-pause-esc-touch-laptop'], hands: ['keys'], from: { glass: true }, page: true,
    does: 'a laptop whose screen can be touched is a laptop: the keyboard\'s HUD, Esc opens the settings; a finger brings the thumb buttons, and the next key takes them away',
    async play(player, _s, t) {
      t.say(`${navigator.maxTouchPoints} touch points, a fine pointer: ${window.matchMedia?.('(pointer: fine)').matches}`);
      t.is([t.byId('hud')?.dataset.hud, !!t.byId('touch-action')], ['keys', false], 'the layout, and thumb buttons');
      t.hands.escape();
      t.ok(await t.soon(() => S().showSettings, 3), 'Esc brought no settings');
      await player.close();
      const finger = (type) => document.querySelector('canvas').dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, pointerType: 'touch', pointerId: 77, isPrimary: true, clientX: innerWidth / 2, clientY: innerHeight / 3 }));
      finger('pointerdown'); await t.step(2); finger('pointerup');
      t.ok(await t.soon(() => t.byId('touch-action'), 3), 'a finger on the glass brings no buttons for it');
      t.hands.hold('KeyW', true); await t.seconds(0.2); t.hands.hold('KeyW', false);
      t.ok(await t.soon(() => !t.byId('touch-action') && t.byId('hud')?.dataset.hud === 'keys', 3), 'the thumb buttons stay over the game of whoever is back at the keys');
      await player.play();
      await mine(t, 'after it');
    },
  },

  // ---- won, chosen, fallen
  {
    id: 'screens-crate-left-turning', proves: ['screens-crate-close-turning'], from: { bag: rich },
    does: 'a crate\'s page closed while the reel turns: the weapon is in the bag, and the player is told which',
    async play(player, _s, t) {
      const had = { ...S().inventory.blocks };
      await t.page('crates');
      await t.tap(css('crate-open'), 'Open'); await t.seconds(0.4);
      t.ok(!t.byId('crate-won'), 'it was over at once');
      const heard = await t.heard(() => player.close(), 3), [won] = gained(had);
      t.ok(won, 'nothing new is in the bag');
      t.ok(heard.some((n) => n.startsWith('crate.left') && (!won || n.includes(won))), `it holds ${won}, and what was said is: ${heard.join(' | ') || 'nothing'}`);
      await mine(t, 'after it');
    },
  },
  {
    id: 'screens-rune-chosen', proves: ['screens-rune-choice-keys', 'screens-rune-choice-pad', 'screens-rune-choice-two'], from: { level: 9, owed: ['any', 'any'], won: [] },
    does: 'of three runes the one that is pressed is theirs, the next three come after it, and those can wait',
    async play(player, _s, t) {
      await t.page('powers');
      if (!t.ok(await t.soon(() => t.byId('rune-choice'), 5), 'no runes to choose from')) return;
      const offer = [...S().runeBook.offer ?? []], want = offer[1]; // the third may be a bargain, and that is no rune
      if (t.hands.kind === 'keys') t.hands.key('Digit2'); else await t.tap(css(`choice-${want}`), want);
      await t.seconds(0.6);
      t.is(Object.keys(S().runeBook.owned), [want], 'runes owned');
      t.is(S().runeBook.owed.length, 1, 'choices still owed');
      t.ok(await t.soon(() => t.byId('rune-choice') && S().runeBook.offer?.join() !== offer.join(), 3), 'the second choice did not come');
      await t.tap(css('choice-later'), 'Later'); await t.seconds(0.4);
      t.ok(!t.byId('rune-choice') && S().showPowers, 'Later did not lead to the page');
      await player.close();
      t.is(S().runeBook.owed.length, 1, 'choices owed after it');
      await mine(t, 'after it');
    },
  },
  {
    id: 'screens-fallen-behind-a-page', proves: ['screens-death-page-open', 'screens-death-rune', 'screens-death-rise-pad'], from: { level: 9, owed: ['any'] }, limit: 120,
    does: 'who falls with a page open, or with three runes before them, sees that they fell, can press Respawn, and has the game back after',
    async play(player, _s, t) {
      for (const name of ['bag', 'powers']) {
        await t.page(name);
        await t.fell();
        t.is(S().isAlive, false, `alive after a deadly blow behind ${name}`);
        await rises(player, t, `behind ${name}`);
        await mine(t, `after a fall behind ${name}`);
      }
      t.is(S().runeBook.owed.length, 1, 'choices of a rune still owed');
    },
  },
  {
    id: 'screens-rise-by-two-presses', proves: ['screens-death-rise-pad'], hands: ['pad'], from: {},
    does: 'fallen, a controller\'s A takes the button in hand and A again rises',
    async play(player, _s, t) {
      await t.fell(); await t.seconds(2);
      t.hands.press('south'); await t.seconds(0.4);
      if (!S().isAlive) { t.hands.press('south'); await t.seconds(0.4); }
      t.ok(await t.soon(() => S().isAlive, 3), 'two presses of A and they lie there still');
      await player.play(); await t.soon(() => t.hero()?.grounded, 5);
      await mine(t, 'after rising');
    },
  },
  {
    id: 'screens-ending-by-pad', proves: ['screens-end-pad'], hands: ['pad'], from: { level: 25 }, limit: 120,
    does: 'the presses of the last blow choose nothing on the ending, and then a controller finds its way to Stay',
    async play(player, _s, t) {
      t.set({ endingPending: true, gameWon: true });
      if (!t.ok(await t.soon(() => t.byId('ending-screen'), 30), 'no ending')) return;
      for (let i = 0; i < 6; i++) { t.hands.press(i % 2 ? 'south' : 'r1'); await t.seconds(0.15); }
      t.ok(S().endingPending && !t.byId('ending-ask'), 'a press of the fight chose');
      t.ok(await t.soon(() => document.querySelector('[data-testid="ending-choices"][data-awake]'), 10), 'its ways on never woke');
      await t.tap(css('ending-stay'), 'Stay');
      t.ok(await t.soon(() => !S().endingPending, 4), 'Stay did not close it');
      await player.play();
      await mine(t, 'after the ending');
    },
  },
  {
    id: 'screens-test-refused', proves: ['screens-set-speed-refused'], from: {}, limit: 90,
    does: 'the speed test asked for while nothing can be saved: it does not start, and the page says why',
    async play(player, _s, t) {
      if (S().withFriends) return;
      t.full();
      await t.page('settings');
      t.ok(!t.byId('speed-refused'), 'it is said before it is asked for');
      await t.tap(css('settings-speed'), 'Test the speed'); await t.seconds(0.6);
      t.ok(t.byId('speed-refused')?.textContent.trim().length > 20, 'nothing says why it did not start');
      t.fits();
      await player.close();
      await mine(t, 'after it');
    },
  },

  // ---- what is heard
  {
    id: 'sound-potion-drunk', proves: ['sound-eat'], from: { health: 40, flasks: 0, bag: { 'Health Potion': 2 } },
    does: 'a potion is heard as it is drunk',
    async play(_p, _s, t) {
      const round = new Set(await t.sounds(async () => {}, 2)), left = count('Health Potion');
      const heard = await t.sounds(() => t.drink(), 0.2);
      t.is(count('Health Potion'), left - 1, 'potions left');
      t.ok(heard.some((take) => !round.has(take)), `${heard.length} sounds came, and none that was not there before`);
    },
  },
  {
    id: 'sound-steps-on-stone', proves: ['sound-steps-floor'], from: { at: 'floor' }, limit: 120,
    does: 'steps on a stone floor somebody built over a meadow are other sounds than steps on the land',
    async play(_p, _s, t) {
      const walk = async () => { for (const yaw of [0, 1.57, 3.14, 4.71]) { t.look(yaw, 0); await t.run({ f: 1 }, 1.2); } };
      const still = new Set(await t.sounds(async () => {}, 2)), steps = async () => (await t.sounds(walk, 0.1)).filter((take) => !still.has(take));
      const stone = await steps(), at = t.spot;
      const land = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => ({ x: at.x + Math.cos(k * 0.785) * 27, z: at.z + Math.sin(k * 0.785) * 27 })).map((p) => ({ ...p, ...t.landAt(p.x, p.z) })).find((p) => !p.wet && !p.river);
      if (!t.ok(land, 'no dry land beside the floor')) return;
      await t.put({ x: land.x, y: land.y, z: land.z });
      const earth = await steps(), same = earth.filter((take) => stone.includes(take)).length;
      t.ok(stone.length > 6 && earth.length > 6, `${stone.length} steps were heard on the stone and ${earth.length} on the land`);
      t.ok(same < earth.length / 3, `${same} of the ${earth.length} steps on the land are sounds that the stone made too`);
      return { stone: stone.length, land: earth.length, same, biome: land.biome };
    },
  },
  {
    id: 'sound-music-of-a-fight', proves: ['sound-music-dead', 'screens-set-mute'], from: { level: 20 }, limit: 180,
    does: 'the day\'s music gives way to the fight\'s, that ends on the death screen, the day\'s comes back, and Mute All leaves none',
    async play(player, _s, t) {
      if (!t.ok(await t.soon(() => t.music().includes('day'), 30), `by day there plays ${t.music()}`)) return;
      for (const side of [-3, 0, 3]) t.foe('zombie', { d: 9, side, hp: 9000, damage: 0 });
      t.ok(await t.soon(() => t.music().includes('fight'), 15), `with three after the hero there plays ${t.music()}`);
      await t.fell();
      t.ok(await t.soon(() => !t.music().includes('fight'), 25), 'twenty-five seconds dead, and the fight\'s music plays on');
      t.alone();
      await rises(player, t, 'after the fight');
      t.ok(await t.soon(() => t.music().join() === 'day', 20), `risen, with nobody about, there plays ${t.music()}`);
      try {
        await t.page('settings');
        await t.tap('[role="switch"][aria-label="Mute All"]', 'Mute All');
        t.ok(await t.soon(() => !t.music().length, 5), `muted, there plays ${t.music()}`);
        await t.tap('[role="switch"][aria-label="Mute All"]', 'Mute All');
        t.ok(await t.soon(() => t.music().includes('day'), 8), 'and with the sound on again nothing plays');
        await player.close();
      } finally { S().setMasterMuted(false); }
    },
  },
];
