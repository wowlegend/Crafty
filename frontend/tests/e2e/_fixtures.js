// The extended `test` every e2e spec imports: the canvas cap, the player profile, the renderer and the readouts printed
// for every test. `auto`, so no spec has to remember them.
//
// Specs import `test` from HERE rather than from '@playwright/test'. `expect` is re-exported so the
// import line is a one-for-one swap and nothing else in a spec changes.
import { test as base, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isolatedFailureTracker, gameEntryOf } from './_isolatedFailures.js';
import { DEFAULT_PROFILE, profileSeed, seedStorage } from '../../scripts/visual/_profile.mjs';
import { rendererFromEnv, withRenderer } from './_renderer.js';
import { startCpuProfile, summarizeProfile, profileLine, splitMainThread } from './_cpuProfile.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
// The page a test loaded is the game when it requested this: the module script index.html names. In the build that is a
// bundle, which holds the module that reports an isolated failure too.
const BUILT = process.env.E2E_DEV !== '1';
const gameEntry = () => gameEntryOf(readFileSync(resolve(ROOT, BUILT ? 'build-e2e/index.html' : 'index.html'), 'utf8'));

// THE SUITE'S PIXEL-RATIO CAP (src/devtest/e2eDpr.js; numbers in the note atop playwright.config.js). Written on the page
// before any of its scripts run, so both R3F canvases are created under it; a spec that needs the canvas at its own
// pixel ratio opts out with `test.use({ e2eDprCap: null })` and says why beside it. A fixture OPTION, not a constant:
// the default is the one place it is set, and an opt-out is visible in the spec it changes.
export const E2E_DPR_CAP = 0.5;

