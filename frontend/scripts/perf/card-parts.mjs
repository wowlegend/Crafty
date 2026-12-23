#!/usr/bin/env node
// card-parts.mjs: what one thing costs the graphics card, in the real game: how long a frame keeps the card busy with it and
// without it, in turn, a few times over. The card alone, as card.mjs has it: frames are written with nothing sent, sent at once,
// and the clock runs until the card is done, so a machine that is busy with something else hardly shows.
//   node scripts/perf/card-parts.mjs [--build build] [--tiers high,med] [--screens laptop,phone] [--places field,village,walk,storm,night] [--software]
//   --shots <dir> [--cases 'points 0.67']   no timing: the same moments drawn each way, in motion, as pictures
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { delay, launch, openPlay, serveBuild, settle } from './_page.mjs';
import { SCENES } from './_scenes.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d; }, list = (k, d) => arg(k, d).split(',');
const software = process.argv.includes('--software');
/** Screens people play on: CSS size and pixel ratio. */
const SCREENS = { laptop: [1728, 1117, 2], phone: [956, 440, 3], tablet: [1376, 1032, 2], wide: [2560, 1600, 1] };
const FIELD = { position: [52, 50.02, 88], lookAt: [70, 49, 60] };
/** What is set against the game as it is, or against the thick grass (`from`): `share` of the points shaded, whose grass, and a part of it done over (`times`). */
const thick = { grass: 'thick' }, more = (part) => ({ ...thick, times: { [part]: 2 }, from: thick });
const CASES = {
  'points 0.67': { share: 0.67 }, 'no grass': { grass: 'none' }, 'thick grass': thick, 'thick grass, points 0.67': { ...thick, share: 0.67 },
  'its choosing': more('choose'), 'its marking': more('mark'), 'its drawing': more('draw'), 'its leaves': more('leaves'),
};

/** IN THE PAGE: sets the case, lets the picture settle, and answers with the quickest of `rounds`, ms a frame. */
async function cardFrame({ share = 1, grass = 'plain', times = {}, frames = 3, rounds = 6 }) {
  const { scene, gl } = window.__craftyLookbook.three(), { advance } = scene.__r3f.root.getState(), { queue } = gl.backend.device, { submit } = queue;
  window.__craftyShare = share;
  (window.__craftyPasses ??= new Set())[grass === 'thick' ? 'delete' : 'add']('sward');
  const sward = scene.getObjectByName('sward')?.userData.sward, usual = { ...sward?.times };
  Object.assign(sward?.times ?? {}, times);
  let best = Infinity, clock = window.__clock ?? performance.now();
  const step = () => { gl._nodes.nodeFrame.update(); advance(clock += 1000 / 60); }, none = [];
  window.__pp.hold();
  try {
    for (let i = 0; i < 14; i++) {
      step();
      if (grass === 'none') scene.traverse((o) => { if (/^(grass-|sward$)/.test(o.name) && o.layers.mask) { const { mask } = o.layers; none.push(() => { o.layers.mask = mask; }); o.layers.mask = 0; } });
      await queue.onSubmittedWorkDone();
    }
    for (let k = 0; k < rounds; k++) {
      const held = [];
      queue.submit = (l) => { held.push(...l); };
      try { for (let i = 0; i < frames; i++) step(); } finally { queue.submit = submit; }
      const from = performance.now();
      submit.call(queue, held);
      await queue.onSubmittedWorkDone();
      if (held.length < frames * 2) throw new Error('no frame was written');
      best = Math.min(best, (performance.now() - from) / frames);
      await new Promise((done) => { setTimeout(done, 20); });
    }
    return best;
  } finally { window.__clock = clock; Object.assign(sward?.times ?? {}, usual); for (const f of none) f(); window.__pp.go(); }
}
/** IN THE PAGE: the game goes on by hand for `frames`, drawn this way, and the last one is the answer, a PNG. */
async function shot({ share = 1, grass = 'plain', frames = 24 }) {
  const { scene, gl } = window.__craftyLookbook.three(), { advance } = scene.__r3f.root.getState(), { queue } = gl.backend.device;
  window.__craftyShare = share;
  (window.__craftyPasses ??= new Set())[grass === 'thick' ? 'delete' : 'add']('sward');
  let clock = window.__clock ?? performance.now(), url = '';
  window.__pp.hold();
  try {
    for (let i = 0; i < frames; i++) {
      gl._nodes.nodeFrame.update(); advance(clock += 1000 / 60);
      if (i === frames - 1) url = gl.domElement.toDataURL('image/png'); // before the browser takes the frame away
      await queue.onSubmittedWorkDone();
    }
    return url;
  } finally { window.__clock = clock; window.__pp.go(); }
}
const middle = (a) => a.toSorted((x, y) => x - y)[a.length >> 1];

const shots = arg('--shots', ''), only = arg('--cases', ''), cases = Object.entries(CASES).filter(([name]) => !only || only.split(',').includes(name));
if (shots) mkdirSync(shots, { recursive: true });
const server = await serveBuild(resolve(arg('--build', join(import.meta.dirname, '../../build'))));
let browser;
try {
  browser = await launch({ custom: software ? (await import('../visual/local-eyes.mjs')).localChromium() : null });
  for (const screen of list('--screens', 'laptop,phone')) for (const tier of list('--tiers', 'high,med')) {
    const [width, height, dpr] = SCREENS[screen], p = await openPlay(browser, server.url, { viewport: { width, height }, dpr, tier, search: '&grass=thick' });
    for (const place of list('--places', 'field,night')) {
      if (place === 'field') { await p.page.evaluate((at) => { window.__craftyLookbook.setCycle(0.2); window.__craftyLookbook.pose(at); }, FIELD); await delay(4000); await settle(p, 30000); } else { await p.page.evaluate(() => window.__craftyLookbook.clear()); await SCENES[place].enter(p); }
      if (shots) {
        for (const [name, how] of [['as it is', {}], ...cases]) {
          await SCENES[place]?.act?.(p);
          const url = await p.page.evaluate(shot, how);
          writeFileSync(join(shots, `${screen}-${tier}-${place}-${name.replace(/[ ,]+/g, '-')}.png`), Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'));
        }
        if (place !== 'field') await SCENES[place].leave?.(p);
        continue;
      }
      const got = {}, whole = [];
      for (let round = 0; round < 3; round++) for (const [name, how] of cases) {
        const was = await p.page.evaluate(cardFrame, how.from ?? {}), now = await p.page.evaluate(cardFrame, how);
        if (!how.from) whole.push(was);
        (got[name] ??= []).push(now - was);
      }
      const canvas = await p.page.evaluate(() => { const { gl } = window.__craftyLookbook.three(); return `${gl.domElement.width}x${gl.domElement.height}`; });
      console.log('PARTS', JSON.stringify({ screen, canvas, tier, place, frame: +middle(whole).toFixed(2), ...Object.fromEntries(Object.entries(got).map(([k, v]) => [k, +middle(v).toFixed(2)])) }));
      if (place !== 'field') await SCENES[place].leave?.(p);
    }
    if (p.errors.length) console.log('errors', JSON.stringify(p.errors));
    await p.context.close();
  }
} finally { await browser?.close(); server.close(); }
process.exit(0);
