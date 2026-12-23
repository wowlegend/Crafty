#!/usr/bin/env node
// split.mjs — where a frame goes: its script and the graphics card's work, part by part, in the scenes the game is timed in
// (_scenes.mjs). `CRAFTY_READABLE=1 npm run build && node scripts/perf/split.mjs [--build <dir>] [--scenes walk,village,night]
// [--tier high] [--size 1280x800] [--parts '<name>=<pattern>;…'] [--tree] [--no-card] [--software]`
import { join, resolve } from 'node:path';
import { delay, launch, openPlay, serveBuild } from './_page.mjs';
import { SCENES } from './_scenes.mjs';
import { hotFunctions } from './_playPerf.mjs';
import { noteCommands, splitter } from './_split.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; }, has = (k) => process.argv.includes(k);
const software = has('--software'), [width, height] = arg('--size', '1280x800').split('x').map(Number);
const PARTS = arg('--parts', '') ? Object.fromEntries(arg('--parts', '').split(';').map((p) => p.split('='))) : {
  land: '^land$', 'far land and trees': '^far-', grass: '^(grass-|meadow|sward)', trees: '^forest', 'small plants and stones': '^cover', village: '^(village-|surface-)', landmarks: '^landmark-', ship: '^ship$', 'everyone who walks': 'skinned', hero: '^fight-hero', water: '^water', 'great ring': '^mission-rift', everything: '.',
};
const f2 = (v) => v.toFixed(2);

/** The page's main thread as the game plays: what a frame takes there by the browser's own count, and what the functions of
 *  the browser itself take of it, which no clock inside the page can see. */
async function played(p, seconds) {
  const read = async () => ({ ...Object.fromEntries((await p.cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value])), n: await p.page.evaluate(() => window.__splitFrames) });
  await p.cdp.send('Performance.enable');
  await p.cdp.send('Profiler.enable');
  await p.cdp.send('Profiler.setSamplingInterval', { interval: 250 });
  await p.page.evaluate(() => { window.__splitFrames = 0; const { root } = window.__craftyLookbook.three().scene.__r3f, sub = root.getState().internal.subscribers; sub.push({ ref: { current: () => { window.__splitFrames += 1; } }, priority: 0, store: root }); });
  const a = await read();
  await p.cdp.send('Profiler.start');
  await delay(seconds * 1000);
  const b = await read(), { profile } = await p.cdp.send('Profiler.stop');
  const n = b.n - a.n, per = (k) => f2((b[k] - a[k]) * 1000 / n), hot = hotFunctions(profile, 60);
  return `${n} frames, ${f2((b.Timestamp - a.Timestamp) * 1000 / n)} ms each; the main thread's ${per('TaskDuration')} ms: script ${per('ScriptDuration')}, styles ${per('RecalcStyleDuration')}, layout ${per('LayoutDuration')}\n   ${hot.map((h) => `${f2(h.ms / n)}  ${h.name} ${h.at}`).join('\n   ')}`;
}

const server = await serveBuild(resolve(arg('--build', join(import.meta.dirname, '../../build'))));
let browser;
try {
  browser = await launch({ custom: software ? (await import('../visual/local-eyes.mjs')).localChromium() : null });
  const p = await openPlay(browser, server.url, { viewport: { width, height }, dpr: 1, tier: arg('--tier', 'high'), before: noteCommands });
  await p.page.evaluate(splitter);
  const [frames, rounds, turns] = software ? [1, 1, has('--no-card') ? 5 : 1] : [4, 5, 5];
  for (const name of arg('--scenes', 'walk,village,night').split(',')) {
    const it = SCENES[name];
    await it.enter(p);
    await delay((it.warm ?? 1) * 1000);
    if (!software) console.log(`PLAYED ${name}: ${await played(p, 6)}`);
    await p.page.evaluate(() => { window.__pp.hold(); });
    if (has('--tree')) console.log(`TREE ${name}\n   ${(await p.page.evaluate(() => window.__split.tree(3))).join('\n   ')}`);
    await p.page.evaluate((n) => { window.__split.plain(n); }, software && !has('--no-card') ? 5 : 90);
    const s = await p.page.evaluate((n) => ({ plain: window.__split.plain(n), ...window.__split.script(n) }), software && !has('--no-card') ? 20 : 240);
    console.log(`SCRIPT ${name}: ${f2(s.plain)} ms a frame (${f2(s.all)} with the clocks in)\n   ${s.rows.filter((r) => r[1] >= 0.01).slice(0, 70).map(([what, ms, n]) => `${f2(ms)}  ${n.toFixed(1)}x  ${what}`).join('\n   ')}`);
    const d = await p.page.evaluate((n) => window.__split.draws(n), software ? 20 : 120);
    console.log(`DRAWS ${name}: ${f2(d.reduce((a, r) => a + r[1], 0))} ms of script in ${d.reduce((a, r) => a + r[2], 0).toFixed(0)} draws\n   ${d.slice(0, 60).map(([what, ms, n]) => `${f2(ms)}  ${n.toFixed(1)}x  ${what}`).join('\n   ')}`);
    if (!has('--no-card')) {
    const c = await p.page.evaluate(async ([a, b]) => ({ all: await window.__split.card(a, b), handing: window.__split.handing() / a, rows: await window.__split.passes(a, b) }), [frames, rounds]);
    console.log(`CARD ${name}: ${f2(c.all)} ms a frame (handing it over ${f2(c.handing)} ms of script), ${f2(c.rows.reduce((a, r) => a + r[1], 0))} by its passes\n   ${c.rows.slice(0, 40).map(([what, ms, draws]) => `${f2(ms)}  ${draws.toFixed(0)} draws  ${what}`).join('\n   ')}`);
    }
    for (const [part, like] of Object.entries(PARTS)) {
      const r = await p.page.evaluate((a) => window.__split.part(...a), [like, turns, has('--no-card') ? 0 : frames, Math.min(3, rounds)]);
      console.log(`PART ${name} ${part}: card ${f2(r.card)} script ${f2(r.script)}`);
    }
    if (has('--bodies')) for (const px of [30, 60, 120, 230, 1e9, 30, 60, 120, 230, 1e9]) console.log(`BODIES ${name} near above ${px} px: card ${f2(await p.page.evaluate((a) => { window.__crowdNear = a[0]; return window.__split.card(a[1], 6); }, [px, frames]))}`);
    await p.page.evaluate(() => { window.__pp.go(); });
    await it.leave(p);
    await delay(500);
  }
  if (p.errors.length) console.log('ERRORS', JSON.stringify(p.errors.slice(0, 5)));
} finally { await browser?.close(); server.close(); }
process.exit(0);
