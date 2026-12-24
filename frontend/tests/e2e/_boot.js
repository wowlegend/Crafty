// Into the game and into play, by the test bridge (src/devtest/devBridge.ts) and the live store, which only the DEV and the e2e build carry.
import { BLANK, worldSpread } from '../../scripts/visual/_worldShot.mjs';

/** What a spec says when a player could not play at all: the guard takes a landing back for these words (scripts/ci/guard.mjs unplayable). */
export const UNPLAYABLE = 'CANNOT BE PLAYED:';

/** Of what the page logged (bootDev withErrors), what says that the card refused a shader: three only logs it, and what is drawn with it is missing. In
 *  three's words and the browser's (tests/render/whatTheCardKeeps.test.jsx asks three). */
export const shaderFaults = (errors) => errors.filter((e) => /pipeline creation failed|parsing WGSL|Invalid (ShaderModule|RenderPipeline)/i.test(e));

/** No blow reaches the player on this page, from its first moment on: for a check that asks something other than the fight. A slow machine takes
 *  a minute to bring what the check waits for, and a player who stands still that long is struck, moved and killed. */
export const holdOffMonsters = (page) => page.addInitScript(() => {
  const unhurt = () => {};
  const hold = () => {
    const s = window.useGameStore?.getState?.();
    if (s && s.damagePlayer !== unhurt) window.useGameStore.setState({ damagePlayer: unhurt });
    requestAnimationFrame(hold);
  };
  requestAnimationFrame(hold);
});

