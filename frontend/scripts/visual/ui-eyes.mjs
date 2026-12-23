#!/usr/bin/env node
/**
 * ui-eyes.mjs: photograph every screen a player reads (the title, the panels, the HUD; `title-world` is the title once the world behind it is drawn) at desktop, iPad and phone sizes
 * and in both languages, on a machine with no GPU. The dev server's test bridge opens the screens; the world behind them
 * is drawn on WebGL in software, so judge layout, type and colour here and the world's light in look.yml.
 *
 * Usage: node scripts/visual/ui-eyes.mjs [--out dir] [--devices desktop,ipad,phone,phone-side] [--locales en,zh-CN]
 *          [--screens title,settings,...] [--url http://host:port] [--profile fresh|returning]
 * --url uses a server that is already up. Exit 0 = every shot written; 3 = could not look, with the reason.
 */
import { chromium } from '@playwright/test';
import { existsSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { serveVite, probePort } from './_serve.mjs';
import { localChromium, softwareLaunch } from './local-eyes.mjs';
import { initArgs, initScript } from './_lookbookPage.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d; };
const PORT = probePort(import.meta.url);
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
  grass: 42, dirt: 118, stone: 230, wood: 64, planks: 32, cobblestone: 12, glass: 8, lantern: 6, chest: 1,
  'Health Potion': 3, 'Mana Potion': 2, 'Iron Sword': 1, 'Golden Crown': 1, 'Leather Boots': 1, Diamond: 2, Leather: 5, 'Weapon Crate': 4,
  Everfrost: 1, "Mason's Maul": 2, Tidepiercer: 1, 'Twin Knives': 1,
};

const store = (page, patch) => page.evaluate((p) => window.useGameStore.setState(p), patch);
const PANELS = {
  settings: { showSettings: true }, inventory: { showInventory: true }, spells: { showMagic: true },
  build: { showBuildingTools: true }, quests: { showQuestLog: true }, feats: { showAchievements: true },
  talents: { showSpellUpgrades: true }, guide: { showFieldGuide: true }, controls: { showControls: true },
  forge: { showForge: true, selectedVillager: { id: 'smith', name: 'Bram', type: 'blacksmith', profession: 'blacksmith' } },
  trade: { showTradingInterface: true, selectedVillager: { id: 'bram', name: 'Bram', type: 'merchant', profession: 'merchant' } },
  worlds: { showWorldManager: true }, credits: { showCredits: true },
  crates: { showCrates: true },
  chest: { showChestInterface: true, activeChestCoords: '0,0,0' },
};
const CLOSED = Object.fromEntries(Object.values(PANELS).flatMap((p) => Object.keys(p)).map((k) => [k, k.startsWith('show') ? false : null]));

const SCREENS = {
  title: async (page) => { await page.waitForTimeout(1500); },
  'title-world': null,
  ...Object.fromEntries(Object.entries(PANELS).map(([id, patch]) => [id, async (page) => {
    await store(page, { ...CLOSED, ...patch });
    await page.waitForTimeout(900);
  }])),
  // The crate shut, its lid up, the reel, and what it held: a sword of the crate's rarest kind, then one of its plainest.
  'crates-open': async (page) => {
    await store(page, { ...CLOSED, showCrates: true });
    await page.waitForTimeout(700);
    for (const [kind, luck] of [['rarest', 0.99999], ['plainest', 0.00001]]) {
      await page.evaluate((u) => { const real = Math.random; Math.random = () => u; document.querySelector('[data-testid=crate-open]').click(); Math.random = real; }, luck);
      for (const [name, ms] of [['lid', 250], ['reel', 1500]]) { await page.waitForTimeout(ms); if (kind === 'rarest') await shot(page, `crate-${name}`); }
      await page.evaluate(() => { document.querySelector('[data-testid=crate-lid]')?.click(); });
      await page.waitForTimeout(100);
      await page.evaluate(() => { document.querySelector('[data-testid=crate-reel]')?.click(); });
      await page.waitForTimeout(1100);
      await shot(page, `crate-${kind}`);
    }
    return true;
  },
  hud: async (page) => { await store(page, CLOSED); await play(page); await page.waitForTimeout(1500); },
  'hud-busy': async (page) => {
    await store(page, CLOSED); await play(page);
    await page.evaluate(() => {
      const s = window.useGameStore.getState();
      window.useGameStore.setState({ playerHealth: 38, targetEntity: { id: 'x', name: 'Zombie', type: 'zombie', health: 30, maxHealth: 60, level: 4 } });
      s.addNotification?.('Night falls. Hold the Hearth.', 'warning');
      s.addNotification?.('Quest complete', 'success');
    });
    await page.waitForTimeout(900);
  },
  death: async (page) => { await store(page, { ...CLOSED, isAlive: false, playerHealth: 0 }); await page.waitForTimeout(1500); await shot(page, 'death'); await store(page, { isAlive: true, playerHealth: 100 }); return true; },
  // The ending as a player who finished everything reads it, once it has been told; `-opening` is a second in, `-ask` the
  // question Play again asks, `-dragon` a world won before the giant was in the game.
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
  'ending-dragon': (page) => ending(page, { missions: { bell: { done: true } } }),
};

