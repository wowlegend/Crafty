import { mkdirSync } from 'node:fs';
import { test, expect } from './_fixtures.js';
import { bootDev, startPlayActive } from './_boot.js';
import { screenFaults } from './_screenFaults.js';
import { PANEL_FLAGS } from '../../src/ui/panelState.ts';
import { ITEMS } from '../../src/data/items.js';
import { HOTBAR_BLOCKS } from '../../src/world/Blocks.ts';

// EVERY SCREEN, AT EVERY SIZE, IN BOTH LANGUAGES. Each page of the menu, each counter and each notice that covers the game is
// raised with a full bag behind it and read at every size a player holds (_screenFaults.js: cut off, covered, crossed, too
// small, too faint, under a phone's notch, untranslated), and each is left the way a player leaves it, by its X.
// NOT CHECKED: whether it is beautiful, and a text over a picture or a gradient (its contrast is for an eye).
test.use({ lean: 'blind' }); // the page's boxes and words, never a pixel of the world

/** Every panel by its flag in the game's own list, so a new one is opened, read and left here from the day it is made. */
const PAGES = Object.fromEntries(PANEL_FLAGS.map((flag) => [flag.slice(4).replace(/(?<=[a-z])(?=[A-Z])/g, ' ').toLowerCase(), flag]));
/** What closes one: the strip's X for the menu's pages, its own for the rest. */
const X = ':is([data-testid="menu-close"], .counter-close, [data-testid="pup-name-panel"] button[aria-label], [data-testid="sea-map-close"], [data-testid="picture-close"])';
/** What covers the game without being a panel: how to raise it, what the store goes back to, and what says it is all there. */
const NOTICES = {
  death: { up: { isAlive: false }, down: { isAlive: true } },
  'the ending': { up: { endingPending: true }, down: { endingPending: false }, there: '[data-testid="ending-choices"][data-awake]' },
  'the other tab': { up: { slotConflict: { id: 'x' } }, down: { slotConflict: null } },
  'the lost picture': { up: { graphicsLost: true }, down: { graphicsLost: false } },
};
const PANEL = '[role="dialog"], [role="alertdialog"], .menu-head';

// Names and units that are the same in Chinese.
const KEEP = ['Crafty', 'Safari', 'WebGPU', 'WebGL', 'FPS', 'fps', 'HP', 'XP', 'Lv', 'Esc', 'ESC', 'Tab', 'Shift', 'Space', 'Ctrl', 'Enter', 'WASD', 'EN', 'English'];

const HANDS = [
  { name: 'a keyboard', touch: false, sizes: [[1280, 720], [1024, 768], [1920, 1080]] },
  // Full screen, as from the home screen: an iPhone 17 Pro Max both ways up with its notch and home bar (on their side the phones of 2025
  // keep 20 free along the top too), the smallest iPhone, the big one sideways inside Safari and its bars, an iPad.
  { name: 'fingers', touch: true, sizes: [[440, 956, { top: 62, bottom: 34 }], [375, 667], [956, 440, { top: 20, left: 62, right: 62, bottom: 20 }], [956, 330, { left: 62, right: 62 }], [820, 1180, { top: 24, bottom: 20 }], [1180, 820, { top: 24, bottom: 20 }]] },
];

/** Up, and two reads of every box alike: whatever slid or scaled in has come to rest. What never rests (a fire, a drifting
 *  spark) has had two seconds. */
const still = (page) => page.waitForFunction((sel) => {
  if (!document.querySelector(sel)) { window.__upAt = 0; return false; }
  window.__upAt ||= performance.now();
  const now = [innerWidth, innerHeight, ...[...document.querySelectorAll(`:is(${sel}) *`)].slice(0, 400).map((el) => { const r = el.getBoundingClientRect(); return `${r.x | 0},${r.y | 0},${r.width | 0}`; }), ...[...document.querySelectorAll(sel)].map((el) => getComputedStyle(el).opacity)].join(' ');
  const coming = document.getAnimations().some((a) => a.playState === 'running' && a.effect?.getComputedTiming().endTime < 5000); // it slides or fades in
  const same = (now === window.__stillBefore && !coming) || performance.now() - window.__upAt > 2000;
  window.__stillBefore = now;
  if (same) window.__upAt = 0;
  return same;
}, PANEL, { timeout: 15000, polling: 120 });

