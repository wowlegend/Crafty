import { test, expect } from './_fixtures.js';
import { bootDev, startPlayActive } from './_boot.js';
import { holdFairWeather } from './_weatherHold.js';
import { xpForLevel } from '../../src/game/progression.ts';
import { hudMode } from '../../src/ui/hudMode.ts';

// Reads the store and the DOM's boxes, never a pixel: the page draws nothing (_fixtures.js lean).
test.use({ lean: 'blind' });

// Where the HUD stands, which only a browser can say. At each size a player holds, with all it can carry up at once, no two pieces meet, none lies over the
// crosshair and none leaves the screen: at rest, with two notices and a foe in the aim, in the dragon's fight, and by the pirate's dock.

const HUD = ['stat-stack', 'powers', 'hotbar', 'hud-compass', 'objective-line', 'radial-minimap', 'coin-readout'];
const THUMBS = ['touch-pause', 'touch-bag', 'touch-view', 'touch-action', 'touch-power', 'touch-use', 'touch-awaken', 'touch-dodge', 'touch-jump', 'touch-bind', 'touch-drink'];
const PETALS = ['pad-petal-fire', 'pad-petal-frost', 'pad-petal-storm', 'pad-petal-void'];
const CENTRE = 48; // the crosshair's keep-out, px on a side
const CARD_AT = new Set(['440x956', '874x402', '812x320']);

async function enter(page) {
  await page.addInitScript(() => { try { localStorage.setItem('crafty_onboarded', '1'); localStorage.setItem('crafty_controls_seen', '1'); } catch { /* a tip would show as a third notice */ } });
  await bootDev(page);
  await holdFairWeather(page);
  await startPlayActive(page);
  await page.waitForFunction(() => !!document.querySelector('[data-testid="stat-stack"]'), null, { timeout: 30000 })
    .catch(() => { throw new Error('SETUP: the in-game HUD never mounted'); });
  // The aim mirrors its own target over the store several times a second, and a hitstop holds the world still.
  await page.evaluate(() => {
    const s = window.useGameStore.getState();
    s.addCoins(120);
    s.triggerHitstop(600000);
    window.useGameStore.setState({ ember: 100, playerHealth: 38, mana: 40, setTargetEntity: () => {}, targetEntity: null,
      binds: 2, questSpine: { index: 3 }, // a thumb has its last button after the first night
      runeBook: { ...s.runeBook, open: ['fire', 'frost', 'storm', 'void'], owed: ['spell', 'heavy'] },
      powers: [{ id: 'dive', icon: 'mana', label: 'Dive' }, { id: 'glide', icon: 'stamina', label: 'Glide' }] });
  });
}

/** In the page: every piece in `ids` on screen, those that are not, and every two that meet (a piece and its own part do not). */
const read = (page, ids) => page.evaluate(({ ids, centre }) => {
  const seen = [], missing = [];
  const add = (id, el) => {
    const r = el?.getBoundingClientRect();
    if (!r || !(r.width > 0 && r.height > 0)) missing.push(id);
    else if (el.getAnimations().some((a) => a.playState === 'running' && a.effect.getComputedTiming().endTime < 5000)) missing.push(`${id}, still sliding in`);
    else seen.push({ id, el, x: r.x, y: r.y, right: r.right, bottom: r.bottom });
  };
  for (const id of ids) add(id, document.querySelector(`[data-testid="${id}"]`));
  if (navigator.maxTouchPoints > 0) add('stick', document.querySelector('[data-touch-zone="joystick"]'));
  const w = window.innerWidth, h = window.innerHeight;
  seen.push({ id: 'crosshair', x: (w - centre) / 2, y: (h - centre) / 2, right: (w + centre) / 2, bottom: (h + centre) / 2 });
  const meet = (a, b) => a.x < b.right - 0.5 && b.x < a.right - 0.5 && a.y < b.bottom - 0.5 && b.y < a.bottom - 0.5 && !a.el?.contains(b.el ?? null) && !b.el?.contains(a.el ?? null);
  return { missing, w, h, boxes: seen.map((r) => [r.id, ...[r.x, r.y, r.right, r.bottom].map(Math.round)]),
    pairs: seen.flatMap((a, i) => seen.slice(i + 1).filter((b) => meet(a, b)).map((b) => `${a.id} x ${b.id}`)),
    off: seen.filter((r) => r.x < -0.5 || r.y < -0.5 || r.right > w + 0.5 || r.bottom > h + 0.5).map((r) => r.id),
    slots: [...document.querySelectorAll('[data-hotbar-block]')].map((el) => el.getBoundingClientRect()).filter((r) => r.x >= 0 && r.right <= w).length };
}, { ids, centre: CENTRE });

