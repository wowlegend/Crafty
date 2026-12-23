#!/usr/bin/env node
// split.mjs — where a frame goes: its script and the graphics card's work, part by part, in the scenes the game is timed in
// (_scenes.mjs). `CRAFTY_READABLE=1 npm run build && node scripts/perf/split.mjs [--build <dir>] [--scenes walk,village,night]
// [--tier high] [--size 1280x800] [--parts '<name>=<pattern>;…'] [--tree] [--software]`
import { join, resolve } from 'node:path';
import { delay, launch, openPlay, serveBuild } from './_page.mjs';
import { SCENES } from './_scenes.mjs';
import { noteCommands, splitter } from './_split.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; }, has = (k) => process.argv.includes(k);
const software = has('--software'), [width, height] = arg('--size', '1280x800').split('x').map(Number);
const PARTS = arg('--parts', '') ? Object.fromEntries(arg('--parts', '').split(';').map((p) => p.split('='))) : {
  land: '^land$', 'far land and trees': '^far-', grass: '^(grass-|meadow|sward)', trees: '^forest', 'small plants and stones': '^cover', village: '^(village-|surface-)', landmarks: '^landmark-', ship: '^ship$', 'everyone who walks': 'skinned', hero: '^fight-hero', water: '^water', 'great ring': '^mission-rift', everything: '.',
};
const f2 = (v) => v.toFixed(2);

const server = await serveBuild(resolve(arg('--build', join(import.meta.dirname, '../../build'))));
let browser;
try {
  browser = await launch({ custom: software ? (await import('../visual/local-eyes.mjs')).localChromium() : null });
  const p = await openPlay(browser, server.url, { viewport: { width, height }, dpr: 1, tier: arg('--tier', 'high'), before: noteCommands });
  await p.page.evaluate(splitter);
  const [frames, rounds, turns] = software ? [1, 1, 1] : [4, 5, 5];
  for (const name of arg('--scenes', 'walk,village,night').split(',')) {
    const it = SCENES[name];
    await it.enter(p);
    await delay((it.warm ?? 1) * 1000);
    await p.page.evaluate(() => { window.__pp.hold(); });
    if (has('--tree')) console.log(`TREE ${name}\n   ${(await p.page.evaluate(() => window.__split.tree(3))).join('\n   ')}`);
    await p.page.evaluate((n) => { window.__split.plain(n); }, software ? 5 : 60);
    const s = await p.page.evaluate((n) => ({ plain: window.__split.plain(n), ...window.__split.script(n) }), software ? 20 : 240);
    console.log(`SCRIPT ${name}: ${f2(s.plain)} ms a frame (${f2(s.all)} with the clocks in)\n   ${s.rows.filter((r) => r[1] >= 0.01).slice(0, 70).map(([what, ms, n]) => `${f2(ms)}  ${n.toFixed(1)}x  ${what}`).join('\n   ')}`);
    const c = await p.page.evaluate(async ([a, b]) => ({ all: await window.__split.card(a, b), rows: await window.__split.passes(a, b) }), [frames, rounds]);
    console.log(`CARD ${name}: ${f2(c.all)} ms a frame, ${f2(c.rows.reduce((a, r) => a + r[1], 0))} by its passes\n   ${c.rows.slice(0, 40).map(([what, ms, draws]) => `${f2(ms)}  ${draws.toFixed(0)} draws  ${what}`).join('\n   ')}`);
    for (const [part, like] of Object.entries(PARTS)) {
      const r = await p.page.evaluate((a) => window.__split.part(...a), [like, turns, frames, Math.min(3, rounds)]);
      console.log(`PART ${name} ${part}: card ${f2(r.card)} script ${f2(r.script)}`);
    }
    await p.page.evaluate(() => { window.__pp.go(); });
    await it.leave(p);
    await delay(500);
  }
  if (p.errors.length) console.log('ERRORS', JSON.stringify(p.errors.slice(0, 5)));
} finally { await browser?.close(); server.close(); }
process.exit(0);
