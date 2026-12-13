import { test, expect } from './_fixtures.js';
import { bootDev, startPlayActive } from './_boot.js';

// B7 (18-domain review, "touch is visually broken"): the on-screen touch controls used the theme color
// TOKENS as bare CSS colors. `cssVars.js` emits every `--ui-*` color as SPACE-SEPARATED RGB CHANNELS
// (e.g. `--ui-accent: 201 168 106`) so Tailwind's `rgb(var(--x) / <a>)` opacity modifier works. But
// TouchControlsSurface did `const GOLD = 'var(--ui-accent, #C9A86A)'` and used it bare as
// `background: GOLD` -> the resolved value is `201 168 106`, which is an INVALID CSS color (the hex
// fallback only fires when the var is UNDEFINED, and it is always defined) -> the property is dropped and
// the joystick knob renders 100% TRANSPARENT. Same for `INK` on every touch-button border: `border: 4px
// solid <invalid>` -> the whole shorthand is invalid -> border-style resets to none -> the 4px border
// vanishes. (The lucide GLYPHs survived because they use a LITERAL hex, which is why the icons showed but
// the buttons had no fill/border.)
//
// Fix: wrap the tokens in rgb() -> `rgb(var(--ui-accent, 201 168 106))`, a valid color that also keeps the
// runtime mood-tint reactivity. This spec drives the REAL game on a touch viewport (chromium + hasTouch,
// so navigator.maxTouchPoints > 0 -> isTouchUIMode() true) and reads the knob's COMPUTED style.
//
// MUTATION-PROOF: revert GOLD/INK to bare `var(--ui-*)` and both assertions go RED (bg -> rgba(0,0,0,0),
// border width -> 0px).

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

// Boot on the touch viewport and enter play (forcePlay bridges menu->play; no pointer lock on touch),
// re-asserting until `sel` attaches (the optimistic `active` can be reset by the mount-time sync).
// NB: inline the boot wait with a generous 90s timeout rather than bootDev's 30s -- a swiftshader R3F
// boot is legitimately slow on a loaded box, and 30s flakes at app-ready under load. This only widens the
// SETUP patience; the actual assertions (geometry) are unchanged.
async function enterTouchPlay(page, sel) {
  await page.goto('/');
  await page.waitForFunction(
    () => typeof window.useGameStore === 'function' && !!window.__craftyTest && window.__craftyTest.ready?.(),
    null,
    { timeout: 90000 }
  );
  await page.waitForFunction(() => window.useGameStore.getState().isSpawnChunkLoaded === true, null, { timeout: 90000 });
  for (let i = 0; i < 25; i++) {
    await page.evaluate(() => window.__craftyTest.call('forcePlay'));
    await page.waitForTimeout(600);
    if (await page.evaluate((s) => !!document.querySelector(s), sel)) break;
  }
}
const rectOf = (page, sel) =>
  page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, right: r.right, bottom: r.bottom, w: r.width, h: r.height };
  }, sel);
const overlaps = (a, b) => !(a.right <= b.x || b.right <= a.x || a.bottom <= b.y || b.bottom <= a.y);

