#!/usr/bin/env node
/**
 * ui-eyes.mjs: photograph every screen a player reads (the title, the panels, the HUD; `title-world` is the title once the world behind it is drawn) at desktop, iPad and phone sizes
 * and in both languages, on a machine with no GPU. The dev server's test bridge opens the screens; the world behind them
 * is not drawn, so judge layout, type and colour here and the world in look.yml.
 *
 * Usage: node scripts/visual/ui-eyes.mjs [--out dir] [--devices desktop,ipad,phone,phone-side] [--locales en,zh-CN]
 *          [--screens title,settings,...] [--url http://host:port] [--profile fresh|returning] [--card]
 * --card: on a Mac, drawn on its card, with the world behind them: a commit to a branch that says `[screens inventory,powers --devices phone]` gets
 *   these at refs/lab/<day>-<sha8>-screens (.github/workflows/film.yml).
 * --url uses a server that is already up. Exit 0 = every shot written; 3 = could not look, with the reason.
 */
import { chromium } from '@playwright/test';
import { existsSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { serveVite, probePort } from './_serve.mjs';
import { localChromium, softwareLaunch } from './local-eyes.mjs';
import { noPicture } from '../../tests/_support/noPicture.js';
import { takeSoftCard } from '../../tests/_support/softCard.js';
import { initArgs, initScript } from './_lookbookPage.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d; };
const PORT = probePort(import.meta.url);
const CARD = process.argv.includes('--card');
const OUT = resolve(arg('--out', '/tmp/ui-eyes'));
mkdirSync(OUT, { recursive: true });

const DEVICES = {
  desktop: { viewport: { width: 1440, height: 900 } },
  ipad: { viewport: { width: 1180, height: 820 }, touch: true },
  'ipad-tall': { viewport: { width: 820, height: 1180 }, touch: true },
  phone: { viewport: { width: 390, height: 844 }, touch: true, dpr: 2 },
  'phone-side': { viewport: { width: 844, height: 390 }, touch: true, dpr: 2 },
};

// The bag, the wallet and the vitals a mid-game player holds, so a panel is judged full rather than empty.
const STOCK = {
  grass: 42, dirt: 118, stone: 230, wood: 64, cobblestone: 12, glass: 8, lantern: 6, chest: 1,
  'Health Potion': 3, 'Mana Potion': 2, 'Iron Sword': 1, 'Golden Crown': 1, 'Leather Boots': 1, Diamond: 2, Leather: 5,
  Emerald: 3, Bone: 4, Arrow: 12, 'Iron Nugget': 7, 'Ember Fang': 1, 'Star Fragment': 2, 'Iron Helmet': 1, 'Iron Chestplate': 1, 'Wooden Shield': 1, Everfrost: 1, 'Weapon Crate': 4, "Mason's Maul": 2, Tidepiercer: 1, 'Twin Knives': 1,
};

const WORN = { head: 'Iron Helmet', chest: 'Iron Chestplate', boots: 'Iron Boots', offhand: 'Iron Shield', weapon: 'Everfrost' };

const PROGRESS = {
  binds: 2,
  questSpine: { index: 3 }, missions: { bell: { heard: true, done: true }, mirror: { heard: true } },
  fieldGuide: { seen: ['scorchnewt', 'slagrunner', 'coalkid', 'pyrehorn'], bound: ['scorchnewt'] }, pup: { name: 'Biscuit', stage: 2 },
};

const store = (page, patch) => page.evaluate((p) => window.useGameStore.setState(p), patch);
const PANELS = {
  settings: { showSettings: true }, inventory: { showInventory: true }, powers: { showPowers: true },
  build: { showBuildingTools: true }, quests: { showQuestLog: true }, feats: { showAchievements: true },
  guide: { showFieldGuide: true }, controls: { showControls: true },
  forge: { showForge: true, selectedVillager: { id: 'smith', name: 'Bram', type: 'blacksmith', profession: 'blacksmith' } },
  trade: { showTradingInterface: true, selectedVillager: { id: 'bram', name: 'Bram', type: 'merchant', profession: 'merchant' } },
  worlds: { showWorldManager: true }, credits: { showCredits: true },
  crates: { showCrates: true },
  dark: { showDark: true },
  chest: { showChestInterface: true, activeChestCoords: '0,0,0' },
};
const CLOSED = { showFriends: false, ...Object.fromEntries(Object.values(PANELS).flatMap((p) => Object.keys(p)).map((k) => [k, k.startsWith('show') ? false : null])) };

const MATES = [{ id: 1, name: [3, 5], colour: 2, level: 9, here: true }, { id: 2, name: [11, 2], colour: 3, level: 4, here: true }];
const coop = (page, patch) => page.evaluate(async (p) => { (await import('/src/net/session.ts')).useCoop.setState(p); }, patch);

const SCREENS = {
  title: async (page) => { await page.waitForTimeout(1500); },
  'title-world': null,
  ...Object.fromEntries(Object.entries(PANELS).map(([id, patch]) => [id, async (page) => {
    await store(page, { ...CLOSED, ...patch, gameStarted: true });
    await page.waitForTimeout(CARD ? 2500 : 900);
  }])),
  // A creature that came and lives at home for want of a place, and one that has grown; then the squad's page with some at home (ui/hud/Friend.tsx, ui/SquadPage.tsx).
  friend: async (page) => {
    await page.evaluate(() => import('/src/creatures/creatureLoader.ts').then((m) => m.loadCreatures()));
    const tells = async (up, home, name) => {
      await store(page, { ...CLOSED, gameStarted: true, binds: 2, level: 6, squad: [{ type: 'scorchnewt' }, { type: 'duskhound' }], home });
      await page.evaluate(async (n) => { (await import('/src/ui/friendNews.ts')).useFriendNews.setState({ waiting: [n], up: null }); }, up);
      await page.waitForSelector('[data-testid=friend-card]', { timeout: 15000 });
      await page.waitForTimeout(2200);
      await shot(page, name);
      await page.evaluate(async () => { (await import('/src/ui/friendNews.ts')).useFriendNews.setState({ waiting: [], up: null }); });
    };
    await tells({ kind: 'joined', type: 'aurorel', home: true, first: true }, [{ type: 'aurorel' }], 'friend-legend');
    await tells({ kind: 'grown', type: 'slagrunner', from: 'scorchnewt', first: true }, [], 'friend-grown');
    await store(page, { ...CLOSED, showFieldGuide: true, home: ['aurorel', 'cow', 'frostkit', 'calderox', 'pig'].map((type) => ({ type })) });
    await page.waitForTimeout(1200);
    await page.getByTestId('squad-card-home 0').click();
    await page.waitForTimeout(600);
    await shot(page, 'friend-page');
    return true;
  },
  // The map of the land with some of it seen, the card of a place on it, and all of a player's walks after a week.
  map: async (page) => {
    const walked = (list) => page.evaluate(async (at) => {
      const { look, readSeen, writeSeen } = await import('/src/game/seenLand.ts');
      return writeSeen(at.reduce((seen, [x, z, over]) => look(seen, { x, z }, over), readSeen(undefined)));
    }, list);
    await store(page, { ...CLOSED, gameStarted: true, showLandMap: true, playerPosition: { x: 60, y: 30, z: 120 }, landMark: { x: 210, z: -40 }, landSeen: await walked([[0, 0, 4], [40, 90, 2], [60, 120, 2], [120, 60, 40], [180, -10, 2], [-90, 20, 2]]) });
    await page.waitForFunction(() => document.querySelector('[data-testid=land-board] canvas')?.width > 300, null, { timeout: 15000 });
    await page.waitForTimeout(6000); await shot(page, 'map-first');
    await page.getByTestId('land-home').click(); await page.waitForTimeout(500); await shot(page, 'map-card');
    const far = [[0, 0, 60], [60, 120, 30], [200, 40, 60], [-220, 100, 60], [-60, -260, 60], [120, -420, 70], [300, 240, 60], [-300, 330, 50], [30, 420, 60], [-480, 60, 40], [420, -160, 60]];
    await store(page, { landSeen: await walked(far), litShrines: ['9_9', '-14_6'], landMark: null, questSpine: { index: 3, held: true }, missions: { bell: { done: true }, mirror: { done: true }, pup: { heard: true, seen: true } } });
    await page.getByTestId('land-home').click();
    for (let i = 0; i < 3; i++) await page.keyboard.press('Minus');
    await page.waitForTimeout(9000); await shot(page, 'map-week');
    return true;
  },
  // What came into the bag since it was last open (ui/menu/bagNews.ts).
  'bag-news': async (page) => {
    await store(page, { ...CLOSED, ...PANELS.inventory }); await page.waitForTimeout(500);
    await store(page, CLOSED); await page.waitForTimeout(300);
    await page.evaluate(() => { const s = window.useGameStore.getState(); s.addToInventory('Weapon Crate', 1); s.addToInventory('Iron Axe', 1); s.addToInventory('Blood Cup', 1); s.addToInventory('Bone', 2); });
    await store(page, PANELS.inventory); await page.waitForTimeout(900);
  },
  // The further places of a relic in the bag (game/relics.ts RELIC_PLACES): the second told of and shut, and then open with the third told of.
  relics: async (page) => {
    const bag = await page.evaluate(() => { const s = window.useGameStore.getState(); return { missions: { ...s.missions, lanterns: { heard: true, best: 0 } }, equipment: { ...s.equipment, relic: 'Blood Cup' } }; });
    await store(page, { ...CLOSED, ...PANELS.inventory, ...bag, roadPaid: null });
    await page.waitForTimeout(900); await shot(page, 'relics-shut');
    await store(page, { equipment: { ...bag.equipment, relic2: 'Echo Bell' }, roadPaid: { day: 20818, lit: 5, most: 5 } });
    await page.waitForTimeout(900); await shot(page, 'relics-two');
    await store(page, { equipment: { ...bag.equipment, relic2: 'Echo Bell', relic3: 'Lodestone' }, roadPaid: { day: 20818, lit: 5, most: 10 } });
    await page.waitForTimeout(900); await shot(page, 'relics-three');
    return true;
  },
  // Two weapons struck into a giant one (ui/crates/GiantForging.tsx): the offer, each blow, and what was made.
  forging: async (page) => {
    const two = process.env.WEAPON || 'Reaver';
    await store(page, { ...CLOSED, ...PANELS.forge, gameStarted: true, inventory: { blocks: { [two]: 2, 'Iron Ore': 9 }, tools: {}, magic: {} } });
    await page.getByTestId(`forge-giant-${two}`).click();
    await page.waitForTimeout(400); await shot(page, 'forging-offer');
    await page.getByTestId(`forge-giant-buy-${two}`).click();
    await page.waitForSelector('[data-testid=giant-anvil]'); await shot(page, 'forging-0');
    for (const n of [1, 2]) {
      await page.keyboard.press('Space');
      await page.waitForSelector(`[data-struck="${n}"]`); await shot(page, `forging-${n}`);
    }
    await page.waitForSelector('[data-testid=giant-made]', { timeout: 15000 });
    await page.waitForTimeout(900); await shot(page, 'forging-made');
    return true;
  },
  // With three more worlds kept, so the list is judged with something in it.
  worlds: async (page) => {
    await page.evaluate(() => {
      const kept = [['local_a', 'Skyhold Keep', 9, 7, true, 3], ['local_b', 'The keep with the long name that runs on', 3, 2, false, 40], ['local_c', 'Save_x', 1, 0, false, 900]]
        .map(([id, name, level, nightCount, gameWon, h]) => ({ id, name, saved_at: new Date(Date.now() - h * 36e5).toISOString(), is_owner: true, data: { progression: { level, nightCount }, game_state: { gameWon } } }));
      for (const { data, ...w } of kept) localStorage.setItem(`crafty_world_save_${w.id}`, JSON.stringify({ ...w, ...data }));
      const old = JSON.parse(localStorage.getItem('crafty_world_saves') || '[]').filter((w) => !kept.some((k) => k.id === w.id));
      localStorage.setItem('crafty_world_saves', JSON.stringify([...old, ...kept.map(({ data: _data, ...w }) => w)]));
      window.useGameStore.getState().saveActiveWorld?.({ x: 0, y: 30, z: 0 });
    });
    await store(page, { ...CLOSED, showWorldManager: true, gameStarted: true });
    await page.waitForTimeout(900);
    await shot(page, 'worlds');
    await page.getByTestId('world-delete-local_b').click();
    await page.waitForTimeout(400);
    await shot(page, 'worlds-delete');
    await page.getByTestId('world-create-new').click();
    await page.waitForTimeout(400);
    await shot(page, 'worlds-new');
    return true;
  },
  dark: async (page) => {
    await store(page, { ...CLOSED, showDark: true, gameStarted: true, dark: { step: 7, open: 9, held: [0, 1, 2, 3, 4, 5, 6, 7, 8] } });
    await page.waitForTimeout(900);
    await shot(page, 'dark');
    for (let i = 0; i < 3; i++) await page.getByTestId('dark-down').click();
    await page.waitForTimeout(500);
    await shot(page, 'dark-shut');
    await store(page, { showDark: false });
    await page.waitForTimeout(400);
    await store(page, { showDark: true, dark: { step: 0, open: 1, held: [0] } });
    await page.waitForTimeout(700);
    await shot(page, 'dark-first');
    return true;
  },
  // The pages that tell how far a player has come, part of the way: a build begun, the story and two missions under way,
  // some feats won, a few creatures met.
  ...Object.fromEntries(['powers', 'quests', 'feats', 'guide'].map((id) => [id, async (page) => {
    await store(page, { ...CLOSED, ...PANELS[id], gameStarted: true, ...PROGRESS });
    await page.waitForTimeout(900);
    // a machine drawing a frame a second is still fading the page in
    await page.waitForFunction(() => { const p = document.querySelector('.menu-page'); return p && p.getAnimations().every((a) => a.playState !== 'running'); }, null, { timeout: 20000 });
    if (id !== 'guide') return;
    await shot(page, 'guide');
    await store(page, { fieldGuide: { seen: [], bound: [] }, squad: [], pup: null }); // a new world: it chooses its first
    await page.waitForTimeout(500);
    await shot(page, 'guide-new');
    return true;
  }])),
  hud: async (page) => { await store(page, CLOSED); await play(page); await page.waitForTimeout(1500); },
  // a fight's drops as one line, then the same place once the player has stood and looked
  'hud-loot': async (page) => {
    await store(page, CLOSED); await play(page);
    await page.evaluate(() => { const s = window.useGameStore.getState(); for (const items of [['Iron Nugget'], ['String'], ['Iron Nugget', 'Emerald'], ['String'], ['Bone']]) s.addNotification('notice.mobDropped', 'loot', { vars: { items }, each: true }); });
    await page.waitForTimeout(500);
  },
  'hud-view': async (page) => {
    await store(page, { ...CLOSED, controlsSeen: true }); await play(page);
    await page.waitForSelector('[data-hush]', { state: 'attached', timeout: 25000 }).catch(() => console.log('  the screen never cleared'));
    await page.waitForTimeout(1800);
  },
  'hud-busy': async (page) => {
    await store(page, CLOSED); await play(page);
    await page.evaluate(() => {
      const s = window.useGameStore.getState();
      // held: the game mirrors its own aim over the target several times a second
      window.useGameStore.setState({ playerHealth: 38, ember: 62, setTargetEntity: () => {}, targetEntity: { id: 'x', name: 'zombie', type: 'zombie', health: 30, maxHealth: 60 },
        binds: 2, powers: [{ id: 'dive', icon: 'mana', label: 'Dive' }] });
      import('/src/GameMethods.ts').then((g) => { g.GameMethods.mission.mended = () => [{ x: -16, z: -22 }]; }); // a mission's place, near enough for the map
      s.addNotification?.('Night falls. Hold the Hearth.', 'warning');
      s.addNotification?.('Quest complete', 'success');
    });
    await page.waitForTimeout(900);
  },
  'hud-boss': async (page) => {
    await store(page, CLOSED); await play(page);
    await page.evaluate(() => {
      const s = window.useGameStore.getState();
      window.useGameStore.setState({ playerHealth: 100, ember: 100, setTargetEntity: () => {}, targetEntity: null, bossActive: true, bossHealth: Math.round(s.bossHealth * 0.7), litShrines: ['1_1', '2_2'],
        spineCard: { index: 1, mode: 'done' } });
      s.addNotification?.('The dragon dives', 'danger');
    });
    await page.waitForTimeout(1500);
  },
  // Beside the cold brazier, with a husk ahead taking a blow and a hard one: the prompt and the figures over the foe.
  'hud-act': async (page) => {
    await store(page, { ...CLOSED, hearthLit: false }); await play(page);
    await page.evaluate(() => {
      const s = window.useGameStore.getState();
      const b = s.playerRigidBodyRef?.current, at = b?.translation();
      if (b) b.setTranslation({ x: 0.5, y: at.y + 0.5, z: -1.4 }, true);
    });
    await page.waitForTimeout(1200);
    await page.evaluate(() => {
      const s = window.useGameStore.getState(), cam = window.__threeCamera, d = new cam.position.constructor();
      cam.getWorldDirection(d); d.y = 0; d.normalize();
      const x = cam.position.x + d.x * 4, z = cam.position.z + d.z * 4;
      const had = new Set(window.__craftyTest.call('readMobs').map((m) => m.id));
      s.spawnMob(x, z, 'zombie');
      const m = window.__craftyTest.call('readMobs').find((e) => !had.has(e.id));
      if (m) { window.GameMethods.damageMob(m.id, 12, 'physical'); window.GameMethods.damageMob(m.id, 41, 'fireball'); }
    });
    await page.waitForTimeout(250);
  },
  // A controller in hand: every hint shows its button. One of each maker, in turn.
  pad: async (page) => {
    for (const maker of ['xbox', 'playstation', 'nintendo']) {
      await page.evaluate(async (m) => { (await import('/src/input/pad.ts')).setPadHeld(m); }, maker);
      await store(page, { ...CLOSED, showControls: true }); await page.waitForTimeout(900);
      await shot(page, `pad-${maker}`);
    }
    await page.evaluate(async () => { (await import('/src/input/pad.ts')).setPadHeld(null); });
    return true;
  },
  // A key asks for another, then two that have changed places.
  'controls-keys': async (page) => {
    await store(page, { ...CLOSED, showControls: true, gameStarted: true });
    await page.waitForTimeout(600);
    if (!(await page.getByTestId('key-KeyW').count())) return true; // a finger has none
    await page.getByTestId('key-KeyW').click();
    await page.waitForTimeout(600); await shot(page, 'controls-asks');
    await page.keyboard.press('ArrowUp');
    await page.getByTestId('key-KeyE').click(); await page.keyboard.press('Space');
    await page.waitForTimeout(400); await shot(page, 'controls-moved');
    await page.getByTestId('keys-back').click();
    return true;
  },
  // A wonder that came with a deed, on the HUD; the weapon that holds some, looked at; and Mara's page of them, one known and one not (game/wonders.ts).
  wonders: async (page) => {
    const known = { moonfall: 2, riptide: 1, skyhook: 1, comet: 3, dragonbreath: 1, bubble: 1 }, on = { Everfrost: ['moonfall', 'riptide'] };
    const equipment = await page.evaluate(() => window.useGameStore.getState().equipment);
    await store(page, { ...CLOSED, gameStarted: true, coins: 320, wonders: { known, on }, equipment: { ...equipment, weapon: 'Everfrost' } });
    await page.evaluate(async () => { (await import('/src/ui/wonderNews.ts')).useWonderNews.setState({ waiting: [{ id: 'dragonbreath', tier: 1, isNew: true, inIt: true, weapon: 'Everfrost', from: 'dragon' }], up: null }); });
    await page.waitForSelector('[data-testid=wonder-found]', { timeout: 15000 });
    await page.waitForTimeout(700); await shot(page, 'wonder-found');
    await page.evaluate(async () => { (await import('/src/ui/wonderNews.ts')).useWonderNews.setState({ waiting: [], up: null }); });
    // Three crates broken open one after another: the best of them is told, the others stand small beside it.
    await page.evaluate(async () => {
      const [{ emit }, { weaponByName }] = await Promise.all([import('/src/game/eventBus.ts'), import('/src/game/weapons.ts')]);
      for (const [name, wonder] of [['Militia Sword', null], ['Sunsplitter', { id: 'moonfall', tier: 1, isNew: true, inIt: true }], ['Reaver', null]]) emit('crateBroke', { weapon: weaponByName(name), isNew: name !== 'Militia Sword', copies: 1, wonder });
    });
    await page.waitForSelector('[data-testid=crate-card]', { timeout: 15000 });
    await page.waitForTimeout(700); await shot(page, 'crate-card');
    await page.evaluate(async () => { (await import('/src/store/crateWon.ts')).useCratesWon.setState((await import('/src/store/crateWon.ts')).useCratesWon.getInitialState()); });
    await store(page, { ...CLOSED, ...PANELS.forge });
    await page.getByTestId('forge-wonders').click();
    await page.waitForTimeout(500); await shot(page, 'wonder-forge');
    await page.getByTestId('wonder-one-longarm').click();
    await page.waitForTimeout(300); await shot(page, 'wonder-hint');
    await page.getByTestId('wonder-one-comet').click();
    await page.waitForTimeout(300); await shot(page, 'wonder-put');
    await store(page, { ...CLOSED, showInventory: true });
    await page.waitForTimeout(900); await shot(page, 'wonder-gear');
    await store(page, { ...CLOSED });
    return true;
  },
  // The crate shut, its lid up, the reel, then what stops under the needle: a mythic one, then a common one.
  crate: async (page) => {
    for (const [name, weapon] of [['crate-prize', 'Everfrost'], ['crate-common', 'Hunting Spear']]) {
      await store(page, { ...CLOSED, showCrates: false });
      await page.evaluate(async (won) => {
        const { weaponByName } = await import('/src/game/weapons.ts');
        const s = window.useGameStore.getState();
        window.useGameStore.setState({ showCrates: true, coins: 900, crates: { ...s.crates, opened: 1, gift: false }, buyCrate: () => true, openCrate: () => ({ weapon: weaponByName(won), isNew: won === 'Everfrost', copies: 1, wonder: won === 'Everfrost' ? { id: 'moonfall', tier: 1, isNew: true, inIt: true } : { id: 'riptide', tier: 2, isNew: false, inIt: false } }) });
      }, weapon);
      await page.waitForTimeout(700);
      if (name === 'crate-prize') await shot(page, 'crate');
      await page.getByTestId('crate-open').click();
      for (const [part, ms] of [['lid', 250], ['reel', 1500]]) { await page.waitForTimeout(ms); if (name === 'crate-prize') await shot(page, `crate-${part}`); }
      await page.getByTestId('crate-won').waitFor({ timeout: 20000 });
      await page.waitForTimeout(1500);
      await shot(page, name);
    }
    await store(page, { showCrates: false });
    return true;
  },
  resume: async (page) => { await store(page, { ...CLOSED, gameStarted: true, isAlive: true }); await page.waitForTimeout(900); },
  'context-loss': async (page) => { await store(page, { ...CLOSED, graphicsLost: true }); await page.waitForTimeout(600); await shot(page, 'context-loss'); await store(page, { graphicsLost: false }); return true; },
  death: async (page) => { await store(page, { ...CLOSED, isAlive: false, playerHealth: 0 }); await page.waitForTimeout(1500); await shot(page, 'death'); await store(page, { isAlive: true, playerHealth: 100 }); return true; },
  // The ending as a player who finished everything reads it, once it has been told; `-opening` is a second in, `-ask` the
  // question Play again asks.
  ending: (page) => ending(page),
  'ending-opening': (page) => ending(page, { wait: 1700 }),
  'ending-ask': (page) => ending(page, { press: 'ending-again' }),
  'dragon-fell': async (page) => {
    await store(page, CLOSED); await play(page);
    await page.waitForFunction(() => window.useGameStore.getState().missionViews, null, { timeout: 60000 });
    await page.evaluate(() => {
      window.useGameStore.setState({ missionCard: { id: 'mission.dragon.fellFirst', at: performance.now(), grand: true } });
    });
    await page.waitForFunction(() => { const c = document.querySelector('[data-grand]'); return c && getComputedStyle(c).opacity > 0.97; }, null, { timeout: 20000 });
    // Held as it stands: a slow machine's screenshot outlives the card.
    await page.evaluate(() => { document.querySelector('[data-grand]').getAnimations().forEach((a) => a.pause()); const s = window.useGameStore; s.setState({ missionCard: { ...s.getState().missionCard } }); });
  },
  // Friends who are not there: the session's own store, set by hand. The page as a player opens it and as a host has it.
  friends: async (page) => {
    await store(page, { ...CLOSED, showFriends: true });
    await page.waitForSelector('[data-testid="coop-open"]');
    await page.waitForTimeout(700); await shot(page, 'friends');
    await coop(page, { role: 'host', status: 'open', code: 'HEARTH', link: 'x', requests: [{ id: 'k', name: [7, 9], colour: 1 }], friends: MATES });
    await page.waitForTimeout(500); await shot(page, 'friends-host');
    return true;
  },
  together: async (page) => {
    await store(page, { ...CLOSED, withFriends: true }); await play(page);
    await coop(page, { role: 'host', status: 'open', code: 'HEARTH', requests: [{ id: 'k', name: [7, 9], colour: 1 }], friends: MATES });
    await page.waitForSelector('[data-testid="coop-knock"]', { timeout: 60000 });
    await page.waitForTimeout(700); await shot(page, 'coop-knock');
    await coop(page, { requests: [], mending: [1] });
    await page.waitForSelector('[data-testid="coop-mending"]'); await page.waitForTimeout(300); await shot(page, 'coop-mending');
    await coop(page, { mending: [] });
    if (await page.locator('.coop-say').count()) await page.locator('.coop-say').dispatchEvent('click'); else await page.keyboard.press('KeyY');
    await page.waitForSelector('[data-testid="coop-emotes"]'); await page.waitForTimeout(500); await shot(page, 'coop-emotes');
    const duel = { in: [0, 1], at: [0, 0, 0], wins: { 0: 1, 1: 0 }, hearts: { 0: 74, 1: 38 }, n: 2, won: null, hit: null };
    await store(page, { duel: { ...duel, phase: 'over', won: 0 } });
    await page.waitForTimeout(500); await shot(page, 'coop-duel');
    await store(page, { duel: null });
    return true;
  },
  'guide-fish': async (page) => {
    await store(page, { ...CLOSED, showFieldGuide: true, fishBook: { rosefin: { n: 3, best: 44 }, coppertail: { n: 6, best: 31 }, sunscale: { n: 1, best: 88 }, mossback: { n: 2, best: 52 } } });
    await page.waitForSelector('[data-testid="field-guide-fish"]', { timeout: 60000 }); await page.getByTestId('field-guide-fish').dispatchEvent('click'); await page.waitForTimeout(600);
    await shot(page, 'guide-fish'); return true;
  },
  'hud-fish': async (page) => {
    await store(page, CLOSED); await play(page);
    await page.waitForFunction(() => window.useGameStore.getState().fishViews, null, { timeout: 60000 });
    await store(page, { fishCard: { id: 'sunscale', rarity: 'legendary', cm: 88, coins: 64, first: true, record: false } });
    await page.waitForTimeout(700); await shot(page, 'hud-fish'); await store(page, { fishCard: null }); return true;
  },
};

const TOLD = Object.fromEntries(['bell', 'mirror', 'pup', 'tower', 'maps', 'giant'].map((id) => [id, { done: true }]));
async function ending(page, { wait = 5200, press = '' } = {}) {
  await store(page, { ...CLOSED, endingPending: false, missions: TOLD, nightCount: 23, level: 17, litShrines: ['1_1', '2_4', '-3_5'], squad: [{ type: 'frostkit' }], pup: { name: 'Comet', stage: 3, wins: 41 } });
  await page.waitForTimeout(900); // the quest log hears of the level and writes its own counts
  await page.evaluate(() => {
    const log = window.useGameStore.getState().questState ?? {};
    window.useGameStore.setState({ questState: { ...log, stats: { ...log.stats, kills: 1284 } }, endingPending: true });
  });
  await page.getByTestId('ending-screen').waitFor({ timeout: 20000 });
  await page.waitForTimeout(wait);
  // A slow machine is still fading in: the telling's own animations end first (the picture's slow drift goes on).
  if (wait > 3000) await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect.getComputedTiming().endTime < 6000).map((a) => a.finished)));
  if (press) await page.locator('[data-testid="ending-choices"][data-awake]').waitFor({ timeout: 30000 });
  if (press) { await page.getByTestId(press).click(); await page.waitForTimeout(700); }
}

