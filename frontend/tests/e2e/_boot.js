// Shared boot helpers for the gameplay-flow E2E layer.
// The game's test bridge (window.__craftyTest) + the live zustand store (window.useGameStore)
// are both DEV-only, so these drive the REAL booted game without fighting pointer-lock:
// we read/assert via useGameStore.getState() and drive via store actions / registered hooks.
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

/** Navigate to the dev app and wait until the store + test bridge are live. Returns a
 *  growing array of captured runtime errors when { withErrors: true }. `path` is the URL opened: the lookbook seam
 *  (render/lookbookSeam.js) installs only for `/?lookbook=1`. */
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

/** THE E2E WORLD'S QUALITY TIER IS PINNED AS PLAY BEGINS, NOT INHERITED (2026-10-27). The tier governor used to
 *  sample behind the title, read its pace as a slow machine and step every software-rendered run down to `low`
 *  before play, so the specs here were all written against `low` (CI logs: gl-churn tier ["low","low"],
 *  world-rebuild "@low"). It now starts in play (render/canvasPace.js `governor`), which would move that step-down —
 *  recompiles, shadow-map and chunk reallocation — INTO each spec's measurement. So both play helpers set `low`
 *  just before they force play, the state the suite was built on; at `low` the governor has nothing to decline and,
 *  on a software renderer, never climbs. Here and not in bootDev: App's mount effect imports the DEV bridge, which
 *  registers the hooks, and on a loaded machine that outlasted bootDev's 30 s wait. A spec that needs another tier
 *  sets it afterwards. */
async function pinSuiteTier(page) {
  await page.evaluate(() => window.__craftyTest.call('setQualityTier', 'low'));
}

/** Enter play (mounts the in-game HUD) via the headless-safe `forcePlay` hook (no pointer-lock).
 *
 *  DELIBERATELY LENIENT, and NOT sufficient if your spec drives real input — use `startPlayActive`
 *  for that. The world wait is best-effort because most callers here are store-driven: they call
 *  store actions directly and read `isAlive` / `mana` back, so a slow spawn chunk is not
 *  their precondition and failing them on it would be a foreign gate, not a caught defect.
 *
 *  The docblock here used to promise something this function cannot deliver — "nothing fires a later
 *  pointerlockchange to clobber it". Something does; see `startPlayActive`. */
export async function startPlay(page) {
  await page
    .waitForFunction(() => ((s) => !!s?.isSpawnChunkLoaded && s.worldDrawn !== false)(window.useGameStore.getState()), null, { timeout: 45000 })
    .catch(() => {}); // store-driven specs still assert without it
  await pinSuiteTier(page);
  await page.evaluate(() => window.__craftyTest.call('forcePlay'));
}

// E2E_WORLD_TIMEOUT (ms) lengthens the world-build wait for a LOCAL run on a machine loaded by other work — measured
// 2026-09-23 at a load average of 45 (not this repo's processes), the spawn chunk took over 90 s and every spec failed
// in SETUP before reaching its subject. CI keeps the 90 s default. The wait is a precondition, not a subject: a longer
// limit only delays a broken-boot report, it never passes one.
const DEFAULT_WORLD_TIMEOUT_MS = 90000;
const WORLD_TIMEOUT_MS =
  Number(process.env.E2E_WORLD_TIMEOUT) > 0 ? Number(process.env.E2E_WORLD_TIMEOUT) : DEFAULT_WORLD_TIMEOUT_MS;

/** Every spec's test budget was sized for the DEFAULT world wait. A longer wait (E2E_WORLD_TIMEOUT=240000) used to run
 *  into that budget first, so Playwright's "Test timeout" fired before the SETUP rethrow could name the world — and a
 *  mutation batch scored the slow world as a kill. So a longer wait extends the running test by exactly the difference.
 *  `testInfo` is a seam for the unit test; under Playwright the running test's own is used. */
async function extendBudgetForWorldWait(worldTimeout, testInfo) {
  const extra = worldTimeout - DEFAULT_WORLD_TIMEOUT_MS;
  if (extra <= 0) return;
  const info = testInfo ?? (await import('@playwright/test')).test.info();
  if (info.timeout > 0) info.setTimeout(info.timeout + extra); // 0 = no timeout; nothing to extend
}

/** Enter play AND PROVE the input gate is live. Use this for any spec that drives a real keyboard or
 *  mouse verb — anything gated on `getInput().active`.
 *
 *  WHY `startPlay` IS NOT ENOUGH, MEASURED RATHER THAN ARGUED. `forcePlay` only WRITES the gate
 *  (App.jsx:313) and returns no receipt. The world-ready path then arms an auto-pointer-lock 100ms
 *  after `isSpawnChunkLoaded` flips (App.jsx:130); headless Chromium REFUSES it, and the resulting
 *  `pointerlockerror` clears the gate again (player/keys.ts). Instrumented 2026-08-13 against
 *  the real dev build: the flag flipped at t=58959ms and `pointerlockerror` landed at t=59003ms —
 *  44ms later. So whether a spec survives depends on which side of that refusal its `forcePlay`
 *  happens to land on, which is a race decided by how fast the machine built the world.
 *
 *  It is a race with NO second chance. There is no reachable `setActive(true)` afterwards in a
 *  headless run, and `player/roar.ts` advances `prevImbueRef` unconditionally ABOVE the active
 *  check — so the intent edge is burned on the very next frame and the verb becomes PERMANENTLY
 *  unreachable. That is why CI run 31728827362 failed `imbue-latch` on all three attempts with only
 *  documentation changed, and why it read as a flat 15s timeout that named nothing.
 *
 *  So: re-assert until the gate HOLDS across consecutive samples spanning more than the refusal
 *  window, and throw NAMING the gate if it never does. `hud-layout`, `panel-overflow` and
 *  `touch-controls` each hand-rolled a copy of this loop and each survived that CI run; the two
 *  specs without it are the two that died. This is the shared instrument they should all call. */
export async function startPlayActive(page, { worldTimeout = WORLD_TIMEOUT_MS, testInfo } = {}) {
  await extendBudgetForWorldWait(worldTimeout, testInfo);
  // STRICT — no `.catch` here, unlike startPlay. A spec that needs the input gate needs the world
  // that arms it, so a world that never builds must fail HERE naming `isSpawnChunkLoaded`, not 15s
  // later inside an assertion about something else.
  // A failure here is a PRECONDITION, not the spec's subject: it says "SETUP:" so a mutation run
  // (scripts/dev/mutate-e2e.sh) reports COULD NOT CHECK instead of scoring a slow world as a caught mutant.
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

/** Re-assert the input gate until it HOLDS, and throw naming it if it never does. startPlayActive ends with this; a spec
 *  that is about to read a transition off the live gate (an unlock, say) calls it again first, because the world-ready
 *  lock request is a 100 ms timer set on the render after the world builds, and on a runner busy building the world
 *  its refusal can land after startPlayActive has returned. */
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

// NOTE: live in-game HUD-DOM assertions (e.g. reading the rendered health bar) are intentionally
// NOT in this suite — the in-game HUD gates on a real pointer-lock `active` state that headless
// chromium cannot hold (the project's documented headless limitation). Those are covered by the
// static wiring gate (tests/gates/hud-stat-wire-gates) + the store-level flow asserts here, and
// the lived look is a Kevin-playtest item.