test.describe('B7 — the touch joystick knob renders a visible fill + border', () => {
  test('the resting knob has a gold fill and a 4px ink border (not transparent/dropped)', async ({ page }) => {
    test.setTimeout(150000); // world-build is load-sensitive in headless swiftshader
    await bootDev(page);
    await page.waitForFunction(() => window.useGameStore.getState().isSpawnChunkLoaded === true, null, { timeout: 90000 });
    // On touch there is no pointer lock; forcePlay bridges menu->play and mounts the in-game HUD +
    // the touch overlay (isTouchUIMode() is true because maxTouchPoints > 0). Re-assert until the knob
    // attaches (the optimistic `active` can be reset by the input controller's mount-time sync).
    let attached = false;
    for (let i = 0; i < 25 && !attached; i++) {
      await page.evaluate(() => window.__craftyTest.call('forcePlay'));
      await page.waitForTimeout(600);
      attached = await page.evaluate(() => !!document.querySelector('[data-touch-knob]'));
    }

    const style = await page.evaluate(() => {
      const k = document.querySelector('[data-touch-knob]');
      if (!k) return null;
      const cs = getComputedStyle(k);
      return { bg: cs.backgroundColor, borderWidth: cs.borderTopWidth, borderColor: cs.borderTopColor };
    });
    console.log('knob computed style:', JSON.stringify(style));

    expect(style, 'the touch joystick knob must render').not.toBeNull();
    // (1) FILL: bare `var(--ui-accent)` = "201 168 106" is an invalid color -> transparent on HEAD.
    expect(style.bg, 'the knob fill is transparent (invalid bare-channel color)').not.toBe('rgba(0, 0, 0, 0)');
    expect(style.bg, 'the knob fill should be the gold accent').toBe('rgb(201, 168, 106)');
    // (2) BORDER: `border: 4px solid <invalid-channels>` drops the whole shorthand -> width 0 on HEAD.
    expect(style.borderWidth, 'the knob ink border was dropped (invalid bare-channel color)').toBe('4px');
  });

  // B7 (18-domain review): the Pause TOUCH hit-target was disjoint from the visible Pause glyph and
  // instead sat on top of the GameHud Settings gear, so tapping the visible Pause did nothing and tapping
  // Settings PAUSED the game. The transparent hit-target (`button[aria-label="Pause"]`) was at `right: 8`
  // while the glyph is at `right: 64`. Fix: align the hit-target to the glyph (the pattern the code's own
  // comment states: "hit-target geometry mirrors the visible glyphs").
  //
  // MUTATION-PROOF: move the Pause hit-target back to `right: 8, width: 44` and both assertions go RED
  // (it no longer overlaps its glyph, and it overlaps the Settings gear again).
  test('the Pause hit-target sits under its glyph and clear of the Settings gear', async ({ page }) => {
    test.setTimeout(150000);
    await enterTouchPlay(page, '[data-testid="touch-pause"]');

    const glyph = await rectOf(page, '[data-testid="touch-pause-glyph"]');
    const hit = await rectOf(page, '[data-testid="touch-pause"]');
    const gear = await rectOf(page, '[data-testid="hud-settings"]');
    console.log('B7 pause rects:', JSON.stringify({ glyph, hit, gear }));

    expect(glyph, 'the pause glyph must render').not.toBeNull();
    expect(hit, 'the pause hit-target must render').not.toBeNull();
    expect(gear, 'the settings gear must render').not.toBeNull();

    // (1) the pause hit-target must overlap its own visible glyph (so tapping the icon actually pauses)
    expect(overlaps(hit, glyph), 'the pause hit-target is disjoint from its glyph').toBe(true);
    // (2) the pause hit-target must NOT overlap the Settings gear (so tapping Settings does not pause)
    expect(overlaps(hit, gear), 'the pause hit-target covers the Settings gear').toBe(false);
  });

  // B7 (18-domain review): the 9-slot block hotbar (`w-[62px]` slots + gaps + padding ≈ 642px, centered)
  // overflowed a phone viewport -- ~2 slots ran off EACH edge on a 390px screen, so the player could not
  // see or reach them (a voxel BUILDING game with unreachable blocks). Fix: a viewport-responsive scale on
  // narrow screens (tablets keep full size). This measures every slot on a 390px viewport.
  //
  // MUTATION-PROOF: remove the `max-[430px]:scale-...` from the hotbar container and the off-screen
  // assertion goes RED (the outer slots have x < 0 / right > viewport width again).
  test('all 9 hotbar slots fit within the phone viewport', async ({ page }) => {
    test.setTimeout(150000);
    await enterTouchPlay(page, '[data-hotbar-block]');

    const { slots, vw } = await page.evaluate(() => {
      const els = [...document.querySelectorAll('[data-hotbar-block]')];
      return {
        vw: window.innerWidth,
        slots: els.map((el) => {
          const r = el.getBoundingClientRect();
          return { block: el.getAttribute('data-hotbar-block'), x: Math.round(r.x), right: Math.round(r.right) };
        }),
      };
    });
    console.log('B7 hotbar slots (vw=' + vw + '):', JSON.stringify(slots));

    expect(slots.length, 'all 9 hotbar slots must render').toBe(9);
    const offscreen = slots.filter((s) => s.x < 0 || s.right > vw);
    expect(offscreen, `slots off the ${vw}px viewport: ${offscreen.map((s) => s.block).join(', ')}`).toEqual([]);
  });

  // THE SETTINGS GEAR ANSWERS A FINGER. On touch the gear is the only way to Settings, Manage Worlds and Load. The touch
  // layer's window listeners cancel the touchstart and touchend of a touch that does not land on a control it counts as
  // one (input/touchOwnership.js), and a cancelled touch fires no click. Tapped as a finger would (Playwright's
  // touchscreen tap after its hit-target check), with the input gate live, which is when those listeners route.
  test('a tap on the HUD Settings gear opens Settings', async ({ page }) => {
    test.setTimeout(240000);
    await bootDev(page);
    await startPlayActive(page);
    await page
      .waitForFunction(() => !!document.querySelector('[data-testid="hud-settings"]'), null, { timeout: 20000 })
      .catch(() => { throw new Error('SETUP: the Settings gear never attached'); });
    const gate = await page.evaluate(() => window.__craftyTest.call('readIntents').active);
    if (!gate) throw new Error('SETUP: the input gate was not live before the tap, so the touch layer would not route it');

    await page.getByTestId('hud-settings').tap({ timeout: 30000 });
    const state = () => page.evaluate(() => {
      const el = document.querySelector('[data-testid="hud-settings"]');
      const r = el ? el.getBoundingClientRect() : null;
      const hit = r ? document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) : null;
      return { open: window.useGameStore.getState().showSettings, hitIsGear: !!el && !!hit && el.contains(hit),
        active: window.__craftyTest.call('readIntents').active };
    });
    let last = null;
    await expect.poll(async () => { last = await state(); return last.open; },
      { timeout: 5000 }).toBe(true)
      .catch(() => { throw new Error(`the gear tap did not open Settings: ${JSON.stringify(last)}`); });
    console.log(`touch gear tap: ${JSON.stringify(last)}`);
    await expect(page.getByText('Show Stats (F3)'), 'Settings opened in the store but its panel did not draw').toBeVisible({ timeout: 15000 });
  });
});

