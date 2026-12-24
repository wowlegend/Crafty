#!/usr/bin/env node
/**
 * first-visit.mjs: a first visit from nothing, at a phone's size over a phone's line: how long until Start can be pressed, how
 * long from the press until the world shows, and where the picture stands still on the way and in the first seconds of play. On
 * a real card, with the machine to itself (phone.yml, GitHub's Mac), because what stops a first visit is the card's own
 * building of what it draws. Twice, each in a browser that has seen nothing: by one who presses Start at once, and by one who
 * looks at the title for ten seconds.
 *   npm run build && node tests/phone/first-visit.mjs [--build build] [--out phone-out] [--measure]
 * Exit 0 within the limits, 1 over one of them (each said), 3 this machine has no card to try it on.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { cardOf, delay, launch, serveBuild } from '../../scripts/perf/_page.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d; };
const OUT = resolve(arg('out', 'phone-out')), MEASURE = process.argv.includes('--measure');
/** An ordinary mobile line. */
const LINE = { offline: false, downloadThroughput: (20 * 1e6) / 8, uploadThroughput: (5 * 1e6) / 8, latency: 60 };
/** The most it may take, in milliseconds. `stop` is the longest the picture may stand still, on the title or in the first twenty
 *  seconds of play; `lost` is all the time over a tenth of a second that it stood still in those. They are the worst
 *  of three runs on this rented Mac on 2026-12-24 and half as much again, as much as one run differs from the next: bring them down as it gets
 *  quicker. AIM is what a player puts up with. */
const LIMITS = { 'at once': { start: 3500, world: 20000, stop: 4700, lost: 42000 }, 'after ten seconds': { start: 3500, world: 3800, stop: 2500, lost: 17500 } };
const AIM = { start: 3000, world: 4000, stop: 500, lost: 3000 };

/** IN THE PAGE: every gap between two frames, from the first script on. */
const watchFrames = () => {
  const L = window.__gaps = [], real = window.requestAnimationFrame.bind(window);
  let was = performance.now();
  const tick = () => { const now = performance.now(); if (now - was > 100) L.push([was, now - was]); was = now; real(tick); };
  real(tick);
};

async function visit(url, waits, shoot) {
  // A browser of its own: the last one's card remembers what it built.
  const browser = await launch({ free: false });
  try {
    const context = await browser.newContext({ viewport: { width: 956, height: 330 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
    const page = await context.newPage(), cdp = await context.newCDPSession(page), errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', LINE);
    await page.addInitScript(watchFrames);
    const now = () => page.evaluate(() => performance.now());
    await page.goto(url, { waitUntil: 'commit' });
    await page.waitForFunction(() => {
      const b = document.querySelector('[data-testid="title-start"]'), r = b?.getBoundingClientRect();
      return r && b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) && b.checkVisibility({ opacityProperty: true });
    }, null, { timeout: 90000 });
    const start = await now();
    await delay(waits);
    const pressed = await now();
    await page.touchscreen.tap(...await page.evaluate(() => { const r = document.querySelector('[data-testid="title-start"]').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }));
    await page.waitForFunction(() => document.querySelector('canvas') && !document.querySelector('[data-testid="world-waking"], [data-testid="title-screen"]'), null, { timeout: 90000 });
    const world = await now();
    await shoot(page, 'world');
    // A thumb on the stick, ahead, as anyone's is.
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 190, y: 220 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 190, y: 170 }] });
    await delay(20000);
    const gaps = await page.evaluate(() => window.__gaps), renderer = await page.evaluate(() => (window.useGameStore?.getState?.().isWebGLContextLost ? 'lost' : document.querySelector('canvas') ? 'drawn' : 'none'));
    const stood = gaps.filter(([at, ms]) => at + ms > start);
    return {
      start: Math.round(start), world: Math.round(world - pressed), stop: Math.round(Math.max(0, ...stood.map(([, ms]) => ms))), lost: Math.round(stood.reduce((n, [, ms]) => n + ms - 100, 0)),
      stops: stood.sort((a, b) => b[1] - a[1]).slice(0, 5).map(([at, ms]) => `${Math.round(ms)} ms ${at < pressed ? 'on the title' : `${((at - pressed) / 1000).toFixed(1)} s after Start`}`), renderer, errors,
    };
  } finally { await browser.close(); }
}

const server = await serveBuild(resolve(arg('build', 'build')));
let bad = 0;
try {
  const probe = await launch({ free: false });
  try { console.log(`the card: ${JSON.stringify(await cardOf(probe, server.url))}`); } catch (e) { console.error(e.message); process.exit(3); } finally { await probe.close(); }
  mkdirSync(OUT, { recursive: true });
  const results = {};
  for (const [who, waits] of [['at once', 0], ['after ten seconds', 10000]]) {
    const r = results[who] = await visit(server.url, waits, (page, name) => page.screenshot({ path: join(OUT, `first-visit-${name}-${waits}.jpg`), type: 'jpeg', quality: 70 }).catch(() => {}));
    console.log(`Start pressed ${who}: it could be pressed after ${r.start} ms, the world showed ${r.world} ms after the press; the picture stood still for ${r.stop} ms at the longest and ${r.lost} ms in all\n    ${r.stops.join('; ')}`);
    const most = LIMITS[who];
    const over = Object.keys(most).filter((k) => r[k] > most[k]).map((k) => `${{ start: 'Start could be pressed after', world: 'the world showed, after the press, in', stop: 'the picture stood still for', lost: 'the picture stood still, in all, for' }[k]} ${r[k]} ms, and ${most[k]} is as long as it may`);
    console.log(`    still to win: ${Object.keys(AIM).filter((k) => r[k] > AIM[k]).map((k) => `${k} ${r[k]} to ${AIM[k]} ms`).join(', ') || 'nothing'}`);
    if (r.renderer === 'lost') over.push('the graphics were lost');
    for (const e of r.errors) over.push(`the page threw: ${e}`);
    for (const what of over) { console.log(process.env.GITHUB_ACTIONS && !MEASURE ? `::error title=A first visit, Start pressed ${who}::${what}` : `OVER ${what}`); bad += 1; }
  }
  writeFileSync(join(OUT, 'first-visit.json'), JSON.stringify(results, null, 1));
} finally { server.close(); }
process.exit(bad && !MEASURE ? 1 : 0);