for (const { name, touch, sizes } of HANDS) {
  test.describe(name, () => {
    test.use({ viewport: { width: sizes[0][0], height: sizes[0][1] }, hasTouch: touch, isMobile: touch });
    test(`every screen can be read and left, under ${name}`, async ({ page }) => {
      test.setTimeout(900000);
      await bootDev(page);
      await startPlayActive(page);
      await page.waitForFunction(() => !!window.useGameStore.getState().missionViews, null, { timeout: 60000 }); // the treasure map's words come with the missions
      await page.evaluate(({ items, blocks }) => {
        const s = window.useGameStore.getState();
        s.triggerHitstop(900000); // the world stands still
        const bag = Object.fromEntries([...blocks, ...items].map((n, i) => [n, 1 + (i * 37) % 120]));
        window.useGameStore.setState({ gameStarted: true, coins: 12345, inventory: { ...s.inventory, blocks: { ...s.inventory.blocks, ...bag } }, weaponTemper: { 'Giant Everfrost': 3 },
          chests: new Map([['0_0_0', { inventory: bag, name: 'Wooden Chest' }]]) });
      }, { items: Object.values(ITEMS).map((i) => i.name), blocks: HOTBAR_BLOCKS });

      await page.addStyleTag({ content: '[data-dev-only] { display: none !important }' }); // no player's build has it
      const cdp = touch && await page.context().newCDPSession(page);
      const faults = new Map(); // what is wrong -> the sizes it shows at
      const read = async (screen, lang) => {
        for (const [width, height, edge = {}] of sizes) {
          const safe = { top: 0, right: 0, bottom: 0, left: 0, ...edge };
          if (cdp) await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: safe });
          await page.setViewportSize({ width, height });
          if (!await still(page).then(() => true, () => false)) { faults.set(`${screen}, ${lang}: it never came up`, [`${width}x${height}`]); return; }
          const found = await page.evaluate(screenFaults, { root: PANEL, touch, zh: lang !== 'en' && screen !== 'credits', // people's and typefaces' names
            keep: KEEP, safe });
          for (const f of found) {
            const key = `${screen}, ${lang}: ${f}`;
            faults.set(key, [...(faults.get(key) ?? []), `${width}x${height}`]);
          }
          if (process.env.SCREENS) { mkdirSync(process.env.SCREENS, { recursive: true }); await page.screenshot({ path: `${process.env.SCREENS}/${touch ? 'touch' : 'keys'}-${lang}-${screen.replace(/ /g, '-')}-${width}x${height}.jpg`, type: 'jpeg', quality: 45 }); }
        }
      };

      const stuck = [];
      for (const lang of ['en', 'zh-CN']) {
        await page.evaluate((l) => window.useGameStore.getState().setLocale(l), lang);
        await page.waitForFunction((l) => window.useGameStore.getState().locale === l, lang, { timeout: 15000 }); // Chinese is a file of its own
        for (const [screen, flag] of Object.entries(PAGES)) {
          await page.evaluate((f) => {
            const s = window.useGameStore.getState();
            const at = { x: 0, y: 0, z: 0 };
            if (f === 'showChestInterface') s.setActiveChestCoords('0_0_0');
            if (f === 'showTradingInterface') s.setSelectedVillager({ id: 'e2e', type: 'villager', role: 'merchant', position: [at.x, at.y, at.z] });
            if (f === 'showForge') s.setSelectedVillager({ id: 'e2e', type: 'villager', role: 'blacksmith', position: [at.x, at.y, at.z] });
            if (f === 'showPicture') { // this page draws no world to take one of
              const c = Object.assign(document.createElement('canvas'), { width: innerWidth, height: innerHeight }), k = c.getContext('2d');
              k.fillStyle = '#8fb4d6'; k.fillRect(0, 0, c.width, c.height);
              window.useGameStore.setState({ picture: { src: c.toDataURL(), file: new File(['x'], 'crafty.jpg', { type: 'image/jpeg' }), width: c.width, height: c.height } });
            }
            s[`set${f[0].toUpperCase()}${f.slice(1)}`](true);
          }, flag);
          if (flag === 'showInventory') await page.locator('[data-item="Giant Everfrost"]').focus(); // looked at: the longest card there is, and its button
          await read(screen, lang);
          // Out by the X, pressed as this player presses.
          const x = page.locator(X).last();
          const left = await (touch ? x.tap({ timeout: 5000 }) : x.click({ timeout: 5000 }))
            .then(() => expect.poll(() => page.evaluate((f) => window.useGameStore.getState()[f], flag), { timeout: 5000 }).toBe(false)).then(() => true, () => false);
          if (!left) {
            stuck.push(`${screen}, ${lang}`);
            await page.evaluate((f) => window.useGameStore.getState()[`set${f[0].toUpperCase()}${f.slice(1)}`](false), flag);
          }
        }
        for (const [screen, { up, down, there }] of Object.entries(NOTICES)) {
          await page.evaluate((s) => window.useGameStore.setState(s), up);
          if (there) await page.locator(there).waitFor({ timeout: 20000 });
          await read(screen, lang);
          await page.evaluate((s) => window.useGameStore.setState(s), down);
        }
      }

      const list = [...faults].map(([f, at]) => `${f}  [${at.length === sizes.length ? 'every size' : at.join(' ')}]`);
      console.log(`every-screen, ${name}: ${list.length} faults\n${list.join('\n')}`);
      expect.soft(stuck, 'screens whose X did not close them').toEqual([]);
      expect(list, 'what a player would see wrong').toEqual([]);
    });
  });
}