/** Open the game and wait for the store and the test bridge. Answers the errors the page has had, a list that grows. `path`: the lookbook is only at `/?lookbook=1`. */
export async function bootDev(page, { withErrors = false, path = '/' } = {}) {
  const errors = [];
  if (withErrors) {
    // A page error's message names no frame, and the dev bundle's stack is the only way to find the thrower from a CI
    // log: each distinct message's stack is printed once, beside the entry the spec asserts on.
    const printed = new Set();
    page.on('pageerror', (e) => {
      errors.push(`pageerror: ${e.message}`);
      if (!printed.has(e.message)) {
        printed.add(e.message);
        console.log(`[pageerror] ${e.message}\n${(e.stack || '(no stack)').split('\n').slice(0, 12).join('\n')}`);
      }
    });
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console.error: ${m.text()}`);
    });
  }
  // A failure here is a PRECONDITION: the app never came up, so the spec never reached its subject. It says "SETUP:"
  // so scripts/dev/mutate-e2e.sh reports COULD NOT CHECK — this untagged 30 s wait used to score as a caught mutant.
  try {
    await page.goto(path);
    await page.waitForFunction(
      () =>
        typeof window.useGameStore === 'function' &&
        !!window.__craftyTest &&
        typeof window.__craftyTest.ready === 'function' &&
        window.__craftyTest.ready(),
      null,
      { timeout: 30000 }
    );
  } catch (e) {
    throw new Error(`SETUP: bootDev: the dev app never came up (store + test bridge) — ${e.message}`);
  }
  return errors;
}

/** The specs run at the picture `low`, set just before play begins: the governor would come to it on a machine with no card, and rebuild half the picture in the
 *  middle of a measurement. A spec that needs another sets it after. */
async function pinSuiteTier(page) {
  await page.evaluate(() => window.__craftyTest.call('setQualityTier', 'low'));
}

/** Into play, which mounts the HUD, with no mouse lock. The wait for the world gives up in silence: most who call this drive the store and need no world. A spec that
 *  presses keys wants startPlayActive. */
export async function startPlay(page) {
  await page
    .waitForFunction(() => ((s) => !!s?.isSpawnChunkLoaded && s.worldDrawn !== false)(window.useGameStore.getState()), null, { timeout: 45000 })
    .catch(() => {}); // store-driven specs still assert without it
  await pinSuiteTier(page);
  await page.evaluate(() => window.__craftyTest.call('forcePlay'));
}

// E2E_WORLD_TIMEOUT (ms): a longer wait for the world, for a machine busy with other work.
const DEFAULT_WORLD_TIMEOUT_MS = 90000;
const WORLD_TIMEOUT_MS =
  Number(process.env.E2E_WORLD_TIMEOUT) > 0 ? Number(process.env.E2E_WORLD_TIMEOUT) : DEFAULT_WORLD_TIMEOUT_MS;

/** A longer wait for the world adds as much to the running test's own time, or that would end first and name nothing. `testInfo` is for the unit test. */
async function extendBudgetForWorldWait(worldTimeout, testInfo) {
  const extra = worldTimeout - DEFAULT_WORLD_TIMEOUT_MS;
  if (extra <= 0) return;
  const info = testInfo ?? (await import('@playwright/test')).test.info();
  if (info.timeout > 0) info.setTimeout(info.timeout + extra); // 0 = no timeout; nothing to extend
}

/** Into play, with the input proved live: for a spec that presses keys or the mouse. `forcePlay` alone is not enough: once the world is built the game asks for
 *  the mouse by itself, headless Chromium refuses, and the refusal takes the input down again a moment later. So it is raised until it has held for longer
 *  than that, or this throws, naming it. */
export async function startPlayActive(page, { worldTimeout = WORLD_TIMEOUT_MS, testInfo } = {}) {
  await extendBudgetForWorldWait(worldTimeout, testInfo);
  // A world that never builds fails here, by its name, and not later as something else.
  await page
    .waitForFunction(() => ((s) => !!s?.isSpawnChunkLoaded && s.worldDrawn !== false)(window.useGameStore.getState()), null, { timeout: worldTimeout })
    .catch((e) => {
      throw new Error(`SETUP: the world never built (isSpawnChunkLoaded) within ${worldTimeout} ms — ${e.message}`);
    });
  await pinSuiteTier(page);
  // The player stands still until the spec has the controls, and no monster has them before.
  await page.evaluate(() => { const s = window.useGameStore; window.__hurt = s.getState().damagePlayer; s.setState({ damagePlayer: () => {} }); });
  await holdActive(page);
  // The title's camera comes down to the player's eyes in 1.7 s (render/titleView.js); a view read or turned before it is
  // there is the film's, not the player's.
  await page.waitForFunction(() => window.__craftyTest.call('titleViewOn') === false, null, { timeout: 60000, polling: 100 })
    .catch((e) => { throw new Error(`${UNPLAYABLE} the title's camera never came down to the player: ${e.message}`); });
  await page.evaluate(() => window.useGameStore.setState({ damagePlayer: window.__hurt }));
}

/** Raises the input again until it holds, and says so if it never does: before reading what ends it, since a refusal can come late (see startPlayActive). */
export async function holdActive(page) {
  // Two consecutive live reads 250ms apart = 250ms of held gate, which outlives the ~100ms refusal.
  // One read cannot distinguish "set" from "about to be cleared" — that is the whole defect.
  let held = 0;
  for (let i = 0; i < 40 && held < 2; i++) {
    const live = await page.evaluate(() => window.__craftyTest.call('readIntents').active === true);
    if (live) {
      held += 1;
    } else {
      held = 0;
      await page.evaluate(() => window.__craftyTest.call('forcePlay'));
    }
    await page.waitForTimeout(250);
  }
  if (held < 2) {
    throw new Error(
      'SETUP: startPlayActive: getInput().active never held after forcePlay. The world-ready pointer-lock ' +
        'refusal (App.jsx:130 -> player/keys.ts) is clearing the gate faster than it can be ' +
        're-asserted, so every input-gated verb in this spec is unreachable.'
    );
  }
}

/** The world itself is in the picture. Without the hero's hands, which a pass of their own draws, over a black world too. */
export async function seesWorld(page) {
  const hands = (on) => page.evaluate((shown) => { const v = window.__craftyTest.call('viewmodel'); if (v) v.hands.visible = shown; }, on);
  await hands(false);
  const from = await page.evaluate(() => window.__craftyTest.call('readFrameloop').frames);
  await page.waitForFunction((n) => window.__craftyTest.call('readFrameloop').frames >= n, from + 8, { timeout: 60000 })
    .catch((e) => { throw new Error(`${UNPLAYABLE} the renderer draws no more frames: ${e.message}`); });
  const spread = await worldSpread(page);
  await hands(true);
  if (spread <= BLANK) throw new Error(`${UNPLAYABLE} the renderer drew a blank world: its lightest and darkest are ${spread} of 255 apart`);
}

/** Read a value out of the live store. */
export const store = (page, fn) => page.evaluate(fn);