// A FINGER DRINKS A POTION FROM THE BAG (AUDIT:ultra-1101:4-ui-1). A tap on a potion's tile made it the build block and
// closed the bag, and Use showed only on hover, which a finger has none of. At an iPad's 1180x820 the bag opens, the
// Health Potion's tile is tapped as a finger taps (Playwright's touchscreen), and the player is healed, one potion is
// spent, the build block is unchanged and the bag stays open. tests/integration/inventory-consume.test.jsx holds the
// same rule on the panel in jsdom.
test.describe('the bag on an iPad', () => {
  test.use({ viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true });
  test('a tap on a Health Potion drinks it and leaves the bag open', async ({ page }) => {
    test.setTimeout(240000);
    await bootDev(page);
    await startPlayActive(page);
    await page.evaluate(() => {
      const s = window.useGameStore.getState();
      window.useGameStore.setState({ playerHealth: 10, maxHealth: 100, selectedBlock: 'dirt',
        inventory: { ...s.inventory, blocks: { ...s.inventory.blocks, 'Health Potion': 2 } } });
    });
    await page.evaluate(() => window.__craftyTest.call('openModal', 'inventory'));
    const tile = page.locator('[data-testid="inventory-modal"] [title="Health Potion"]');
    await tile.waitFor({ state: 'visible', timeout: 45000 });
    await tile.tap({ timeout: 30000 });
    const read = () => page.evaluate(() => {
      const s = window.useGameStore.getState();
      return { health: s.playerHealth, left: s.inventory.blocks['Health Potion'], block: s.selectedBlock,
        open: !!document.querySelector('[data-testid="inventory-modal"]') };
    });
    let last = null;
    await expect.poll(async () => { last = await read(); return last.left; }, { timeout: 5000 }).toBe(1)
      .catch(() => { throw new Error(`a tap on the Health Potion did not drink it: ${JSON.stringify(last)}`); });
    // Health at least the potion's 30 over 10: calm regeneration may add to it while the poll waits.
    expect({ ...last, healed: last.health >= 40 }, 'the tap drank the potion but did more than that, or healed less')
      .toEqual({ ...last, healed: true, left: 1, block: 'dirt', open: true });
  });
});

// EVERY EDGE OF A DRAWN THUMB BUTTON TAKES A TAP (AUDIT:ultra-1101:4-ui-3). The action, cast, jump and dodge hit-targets
// sat below and right of the buttons drawn over them, so 11 to 40% of each drawn button took no tap and a tap there fell
// through to the world. Both layers now read one rectangle (ui/thumbCluster.js; tests/gates/touch-layout-gates.test.jsx
// holds that). Here, in a real browser, a point 3 px inside each edge of each drawn button lands on its own hit-target.
test('each thumb button answers at every edge it draws', async ({ page }) => {
  test.setTimeout(180000);
  await enterTouchPlay(page, '[data-testid="touch-action"]');
  const misses = await page.evaluate(() => {
    const out = [];
    for (const id of ['action', 'cast', 'jump', 'dodge']) {
      const glyph = document.querySelector(`[data-testid="touch-${id}-glyph"]`);
      const hit = document.querySelector(`[data-testid="touch-${id}"]`);
      if (!glyph || !hit) { out.push(`${id}: not drawn (${!!glyph}, ${!!hit})`); continue; }
      const r = glyph.getBoundingClientRect();
      const cx = r.x + r.width / 2, cy = r.y + r.height / 2;
      for (const [name, x, y] of [['left', r.left + 3, cy], ['right', r.right - 3, cy], ['top', cx, r.top + 3], ['bottom', cx, r.bottom - 3]]) {
        const at = document.elementFromPoint(x, y);
        if (at !== hit) out.push(`${id} ${name} edge (${Math.round(x)}, ${Math.round(y)}) lands on ${at?.getAttribute('data-testid') || at?.tagName || 'nothing'}`);
      }
    }
    return out;
  });
  expect(misses, 'a drawn thumb button has an edge that takes no tap').toEqual([]);
});

