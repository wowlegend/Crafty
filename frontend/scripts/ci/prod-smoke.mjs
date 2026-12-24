#!/usr/bin/env node
/**
 * PROD SMOKE — load the artifact that actually ships.
 *
 * THE GAP THIS CLOSES. Every harness in this repo drives `vite` (the DEV server). `npm run build` runs in
 * CI and bundle-budget asserts the output's BYTES, but nothing has ever LOADED it. Vercel auto-deploys
 * that bundle on every push to main. So the coverage was: 100% of visual/e2e testing against a build that
 * never ships, and 0% against the one that does.
 *
 * Not hypothetical. Dev-only components behind `import.meta.env.DEV` cannot exist in production, so a
 * harness on the dev server can test surfaces that ship to nobody. And the failure class this repo keeps
 * shipping is precisely "compiles, gates green, never RUNS": four in one day on 2026-08-05. A production
 * bundle can be byte-perfect and still fail to boot — a DEV-only import tree-shaken to nothing, a
 * `import.meta.env` branch that only existed in dev, a minifier mangling a name something reflects on.
 *
 * DELIBERATELY A SMOKE TEST, NOT A VISUAL GATE. It asks questions the build cannot answer: does it boot, does it log an error, does the card take
 * every shader the game gives it at the spawn and at the sea (cardVerdict), is the world in the picture, does a setting last, and does the page
 * open with no server. How the build looks is read by a person on the eye-level lookbook (scripts/visual/lookbook.mjs), not here. The card is made
 * of the processor (tests/_support/softCard.js), so nothing is drawn but the one picture.
 *
 *   node scripts/ci/prod-smoke.mjs        (expects `npm run build` to have run first)
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { serveVite } from '../visual/_serve.mjs';
import { LOOKBOOK_PLACES } from '../visual/_lookbook.mjs';
import { BLANK, worldSpread } from '../visual/_worldShot.mjs';
import { noPicture } from '../../tests/_support/noPicture.js';
import { softCard, takeSoftCard } from '../../tests/_support/softCard.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
// A dedicated port outside _serve.mjs's probe table: e2e=4179, this=4180. Never an ad-hoc port: the one time a probe
// picked its own, it minted the worst crop of orphan cmux preview surfaces.
const PORT = 4180;

/**
 * EVERY SHADER THE GAME BUILDS IS ONE THE CARD TAKES. three reports one that is not through the console, and the production build drops every
 * console call (the build minifier's `drop` in vite.config.js), so the bundle Vercel ships could lose its sea with this file's console channel
 * silent. The card is asked instead. IN THE PAGE, before its scripts: it counts what is built and keeps what is refused, and every fault the device
 * finds with no one asking. The sea is drawn only where it is within reach of the camera, and the spawn is inland, so the camera is posed at the
 * lookbook's coast before the read.
 */
export const OCEAN_STAGE = LOOKBOOK_PLACES.find((p) => p.id === 'coast');

export function watchTheCard(sink = globalThis) {
  const seen = (sink.__smokeCard = { asked: 0, built: 0, refused: [] });
  const refuse = (what) => { if (seen.refused.length < 20) seen.refused.push(String(what).replace(/\s+/g, ' ').slice(0, 400)); };
  const D = sink.GPUDevice?.prototype, A = sink.GPUAdapter?.prototype;
  for (const kind of ['createRenderPipelineAsync', 'createComputePipelineAsync', 'createRenderPipeline', 'createComputePipeline']) {
    const real = D?.[kind];
    if (!real) continue;
    D[kind] = function watched(d) {
      seen.asked += 1;
      const made = real.call(this, d);
      if (made?.then) made.then(() => { seen.built += 1; }, (e) => refuse(`${d.label || kind}: ${e.message}`)); else seen.built += 1; // one that is not right is a fault of the device's
      return made;
    };
  }
  const open = A?.requestDevice;
  if (open) A.requestDevice = async function watched(...a) { const device = await open.apply(this, a); device.addEventListener('uncapturederror', (e) => refuse(e.error?.message)); return device; };
}