async function play(page) {
  for (let i = 0, held = 0; i < 24 && held < 2; i++) {
    const live = await page.evaluate(() => window.__craftyTest.call('readIntents').active === true);
    held = live ? held + 1 : 0;
    if (!live) await page.evaluate(() => window.__craftyTest.call('forcePlay'));
    await page.waitForTimeout(200);
  }
}

let prefix = '';
const shot = (page, name) => page.screenshot({ path: join(OUT, `${prefix}-${name}.png`), timeout: 60000, animations: 'allow' });

async function main() {
  const t0 = Date.now();
  const say = (m) => console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s ${m}`);
  const given = arg('--url', '');
  const server = given ? null : serveVite(PORT);
  let browser = null;
  let bad = 0;
  try {
    await server?.waitReady();
    // The machine's own fonts where it has any: the unpacked browser brings three faces and a config that finds none of them.
    const launch = CARD ? { channel: 'chromium', headless: true, args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist'] } : softwareLaunch(localChromium());
    if (!CARD && existsSync('/etc/fonts/fonts.conf')) launch.env.FONTCONFIG_PATH = '/etc/fonts';
    browser = await chromium.launch(launch);
    const screens = arg('--screens', Object.keys(SCREENS).join(',')).split(',');
    for (const s of screens) if (!(s in SCREENS)) throw new RangeError(`no screen "${s}"; one of ${Object.keys(SCREENS).join(', ')}`);
    for (const id of arg('--devices', 'desktop').split(',')) {
      for (const locale of arg('--locales', 'en').split(',')) {
        const d = DEVICES[id];
        const context = await browser.newContext({ viewport: d.viewport, deviceScaleFactor: d.dpr ?? 1, isMobile: !!d.touch, hasTouch: !!d.touch });
        const page = await context.newPage();
        page.on('pageerror', (e) => say(`page error: ${e.message.slice(0, 200)}`));
        if (!CARD) { await page.addInitScript(takeSoftCard); await page.addInitScript(noPicture, 'the world alone'); }
        await page.addInitScript(initScript, initArgs({ touch: !!d.touch, profile: arg('--profile', 'returning') }));
        // No pointer lock: a headless browser grants the world-ready request, and the title would be gone before its shot.
        await page.addInitScript((small) => {
          if (small) window.__craftyE2eDprCap = 0.6;
          Element.prototype.requestPointerLock = () => Promise.reject(new DOMException('ui-eyes', 'NotAllowedError'));
        }, !CARD);
        await page.goto(`${given || server.url}/?seed=12345`, { waitUntil: 'domcontentloaded' });
        await page.addStyleTag({ content: '.fixed.bottom-4.left-4.z-50.rounded-full{display:none!important}' });
        await page.waitForFunction(() => window.useGameStore && window.__craftyTest?.ready?.(), null, { timeout: 40000 });
        if (locale !== 'en') await page.evaluate((l) => window.useGameStore.getState().setLocale(l), locale);
        prefix = `${id}-${locale}`;
        if (screens.includes('title-world')) {
          await page.waitForFunction(() => ((s) => !!s?.isSpawnChunkLoaded && s.worldDrawn !== false)(window.useGameStore.getState()), null, { timeout: 90000 });
          await page.waitForTimeout(6000);
          await shot(page, 'title-world'); say(`${prefix}-title-world`);
        }
        if (screens.includes('title')) { await SCREENS.title(page); await shot(page, 'title'); say(`${prefix}-title`); }
        const rest = screens.filter((s) => !s.startsWith('title'));
        if (rest.length) {
          await page.waitForFunction(() => ((s) => !!s?.isSpawnChunkLoaded && s.worldDrawn !== false)(window.useGameStore.getState()), null, { timeout: 90000 });
          await page.evaluate(([stock, worn, low]) => {
            if (low) window.__craftyTest.call('setQualityTier', 'low');
            const s = window.useGameStore.getState();
            window.useGameStore.setState({ coins: 128, mana: 70, equipment: { ...s.equipment, ...worn }, inventory: { ...s.inventory, blocks: { ...s.inventory.blocks, ...stock } } });
          }, [STOCK, WORN, !CARD]);
          await play(page);
          if (CARD) await page.waitForTimeout(12000); // the land round them, the hero's own body and what they wear
          for (const s of rest) {
            try { if (!(await SCREENS[s](page))) await shot(page, s); say(`${prefix}-${s}`); } catch (e) { bad += 1; say(`${prefix}-${s} FAILED ${e.message.split('\n')[0]}`); }
          }
        }
        await context.close();
      }
    }
  } finally {
    if (server) await server.shutdown(browser); else await browser?.close();
  }
  if (bad) throw new Error(`${bad} screen(s) not photographed`);
}
main().then(() => process.exit(0), (e) => { console.error(`ui-eyes: COULD NOT LOOK: ${e.message}`); process.exit(3); });