// A FINGER NEVER ASKS FOR THE POINTER LOCK (REVIEW:start-stall:touch-start-auto-lock). A real tap on Start, then the
// world built and the auto-lock's moment passed (App.jsx, 100 ms after the spawn chunk): no request reaches the browser.
// The touch fixture refuses an ungestured request, but this counts every request, granted or not. On the same
// touch-capable page a mouse Start still asks, so a trackpad keeps mouse-look (input/pointerLock.js notePress).
const countLockRequests = () => {
  window.__lockAsks = 0;
  const wrap = Element.prototype.requestPointerLock;
  if (typeof wrap !== 'function') return;
  Element.prototype.requestPointerLock = function requestPointerLock(...args) {
    window.__lockAsks += 1;
    return wrap.apply(this, args);
  };
};
for (const how of ['tap', 'mouse']) {
  test(`a ${how} on Start ${how === 'tap' ? 'asks for no pointer lock' : 'still asks for the pointer lock'} on a touch device`, async ({ page }) => {
    test.setTimeout(180000);
    await page.addInitScript(countLockRequests);
    await bootDev(page);
    const start = page.getByTestId('title-start');
    await expect(start, 'SETUP: the title shows no Start').toBeVisible({ timeout: 60000 });
    if (how === 'tap') await start.tap({ timeout: 30000 });
    else {
      const box = await start.boundingBox({ timeout: 30000 });
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    }
    await page.waitForFunction(() => window.useGameStore.getState().isSpawnChunkLoaded === true, null, { timeout: 90000 });
    await page.waitForTimeout(2000);
    const asks = await page.evaluate(() => window.__lockAsks);
    if (how === 'tap') expect(asks, 'a finger on Start asked for the pointer lock').toBe(0);
    else expect(asks, 'a mouse on Start on a touch device asked for no pointer lock').toBeGreaterThan(0);
  });
}

// TWO FINGERS: THE THUMB ON THE STICK AND A TAP ELSEWHERE (AUDIT:replica-1101:4-ui-16). A hotbar slot and Pause acted on
// the click, and a tap's click never comes while another finger is down, so neither answered while the left thumb held
// the joystick. Raw touches through CDP (Playwright's touchscreen has one finger): the thumb goes down on the joystick and
// stays, a second finger taps the slot, then Pause; the slot is selected, then play pauses, with the thumb still down.
test('a tap on a hotbar slot and on Pause acts while the other thumb holds the joystick', async ({ page }) => {
  test.setTimeout(180000);
  await enterTouchPlay(page, '[data-hotbar-block]');
  const centre = (sel) => page.evaluate((s) => {
    const r = document.querySelector(s)?.getBoundingClientRect();
    return r ? { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) } : null;
  }, sel);
  const stick = await centre('[data-touch-zone="joystick"]');
  const slots = await page.evaluate(() => [...document.querySelectorAll('[data-hotbar-block]')].map((el) => el.getAttribute('data-hotbar-block')));
  const before = await page.evaluate(() => window.useGameStore.getState().selectedBlock);
  const target = slots.find((b) => b !== before);
  const slot = await centre(`[data-hotbar-block="${target}"]`);
  expect(stick && slot && target, `SETUP: no joystick or no other slot (${JSON.stringify({ stick, slot, target })})`).toBeTruthy();
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  const thumb = { ...stick, id: 1 };
  const tapWithThumbDown = async (at) => {
    const finger = { ...at, id: 2 };
    await touch('touchStart', [thumb, finger]);
    await page.waitForTimeout(80);
    await touch('touchEnd', [thumb]); // the finger lifts; the thumb stays down
    await page.waitForTimeout(400);
  };
  await touch('touchStart', [thumb]);
  await page.waitForTimeout(150);
  await tapWithThumbDown(slot);
  const picked = await page.evaluate(() => window.useGameStore.getState().selectedBlock);
  const pause = await centre('[data-testid="touch-pause"]');
  await tapWithThumbDown(pause);
  const paused = await page.evaluate(() => !document.querySelector('[data-testid="touch-pause"]'));
  await touch('touchEnd', []);
  expect({ picked, paused }, 'with the thumb on the stick a tap did nothing').toEqual({ picked: target, paused: true });
});