// WHERE A SLOW RUNNER'S FRAME GOES (REVIEW:ci:shard-headroom). Every test prints the frames the page drew per wall second
// since its last load, and the visible scene's meshes and triangles in all and by part: on CI's software rasteriser the
// triangles a frame submits are CPU work, so a runner twice as slow shows which part to make cheaper before a spec is cut.
// Counted by an animation-frame callback of its own (R3F draws on the same callbacks) and read off window.__threeScene.
const countFrames = () => {
  window.__e2eFrames = 0;
  const tick = () => { window.__e2eFrames += 1; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  // The main thread's share: tasks over 50 ms summed. A page whose frames are slow while its main thread is mostly idle
  // waits on the rasteriser (cut triangles, passes, shadow casters); one whose main thread is busy waits on its scripts.
  window.__e2eBusyMs = 0;
  try {
    new PerformanceObserver((list) => { for (const e of list.getEntries()) window.__e2eBusyMs += e.duration; })
      .observe({ type: 'longtask', buffered: true });
  } catch {
    window.__e2eBusyMs = null;
  }
};

const readFrameCost = (page) =>
  page.evaluate(() => {
    const fps = window.__e2eFrames / Math.max(performance.now() / 1000, 1e-3);
    const busy = window.__e2eBusyMs == null ? null : window.__e2eBusyMs / Math.max(performance.now(), 1);
    const scene = window.__threeScene;
    const parts = new Map();
    const shown = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
    scene?.traverse((o) => {
      if (!o.isMesh && !o.isPoints && !o.isLine) return;
      if (!shown(o)) return;
      // Few of the game's objects are named, so a part is its nearest name if any, then its material's name or kind and
      // its geometry's kind, numbers folded (chunk_3_-2 and chunk_0_1 are one part).
      let named = o;
      while (named && !named.name && named.parent && named.parent !== scene) named = named.parent;
      const mat = Array.isArray(o.material) ? o.material[0] : o.material;
      const key = [named?.name, mat?.name || mat?.type, o.geometry?.type, o.isInstancedMesh ? 'inst' : '']
        .filter(Boolean).join('/').replace(/-?\d+(\.\d+)?/g, '#');
      const g = o.geometry;
      const per = g ? (g.index ? g.index.count : (g.attributes.position?.count ?? 0)) / 3 : 0;
      const n = o.isInstancedMesh ? o.count : 1;
      const row = parts.get(key) || { meshes: 0, tris: 0 };
      row.meshes += 1;
      row.tris += per * n;
      parts.set(key, row);
    });
    const all = [...parts.values()].reduce((a, r) => ({ meshes: a.meshes + r.meshes, tris: a.tris + r.tris }), { meshes: 0, tris: 0 });
    const top = [...parts.entries()].sort((a, b) => b[1].tris - a[1].tris).slice(0, 8)
      .map(([k, r]) => `${k.slice(0, 48)} ${r.meshes}m/${Math.round(r.tris / 1000)}kt`);
    return { fps, busy, top: [`all ${all.meshes}m/${Math.round(all.tris / 1000)}kt`, ...top] };
  });

/** The live canvases' drawing-buffer ratio (device px per CSS px), read off the DOM: what the cap actually did; and
 *  which renderer drew the world, where the game's DEV hook is up (null where it is not, a probe page say). */
const readCanvases = (page) =>
  page.evaluate(() => ({
    ratios: [...document.querySelectorAll('canvas')]
      .filter((c) => c.clientWidth > 0 && c.clientHeight > 0 && c.width > 1)
      .map((c) => `${c.width}x${c.height}/${c.clientWidth}x${c.clientHeight}`),
    backend: (() => {
      try {
        return window.__craftyTest?.call('readRenderer')?.backend ?? null;
      } catch {
        return null;
      }
    })(),
    blockAnisotropy: (() => {
      try {
        return window.__craftyTest?.call('readRenderer')?.blockAnisotropy ?? null;
      } catch {
        return null;
      }
    })(),
  }));

// A TOUCH CONTEXT GRANTS NO POINTER LOCK THAT NO GESTURE ASKED FOR (DECISIONS 2026-10-31 item 377). Pointer Lock 2.0
// refuses a request made without transient activation unless the document released a lock itself with exitPointerLock()
// (requestPointerLock, step 3), and the app's world-ready auto-lock (App.jsx, 100 ms after the spawn chunk) has none.
// Playwright runs every page.evaluate as a user gesture (frame-cap.spec.js says how that was found), so an auto-lock that
// fired inside the activation a read had just opened was granted on CI, and under the lock a tap's pointerdown carries
// clientX/clientY 0,0: Playwright's hit-target check reads the canvas there and blocks every retry of the tap
// (run 41261223279). Here a request goes through only while a trusted
// input event is being dispatched, or once the page has released a lock itself. That is STRICTER than Chromium:
// transient activation outlasts its event by a few seconds, so Chromium grants a lock asked for 1 s after a real tap and
// this refuses it (PR #76's dynamic review, arms D and DF). So no touch spec here can show a touch Chromium taking the
// world-ready auto-lock after a real tap; that path is REVIEW:start-stall:touch-start-auto-lock's. On Element.prototype,
// where the browser defines it, so a spec that deletes the API (gameplay-flow.spec.js, the iPad) deletes this with it.
const lockOnTrustedGestureOnly = () => {
  const real = Element.prototype.requestPointerLock;
  if (typeof real !== 'function') return;
  const GESTURES = new Set(['click', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'keydown', 'keyup', 'touchend']);
  let released = false;
  const exit = Document.prototype.exitPointerLock;
  if (typeof exit === 'function') {
    Document.prototype.exitPointerLock = function exitPointerLock(...args) {
      if (document.pointerLockElement) released = true;
      return exit.apply(this, args);
    };
  }
  Element.prototype.requestPointerLock = function requestPointerLock(...args) {
    const ev = window.event;
    if (released || document.pointerLockElement === this || (ev && ev.isTrusted && GESTURES.has(ev.type))) return real.apply(this, args);
    setTimeout(() => document.dispatchEvent(new Event('pointerlockerror')), 0);
    return Promise.reject(new DOMException('pointer lock refused (e2e touch context: no gesture asked for it)', 'NotAllowedError'));
  };
};

// WHO THE PLAYER IS (scripts/visual/_profile.mjs; DECISIONS 2026-11-01 (W3-A PR C) item 481): a returning player unless a
// spec says `test.use({ profile: 'fresh' })`, so a spec about something else never meets the first-session beats. An
// OPTION, written before the page's scripts run, for the same reason as the cap below.
export const test = base.extend({
  e2eDprCap: [E2E_DPR_CAP, { option: true }],
  profile: [DEFAULT_PROFILE, { option: true }],
  // WHICH RENDERER DRAWS (tests/e2e/_renderer.js): every game page opens under the renderer E2E_RENDERER names, WebGL unset.
  // Every navigation a spec makes goes through page.goto, so it is wrapped here rather than in each spec; a reload keeps
  // the address, and with it the flag.
  renderer: [rendererFromEnv(), { option: true }],
  // A RULES SPEC'S LEAN SCENE (src/devtest/leanScene.js): `test.use({ lean: true })` in a spec that reads the store, the
  // mobs and the camera but never a pixel, so a slow runner spends its frames on the rules (REVIEW:ci:shard-headroom);
  // `lean: 'blind'` also makes no draw call, for a spec that reads no draw either. Written before the page's scripts
  // run, so the game leans from its first frame.
  lean: [false, { option: true }],
  page: async ({ page, e2eDprCap, hasTouch, profile, renderer, lean }, use, testInfo) => {
    await page.addInitScript(seedStorage, profileSeed(profile));
    if (renderer) {
      const goto = page.goto.bind(page);
      page.goto = (url, options) => goto(withRenderer(url, renderer), options);
    }
    if (e2eDprCap != null) await page.addInitScript((cap) => { window.__craftyE2eDprCap = cap; }, e2eDprCap);
    if (hasTouch) await page.addInitScript(lockOnTrustedGestureOnly);
    await page.addInitScript(countFrames);
    if (lean) await page.addInitScript((how) => { window.__e2eLean = how; }, lean === 'blind' ? 'blind' : true);
    // Nor is the page painted, though it is laid out and takes a press where it always did.
    if (lean === 'blind' && process.env.E2E_TRY !== 'plain') {
      await page.addInitScript(() => {
        new MutationObserver((_, o) => { if (document.documentElement) { document.documentElement.style.opacity = '0'; o.disconnect(); } }).observe(document, { childList: true });
      });
    }
    // What the game's isolated reactors and effects throw while this test runs (src/game/isolatedEffects.js), collected
    // here in Node by listening only: console events and requests keep coming across every reload of the page, and this
    // tracker is this test's alone. Nothing here calls into the page, because a call is a user gesture there
    // (tests/e2e/_isolatedFailures.js says how that was found).
    const isolated = isolatedFailureTracker(gameEntry(), BUILT ? gameEntry() : undefined);
    page.on('console', (message) => isolated.onConsole(message.type(), message.text()));
    page.on('request', (request) => isolated.onRequest(request.url()));

    // A retry samples where the page's main thread goes (tests/e2e/_cpuProfile.js): the first try runs unsampled.
    const cpu = testInfo.retry >= 1 ? await startCpuProfile(page, { intervalUs: 5000 }) : null;
    let traced = null;
    if (process.env.E2E_TRY) { // the 25 s after Continue: what the page's main thread is in, by name
      const cdp = await page.context().newCDPSession(page), events = [];
      cdp.on('Tracing.dataCollected', ({ value }) => events.push(...value));
      page.on('request', (r) => { if (/\?|\/$/.test(r.url()) && r.isNavigationRequest()) console.log(`nav ${r.url()} ${Date.now()}`); });
      traced = { start: () => cdp.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['toplevel', 'cc', 'gpu', 'viz', 'blink', 'devtools.timeline', 'disabled-by-default-devtools.timeline', 'disabled-by-default-gpu.service', 'v8', 'ipc', 'mojom'] } }),
        stop: async () => {
          const done = new Promise((r) => { cdp.once('Tracing.tracingComplete', r); });
          await cdp.send('Tracing.end'); await done;
          const names = new Map(events.filter((e) => e.name === 'thread_name').map((e) => [`${e.pid}:${e.tid}`, e.args.name]));
          const threads = new Map();
          for (const e of events) if (e.ph === 'X') { const k = `${e.pid}:${e.tid}`; if (!threads.has(k)) threads.set(k, []); threads.get(k).push(e); }
          for (const [k, list] of threads) {
            list.sort((a, b) => a.ts - b.ts || b.dur - a.dur);
            const self = new Map(), stack = []; let busy = 0;
            const add = (n, d) => self.set(n, (self.get(n) ?? 0) + d);
            for (const e of list) {
              while (stack.length && stack.at(-1).ts + stack.at(-1).dur <= e.ts) stack.pop();
              const d = e.dur ?? 0;
              const what = `${e.name}${e.args?.src_func ? `(${e.args.src_func})` : e.args?.data?.type ? `(${e.args.data.type})` : ''}`;
              if (stack.length) add(stack.at(-1).what, -d); else busy += d;
              add(what, d); stack.push({ ts: e.ts, dur: d, what });
            }
            if (busy > 2e6) console.log(`[trace] ${names.get(k) ?? k} ${(busy / 1e3).toFixed(0)} ms: ${[...self].sort((a, b) => b[1] - a[1]).slice(0, 9).map(([n, d]) => `${n} ${(d / 1e3).toFixed(0)}`).join(' | ')}`);
          }
        } };
      page.traced = traced;
    }

    await use(page);

    // Every test prints what its canvases were drawn at (drawing buffer / CSS box), cap or no cap: the denominator that
    // says the cap reached the canvases, read off the DOM rather than off the setting.
    // Bounded: a page stuck in a frame must not hold the teardown (a read that does not return in 5 s prints as such).
    try {
      const canvases = await Promise.race([readCanvases(page), new Promise((r) => setTimeout(() => r(null), 5000))]);
      const shown = canvases === null ? 'unread (the page did not answer in 5 s)' : canvases.ratios.join(' ') || 'none';
      // And the block array's anisotropy (world/proceduralTextures.js fitFilteringToRenderer): 1 on SwiftShader.
      const aniso = canvases?.blockAnisotropy == null ? '' : ` · block anisotropy ${canvases.blockAnisotropy}`;
      console.log(`[e2e-dpr] cap ${e2eDprCap ?? 'off'} · ${testInfo.title.slice(0, 60)} · canvases ${shown}${aniso}`);
      // Under E2E_RENDERER the denominator is which renderer drew, read off the page: a flag that never reached the
      // canvas would otherwise pass the whole suite on the WebGL renderer it was meant to replace.
      if (renderer) console.log(`[e2e-renderer] asked ${renderer} · ${testInfo.title.slice(0, 60)} · drawn by ${canvases?.backend ?? 'unread'}`);
    } catch {
      // A closed or crashed page has nothing to read; the test's own verdict stands.
    }
    try {
      const cost = await Promise.race([readFrameCost(page), new Promise((r) => setTimeout(() => r(null), 5000))]);
      const shown = cost === null ? 'unread (the page did not answer in 5 s)'
        : `${cost.fps.toFixed(1)} fps since load · main thread busy ${cost.busy == null ? 'unread' : `${Math.round(cost.busy * 100)} %`}`
          + ` · ${cost.top.join(' · ') || 'no scene'}`;
      console.log(`[e2e-frame] ${testInfo.title.slice(0, 60)} · ${shown}`);
    } catch {
      // The same: an instrument never fails the test it observes.
    }
    if (cpu) {
      try {
        // 30 s: the page serializes the profile on its own main thread, and the starved pages this is for (the blind
        // night beats on a 9V45) returned none in 10 s.
        const profile = await Promise.race([cpu.stop(), new Promise((r) => setTimeout(() => r(null), 30000))]);
        const split = profile?.pageMetrics ? splitMainThread(profile.pageMetrics.before, profile.pageMetrics.after) : null;
        console.log(profile ? profileLine(`${testInfo.title.slice(0, 60)} · lean ${lean || 'off'}`, summarizeProfile(profile), split)
          : `[e2e-cpu] ${testInfo.title.slice(0, 60)} · unread (no profile in 30 s)`);
      } catch {
        // The same.
      }
    }

    // The verdict on what was collected, after the canvas read above (a round trip to the page, which the console events
    // it sent before are ahead of). Printed for every test, the denominator; an unread game page fails as well as a counted failure.
    const verdict = isolated.verdict(testInfo.title);
    console.log(verdict.line);

    if (verdict.problem) throw new Error(verdict.problem);
  },
});

export { expect };