/** PURE: the verdict on what `watchTheCard` saw. */
export function cardVerdict(seen) {
  const fail = (why, control = false) => ({ ok: false, control, line: `shaders: ${why}` });
  if (!seen?.asked) return fail('COULD NOT CHECK: the page built none', true);
  if (seen.refused.length) return fail(`the card refused ${seen.refused.length} thing(s): ${seen.refused[0]}`);
  if (seen.built < seen.asked) return fail(`${seen.asked - seen.built} of ${seen.asked} were never finished`);
  return { ok: true, line: `shaders: all ${seen.asked} built, and the card found no fault` };
}

/**
 * THE OFFLINE COPY — the last check, because it stops the server. The player's page registered /sw.js
 * (src/pwa/registerServiceWorker.js) at its load; by now its install has precached the list the build wrote into
 * build/sw.js. The server is killed, the page is opened again, and it must boot through the worker with no server
 * there at all. PURE: the verdict on that reading.
 */
export function offlineVerdict({ active, precached, expected, booted, fromWorker }) {
  const fail = (why, control = false) => ({ ok: false, control, line: `offline: ${why}` });
  if (!Array.isArray(expected) || expected.length === 0) return fail('COULD NOT CHECK — build/sw.js lists nothing to precache', true);
  if (!active) return fail('no service worker became active on the player page');
  const missing = expected.filter((u) => !(precached || []).includes(u));
  if (missing.length) return fail(`the precache lacks ${missing.length} of ${expected.length} files (${missing.slice(0, 3).join(', ')})`);
  if (!fromWorker) return fail('with the server stopped, the page did not come from the service worker');
  if (!booted) return fail('with the server stopped, the page came from the service worker but the game did not boot');
  return { ok: true, line: `offline: all ${expected.length} precached files held, and the page booted from the worker with the server stopped` };
}

/** PURE: is this console/page message worth failing over? */
export function isFatalMessage(text) {
  if (!text) return false;
  // React dev warnings cannot appear in a production build, so anything here is real. The two exclusions
  // are environment noise with no bearing on whether the app runs.
  // NARROW on purpose. `favicon` alone once excluded "TypeError: cannot read favicon of undefined in
  // renderer boot" — a real error swallowed by a loose pattern, caught by this file's own gate. Each
  // exclusion now matches the full noise string, not a word that can appear inside a real failure.
  if (/favicon\.ico|ERR_CONNECTION_REFUSED|Download the React DevTools/i.test(text)) return false;
  // Pointer Lock without a user gesture. MEASURED, not assumed: the title screen auto-advances into
  // gameplay, and gameplay requests pointer lock. A real visitor gets there by clicking START ADVENTURE,
  // which IS a gesture; a headless page has no way to produce one, so this fires in the harness and
  // cannot fire for a user arriving the normal way. Excluded because it is an artifact of the probe, not
  // of the bundle. (That the app leaves it UNCAUGHT is a real if minor robustness gap — tracked
  // separately; it is not something this smoke test can distinguish.)
  if (/user gesture is required to request Pointer Lock/i.test(text)) return false;
  return true;
}