const TOLD = Object.fromEntries(['bell', 'mirror', 'pup', 'tower', 'maps', 'giant'].map((id) => [id, { done: true }]));
async function ending(page, { wait = 5200, press = '', missions = TOLD } = {}) {
  await store(page, { ...CLOSED, endingPending: false, missions, nightCount: 23, level: 17, litShrines: ['1_1', '2_4', '-3_5'], squad: [{ type: 'frostkit' }], pup: missions.pup?.done ? { name: 'Comet', stage: 3, wins: 41 } : null });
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
    const launch = softwareLaunch(localChromium(), 'webgl');
    if (existsSync('/etc/fonts/fonts.conf')) launch.env.FONTCONFIG_PATH = '/etc/fonts';
    browser = await chromium.launch(launch);
    const screens = arg('--screens', Object.keys(SCREENS).join(',')).split(',');
    for (const s of screens) if (!(s in SCREENS)) throw new RangeError(`no screen "${s}"; one of ${Object.keys(SCREENS).join(', ')}`);
    for (const id of arg('--devices', 'desktop').split(',')) {
      for (const locale of arg('--locales', 'en').split(',')) {
        const d = DEVICES[id];
        const context = await browser.newContext({ viewport: d.viewport, deviceScaleFactor: d.dpr ?? 1, isMobile: !!d.touch, hasTouch: !!d.touch });
        const page = await context.newPage();
        page.on('pageerror', (e) => say(`page error: ${e.message.slice(0, 200)}`));
        await page.addInitScript(initScript, initArgs({ touch: !!d.touch, profile: arg('--profile', 'returning') }));
        // No pointer lock: a headless browser grants the world-ready request, and the title would be gone before its shot.
        await page.addInitScript(() => {
          window.__craftyE2eDprCap = 0.6;
          Element.prototype.requestPointerLock = () => Promise.reject(new DOMException('ui-eyes', 'NotAllowedError'));
        });
        await page.goto(`${given || server.url}/?renderer=webgl&seed=12345`, { waitUntil: 'domcontentloaded' });
        await page.addStyleTag({ content: '.fixed.bottom-4.left-4.z-50.rounded-full{display:none!important}' });
        await page.waitForFunction(() => window.useGameStore && window.__craftyTest?.ready?.(), null, { timeout: 40000 });
        if (locale !== 'en') await page.evaluate((l) => window.useGameStore.getState().setLocale(l), locale);
        prefix = `${id}-${locale}`;
        if (screens.includes('title-world')) {
          await page.waitForFunction(() => window.useGameStore.getState().isSpawnChunkLoaded, null, { timeout: 90000 });
          await page.waitForTimeout(6000);
          await shot(page, 'title-world'); say(`${prefix}-title-world`);
        }
        if (screens.includes('title')) { await SCREENS.title(page); await shot(page, 'title'); say(`${prefix}-title`); }
        const rest = screens.filter((s) => !s.startsWith('title'));
        if (rest.length) {
          await page.waitForFunction(() => window.useGameStore.getState().isSpawnChunkLoaded, null, { timeout: 90000 });
          await page.evaluate((stock) => {
            window.__craftyTest.call('setQualityTier', 'low');
            const s = window.useGameStore.getState();
            window.useGameStore.setState({ coins: 128, mana: 70, inventory: { ...s.inventory, blocks: { ...s.inventory.blocks, ...stock } } });
          }, STOCK);
          await play(page);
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