async function check(page, state, ids) {
  let got;
  await expect.poll(async () => { got = await read(page, ids); return got.missing; }, { timeout: 20000, message: `SETUP: pieces not on screen, ${state}` }).toEqual([]);
  console.log(`hud ${got.w}x${got.h} ${state}: ${JSON.stringify(got.boxes)}`);
  expect.soft(got.pairs, `pieces of the HUD meet at ${got.w}x${got.h}, ${state}`).toEqual([]);
  expect.soft(got.off, `pieces off the screen at ${got.w}x${got.h}, ${state}`).toEqual([]);
  const under = got.boxes.filter(([id, l, t, r]) => id !== 'notification-stack' && (l < page.edge.left - 1 || r > got.w - page.edge.right + 1 || t < page.edge.top - 1)).map(([id]) => id);
  expect.soft(under, `pieces under the notch at ${got.w}x${got.h}, ${state}`).toEqual([]);
  expect.soft(got.slots, `slots of the hotbar on screen at ${got.w}x${got.h}`).toBe(9);
}

async function walk(page, sizes, controls) {
  await enter(page);
  const cdp = controls === THUMBS && await page.context().newCDPSession(page);
  for (const [width, height, edge = {}] of sizes) {
    const safe = { top: 0, right: 0, bottom: 0, left: 0, ...edge };
    if (cdp) await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: safe });
    page.edge = safe; // what the glass takes of the page: a notch, a home bar
    await page.setViewportSize({ width, height });
    // A busy machine lays it out again later than any wait of ours.
    await page.waitForFunction((mode) => document.querySelector('.hud')?.dataset.hud === mode, hudMode(width, height, controls === THUMBS), { timeout: 20000 });
    await page.waitForTimeout(400);
    await check(page, 'at rest', [...HUD, ...controls]);
    // The choice of an element lies over nothing, but on a screen with room under the thumb over the belt of blocks: so it can stay up in a fight, and beside
    // somebody to talk to.
    const choosing = async (state, ids) => {
      if (!cdp) return;
      const thumb = await page.getByTestId('touch-power').boundingBox(), onItsSide = width > height && height < 560;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: thumb.x + thumb.width / 2, y: thumb.y + thumb.height / 2 }] });
      await check(page, state, [...ids.filter((id) => onItsSide || id !== 'hotbar'), ...PETALS]);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    await choosing('while an element is chosen', [...HUD, ...controls]);
    await page.evaluate(() => {
      const s = window.useGameStore.getState();
      window.useGameStore.setState({ targetEntity: { id: 'x', name: 'zombie', type: 'zombie', health: 30, maxHealth: 60 } });
      s.addNotification('notice.dusk', 'warn', { each: true, vars: { how: ' (R)' } }); // the same news at the next size is no repeat
      s.addNotification('notice.dawn', 'success', { each: true });
    });
    await page.waitForTimeout(600); // a notice slides in
    await check(page, 'with a foe and two notices', [...HUD, ...controls, 'target-frame', 'notification-stack']);
    await page.evaluate(() => {
      window.useGameStore.setState((s) => ({ targetEntity: null, bossActive: true, bossHealth: Math.round(s.bossHealth * 0.7) }));
      window.useGameStore.getState().addNotification('notice.bossPhase3', 'danger', { each: true });
      window.useGameStore.getState().addNotification('notice.bossAwakens', 'danger', { each: true, vars: { boss: 'Blight Dragon' } });
    });
    await page.waitForTimeout(600);
    await check(page, 'in the dragon\'s fight', [...HUD, ...controls, 'boss-health-bar', 'notification-stack']);
    await page.evaluate(() => window.useGameStore.setState({ bossActive: false }));
    await page.waitForTimeout(600);
    // Beside the old captain, with his map in the bag: the one place the HUD has a button more. The world is held, so what
    // is said of where the player is stays said.
    const stand = (x, y, z, here) => page.evaluate(({ at, here }) => {
      window.useGameStore.getState().playerRigidBodyRef.current.setTranslation(at, true);
      window.useGameStore.setState((s) => ({ missionHere: here, missions: { ...s.missions, maps: { ...s.missions?.maps, heard: true, seen: true } } }));
    }, { at: { x, y, z }, here });
    await stand(11.5, 33, -461, 'maps');
    await check(page, 'by the pirate\'s dock', [...HUD, ...controls, 'sea-map-open', 'act-prompt']);
    await choosing('by the pirate\'s dock, while an element is chosen', [...HUD, ...controls, 'sea-map-open', 'act-prompt']);
    await stand(0, 60, 0, null);
    await expect(page.locator('[data-testid="sea-map-open"]')).toHaveCount(0);
    // The first of its kind went home, for the squad is full: its card stands aside after some seconds, and its button is for the thumb. That takes a while, so it is
    // looked at where the room is least.
    if (!cdp || !CARD_AT.has(`${width}x${height}`)) continue;
    await page.evaluate(() => {
      window.useGameStore.setState({ home: [{ type: 'cow' }], missionCard: null, spineCard: null });
      window.__craftyTest.call('friendNews', { type: 'cow', kind: 'joined', home: true, first: true });
    });
    await page.waitForSelector('[data-testid="friend-card"][data-aside]', { timeout: 30000 }).catch(() => { throw new Error('SETUP: the card of a creature that went home never stood aside'); });
    await check(page, 'with a creature that went home', [...HUD.filter((id) => id !== 'objective-line'), ...controls, 'friend-along']);
    await page.evaluate(() => window.useGameStore.setState({ home: [] }));
  }
}