if (import.meta.main) {
  const dist = resolve(ROOT, 'build');
  if (!existsSync(dist)) {
    console.error('✖ prod-smoke: build/ does not exist — run `npm run build` first');
    process.exit(1);
  }

  const { url, waitReady, shutdown } = serveVite(PORT, { cwd: ROOT, preview: true });
  let browser = null;
  const errors = [];
  let code = 0;

  try {
    await waitReady();
    browser = await chromium.launch({ headless: true, ...softCard() });
    const page = await (await browser.newContext({ viewport: { width: 640, height: 400 } })).newPage();
    page.on('pageerror', (e) => errors.push(`pageerror: ${e && e.message ? e.message : e}`));
    page.on('console', (m) => {
      if (m.type() === 'error' && isFatalMessage(m.text())) errors.push(`console.error: ${m.text()}`);
    });
    await page.addInitScript(takeSoftCard);
    await page.addInitScript(watchTheCard);
    await page.addInitScript({ content: `window.__draw = (${noPicture})('the world alone');` });

    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });

    // 1. DID IT BOOT? The dev test-bridge is stripped in production, so this deliberately asks for a
    //    user-visible surface instead — exactly what a real visitor gets. `attached`: mounted in the DOM is the boot
    //    question; Playwright's default state would add a visibility test the render check below already answers.
    await page.waitForSelector('canvas, [data-testid="title-screen"]', { state: 'attached', timeout: 45000 });

    // 2. DOES THE PAGE GO ON, and is there a card to draw with? One frame of its own in four seconds: a busy machine gives a few.
    const frames = await page.evaluate(
      () => new Promise((res) => {
        let n = 0;
        const stop = Date.now() + 4000;
        const tick = () => { n++; if (Date.now() < stop) requestAnimationFrame(tick); else res(n); };
        requestAnimationFrame(tick);
        setTimeout(() => res(n), 5000); // always resolves, even if rAF never fires
      })
    );
    if (frames === 0) errors.push('the page of the production bundle gave no frame in 4 s: it boots and hangs');
    if (await page.getByTestId('no-card').count()) errors.push('the page says that it has no card to draw with');
    console.log(`prod-smoke: booted, the page gave ${frames} frames in 4s`);

    // SETTINGS PERSISTENCE — a PRODUCTION-ONLY defect, which is why it belongs here and nowhere else.
    // `initSettingsPersistence` used to be the last statement of the DEV-only test-bridge effect, behind
    // `if (!import.meta.env.DEV) return;`. So in the build Vercel ships, settings never hydrated and never
    // persisted — while the dev server and the e2e suite both run with DEV true and
    // saw it working. No unit test can see this: the difference IS the build.
    const persistence = await page.evaluate(async () => {
      const KEY = 'crafty_settings';
      if (typeof window.useGameStore !== 'function') return { ok: false, why: 'no window.useGameStore in the prod bundle' };
      try { localStorage.removeItem(KEY); } catch { return { ok: false, why: 'localStorage unavailable' }; }
      const before = localStorage.getItem(KEY);
      // Drive a real, player-editable setting through the real store, as the Settings panel does.
      const start = window.useGameStore.getState().sfxVolume;
      const next = start === 0.42 ? 0.24 : 0.42;
      window.useGameStore.getState().setSfxVolume?.(next);
      await new Promise((r) => setTimeout(r, 400)); // the subscriber writes on change
      const after = localStorage.getItem(KEY);
      return { ok: true, before, after, next, wrote: after !== null };
    });

    if (!persistence.ok) {
      errors.push(`settings persistence unverifiable: ${persistence.why}`);
    } else if (persistence.before !== null) {
      // Instrument check: the key must start absent or the "it appeared" reading is meaningless.
      errors.push('settings key was already present before the write — the round-trip proves nothing');
    } else if (!persistence.wrote) {
      errors.push(
        'changing a setting wrote NOTHING to localStorage in the production bundle — ' +
          'settings do not persist for real players'
      );
    } else {
      console.log(`prod-smoke: settings persisted in prod (sfxVolume -> ${persistence.next})`);
    }

    // The coast is posed through the lookbook's seam, which installs on this parameter only (render/lookbookSeam.js).
    await page.goto(`${url}/?lookbook=1`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    const worldBuilt = await page.waitForFunction(() => window.__craftyLookbook?.info?.().worldBuilt === true, null, { polling: 1000, timeout: 90000 })
      .then(() => true, () => false);
    const staged = await page.evaluate((at) => {
      const s = window.__craftyLookbook;
      if (!s) return 'no lookbook seam';
      try { s.pinTier('low'); s.play(); s.pose(at); s.setCycle(0.25); return 'posed at the coast'; } catch (e) { return `pose threw: ${String((e && e.message) || e)}`; }
    }, { position: OCEAN_STAGE.position, lookAt: OCEAN_STAGE.lookAt });
    // What the coast needs is built a few at a time: read once nothing new has come for five looks.
    let seen = null;
    for (let i = 0, still = 0, had = -1; i < 40 && still < 5; i += 1) {
      await new Promise((r) => setTimeout(r, 2000));
      seen = await page.evaluate(() => window.__smokeCard);
      still = seen.built === had && seen.built + seen.refused.length >= seen.asked ? still + 1 : 0;
      had = seen.built;
    }
    const eye = await page.evaluate(() => window.__craftyLookbook?.info?.().eye ?? null);
    const cv = cardVerdict(seen);
    console.log(`prod-smoke: ${cv.line}`);
    if (!cv.ok) errors.push(cv.control ? `${cv.line} (world built: ${worldBuilt}; ${staged}; eye ${JSON.stringify(eye)})` : cv.line);
    // THE WORLD IS IN THE PICTURE: shaders that build can still draw black. It holds no landing before some of GitHub's machines have said what a good
    // build gives here; the full suite's smoke spec asks the same on a real card, and there the guard acts on it.
    await page.evaluate(() => new Promise((done) => { window.__draw(false); let n = 0; const next = () => { if (++n > 3) done(); else requestAnimationFrame(next); }; requestAnimationFrame(next); setTimeout(done, 40000); }));
    const spread = await worldSpread(page, { timeout: 60000 }).catch((e) => String(e.message).split('\n')[0]);
    console.log(`prod-smoke: the coast's lightest and darkest: ${spread} (of 255 apart)`);
    if (!(spread > BLANK)) console.log(`::warning title=The production build may draw nothing::the coast's picture: ${spread}, and one of a drawn world is over ${BLANK}`);
    await page.evaluate(() => window.__draw('the world alone'));

    // THE OFFLINE COPY — see offlineVerdict. The server is stopped here, so this stays last.
    const header = readFileSync(resolve(dist, 'sw.js'), 'utf8').split('\n')[0];
    const expected = JSON.parse(header.replace(/^self\.__CRAFTY_SW__ = /, '').replace(/;$/, '')).precache;
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    const held = await page.evaluate(async () => {
      const ready = await Promise.race([navigator.serviceWorker?.ready, new Promise((r) => setTimeout(() => r(null), 60000))]);
      if (!ready?.active) return { active: false, precached: [] };
      const name = (await caches.keys()).find((n) => n.startsWith('crafty-precache-'));
      const keys = name ? await (await caches.open(name)).keys() : [];
      return { active: true, precached: keys.map((r) => new URL(r.url).pathname + new URL(r.url).search) };
    });
    // Leave the page first: a request the server is still answering when it stops (the music streams in parts) fails
    // mid-transfer and reports a console error that says nothing about the offline copy.
    await page.goto('about:blank');
    await shutdown();
    const down = await fetch(url).then(() => false, () => true);
    if (!down) errors.push('offline: COULD NOT CHECK — the server still answered after it was stopped');
    const again = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => null);
    const booted = await page.waitForSelector('canvas, [data-testid="title-screen"]', { state: 'attached', timeout: 45000 }).then(() => true, () => false);
    const ov = offlineVerdict({ ...held, expected, booted, fromWorker: again?.fromServiceWorker() === true });
    console.log(`prod-smoke: ${ov.line}`);
    if (!ov.ok) errors.push(ov.line);
  } catch (e) {
    errors.push(`threw: ${e && e.message ? e.message : e}`);
  } finally {
    await shutdown(browser);
  }

  if (errors.length) {
    console.error(`\n✖ prod-smoke: the PRODUCTION bundle failed to run cleanly (${errors.length} problem(s))\n`);
    for (const e of errors) console.error(`  • ${e}`);
    console.error(
      '\n  This is the artifact Vercel deploys on every push. `npm run build` passing means it COMPILED;\n' +
        '  this is the only check that it RUNS. Reproduce locally with:\n' +
        '    npm run build && npx vite preview --port 4180 --strictPort\n'
    );
    code = 1;
  } else {
    console.log('✓ prod-smoke: the production bundle boots, renders, and logs no errors');
  }
  process.exit(code);
}
