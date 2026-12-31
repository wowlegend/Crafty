// The `test` every spec takes from here and not from Playwright: the pixel cap, who the player is, the renderer, and what every test prints.
import { test as base, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isolatedFailureTracker, gameEntryOf } from './_isolatedFailures.js';
import { lendLock } from '../_support/lentLock.js';
import { noPicture } from '../_support/noPicture.js';
import { takeSoftCard } from '../_support/softCard.js';
import { DEFAULT_PROFILE, profileSeed, seedStorage } from '../../scripts/visual/_profile.mjs';
import { startCpuProfile, summarizeProfile, profileLine, splitMainThread } from './_cpuProfile.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
// The page a test loaded is the game when it requested this: the module script index.html names. In the build that is a
// bundle, which holds the module that reports an isolated failure too.
const BUILT = process.env.E2E_DEV !== '1';
const CARD = process.env.E2E_GPU === '1';
const gameEntry = () => gameEntryOf(readFileSync(resolve(ROOT, BUILT ? 'build-e2e/index.html' : 'index.html'), 'utf8'));

// The pixel ratio's cap (src/devtest/e2eDpr.ts; the numbers are atop playwright.config.js), written before the page's scripts run. A spec that needs the canvas as
// it is says `test.use({ e2eDprCap: null })`, and why.
export const E2E_DPR_CAP = 0.5;

// Where a slow machine's frame goes: every test prints the frames a second its page drew, and the scene's meshes and triangles by part.
const countFrames = () => {
  window.__e2eFrames = 0;
  const tick = () => { window.__e2eFrames += 1; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  // The main thread's share: tasks over 50 ms summed. A page whose frames are slow while it is mostly idle waits on the card.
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
        return window.__craftyTest?.call('readRenderer') ?? null;
      } catch {
        return null;
      }
    })(),
  }));

// On touch the mouse is locked only while an event the browser trusts is on its way, or once the page has let a lock go itself, a little stricter than
// Chromium. The game asks by itself once the world is built, Playwright's calls into the page count as presses, and under a lock granted that way every
// tap lands at 0,0. On Element.prototype, as the browser has it, so that a spec that takes the API out takes this with it.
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

/** What the pages of the test that runs threw and nobody caught, each once, but for a mouse lock that was refused: Playwright itself fails no test for it. */
let threw = new Map();
const LOCK = /pointer ?lock|exited the lock|the lock asks/i;

/** What every page of a test needs, the `page` it is given (which has it) and any that a spec opens for itself: something to draw with where the
 *  machine has no card, and somebody who hears what it throws. */
export async function equip(page) {
  page.on('pageerror', ({ message, stack }) => {
    if (LOCK.test(message) || threw.has(message)) return;
    threw.set(message, page.url());
    console.log(`[the page threw] ${message}\n${(stack || '(no stack)').split('\n').slice(0, 12).join('\n')}`);
  });
  if (CARD) return;
  await page.addInitScript(takeSoftCard);
  await page.addInitScript(noPicture);
}

// Who the player is (scripts/visual/_profile.mjs): one who has been here before, unless a spec says `test.use({ profile: 'fresh' })`.
export const test = base.extend({
  e2eDprCap: [E2E_DPR_CAP, { option: true }],
  profile: [DEFAULT_PROFILE, { option: true }],
  // `lean: true` for a spec that reads no pixel: the scenery is not drawn (src/devtest/leanScene.ts), so a slow machine spends its time on the rules.
  // `'blind'` asks for no draw at all. Written before the page's scripts run.
  lean: [false, { option: true }],
  page: async ({ page, e2eDprCap, hasTouch, profile, lean }, use, testInfo) => {
    await page.addInitScript(seedStorage, profileSeed(profile));
    if (e2eDprCap != null) await page.addInitScript((cap) => { window.__craftyE2eDprCap = cap; }, e2eDprCap);
    await page.addInitScript(lendLock);
    if (hasTouch) await page.addInitScript(lockOnTrustedGestureOnly);
    await page.addInitScript(countFrames);
    if (lean) await page.addInitScript((how) => { window.__e2eLean = how; }, lean === 'blind' ? 'blind' : true);
    threw = new Map();
    await equip(page);
    if (CARD && lean === 'blind') await page.addInitScript(noPicture);
    const isolated = isolatedFailureTracker(gameEntry(), BUILT ? gameEntry() : undefined);
    page.on('console', (message) => isolated.onConsole(message.type(), message.text()));
    page.on('request', (request) => isolated.onRequest(request.url()));

    // A retry samples where the page's main thread goes (tests/e2e/_cpuProfile.js): the first try runs unsampled.
    const cpu = testInfo.retry >= 1 ? await startCpuProfile(page, { intervalUs: 5000 }) : null;

    await use(page);

    // What the canvases were drawn at. Bounded, since a page stuck in a frame must not hold up the end.
    try {
      const canvases = await Promise.race([readCanvases(page), new Promise((r) => setTimeout(() => r(null), 5000))]);
      const shown = canvases === null ? 'unread (the page did not answer in 5 s)' : canvases.ratios.join(' ') || 'none';
      console.log(`[e2e-dpr] cap ${e2eDprCap ?? 'off'} · ${testInfo.title.slice(0, 60)} · canvases ${shown}`);
      console.log(`[e2e-renderer] ${testInfo.title.slice(0, 60)} · drawn by ${canvases?.backend ?? 'unread'}`);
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

    // In the guard's eyes (scripts/ci/guard.mjs) a break that is named, and not one that takes a landing back: a spec that cannot go on says that.
    const thrown = [...threw].map(([message, url]) => `the page at ${new URL(url).pathname} threw: ${message}`);
    if (verdict.problem || thrown.length) throw new Error([verdict.problem, ...thrown].filter(Boolean).join('\n'));
  },
});

export { expect };