test.describe('with a keyboard', () => {
  test('nothing meets at a window\'s sizes, and the XP thread follows the store', async ({ page }) => {
    test.setTimeout(240000);
    await walk(page, [[1280, 800], [1024, 768]], ['spell-in-hand']);
    const thread = async () => {
      const { drawn, xp, level } = await page.evaluate(() => {
        const fill = document.querySelector('[data-testid="hotbar-xp"]'), { currentXP, level } = window.useGameStore.getState();
        return { drawn: fill.getBoundingClientRect().width / fill.parentElement.getBoundingClientRect().width, xp: currentXP, level };
      });
      return { drawn, xp, level, held: xp / xpForLevel(level) };
    };
    const before = await thread();
    await page.evaluate((more) => window.useGameStore.getState().grantXP(more, 'e2e'), Math.max(1, Math.floor(xpForLevel(before.level) / 2) - before.xp));
    await page.waitForTimeout(800);
    const after = await thread();
    expect(after.level, 'SETUP: the grant crossed a level').toBe(before.level);
    expect(after.drawn, 'the XP thread did not grow after a grant').toBeGreaterThan(before.drawn);
    expect(Math.abs(after.drawn - after.held), `the XP thread shows ${after.drawn}, the store holds ${after.held}`).toBeLessThan(0.03);
  });
});

test.describe('under the thumbs', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test('nothing meets on an iPad or a phone, either way up', async ({ page }) => {
    test.setTimeout(300000);
    // An iPhone 17 Pro Max from the home screen, both ways up, and in Safari, both ways up, two smaller ones sideways inside its bars,
    // then browsers' own pages and an iPad.
    await walk(page, [[440, 956, { top: 62, bottom: 34 }], [956, 440, { left: 62, right: 62, bottom: 21 }], [440, 834], [956, 330, { left: 62, right: 62 }], [812, 320, { left: 50, right: 50 }], [667, 331], [874, 402, { left: 62, right: 62, bottom: 21 }], [390, 664], [375, 667], [844, 390], [820, 1180], [1180, 820]], THUMBS);
  });
});
