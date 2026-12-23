#!/usr/bin/env node
// session.mjs: twenty minutes of play with nobody at the keys (speed.yml, once a day): does the game stay as fast and as light as
// it began? It plays in rounds of five half minutes, each round the same: a walk out over the land and on, a crowd at
// midnight, a fight with the storm, and the village again, at the frame cap players have. After each half minute it reads the
// frames, how busy the page's main thread and the card's process were, what they hold in memory after a collection, and how many
// geometries and textures three keeps. The late rounds against the early ones say what grew (_speed.mjs drift).
//
//   npm run build && node scripts/perf/session.mjs [--minutes 20] [--sample 30] [--tier high] [--size 1280x800] [--build <dir>]
//        [--allow-software | --undrawn] [--chromium <path>]
//
// Exit 0 whatever it found: the last lines say it. Exit 3: it could not play.
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CouldNotMeasure, cardOf, clocks, delay, launch, openPlay, serveBuild, watch } from './_page.mjs';
import { SCENES } from './_scenes.mjs';
import { drawnFrames, summarizeFrames } from './_playPerf.mjs';
import { drift } from './_speed.mjs';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d; };
const UNDRAWN = process.argv.includes('--undrawn'), SOFTWARE = UNDRAWN || process.argv.includes('--allow-software');
const SAMPLE_S = Number(arg('--sample', '30')), TIER = arg('--tier', 'high');
const [width, height] = arg('--size', '1280x800').split('x').map(Number);
const LEGS = ['walk', 'walk on', 'night', 'fight', 'village'];
const ROUNDS = Math.max(3, Math.round((Number(arg('--minutes', '20')) * 60) / (SAMPLE_S * LEGS.length)));
/** What may rise from the early rounds to the late ones before it is said: by this share, and by at least this much. */
const RISE = {
  frameP50: { by: 1.1, least: 1 }, frameP95: { by: 1.25, least: 4 }, mainMsPerS: { by: 1.15, least: 25 }, cardMsPerS: { by: 1.15, least: 25 },
  heapMB: { by: 1.1, least: 10 }, cardMB: { by: 1.1, least: 30 }, geometries: { by: 1.1, least: 20 }, textures: { by: 1.1, least: 5 }, objects: { by: 1.1, least: 100 },
};

const out = (cmd, args) => { const r = spawnSync(cmd, args, { encoding: 'utf8', timeout: 15000 }); return r.status === 0 ? r.stdout : null; };
/** What a process holds, in MB: on a Mac its footprint, which counts what it keeps on the card, else what is resident. */
function heldBy(pid) {
  const f = process.platform === 'darwin' && /phys_footprint:\s*([\d.]+)\s*(KB|MB|GB)/.exec(out('sudo', ['-n', 'footprint', '-p', String(pid)]) ?? '');
  if (f) return Math.round(Number(f[1]) * { KB: 1 / 1024, MB: 1, GB: 1024 }[f[2]]);
  const kb = Number(out('ps', ['-o', 'rss=', '-p', String(pid)]));
  return kb ? Math.round(kb / 1024) : null;
}
/** Power and heat, where the machine says: a virtual Mac may not. */
function power(when) {
  if (process.platform !== 'darwin') { console.log(`power  ${when}: not a Mac, so not read`); return; }
  const said = `${out('sudo', ['-n', 'powermetrics', '--samplers', 'cpu_power,gpu_power,thermal', '-i', '1000', '-n', '1']) ?? ''}\n${out('pmset', ['-g', 'therm']) ?? ''}`;
  const lines = said.split('\n').map((l) => l.trim()).filter((l) => /^(CPU|GPU|ANE|Combined) Power|^GPU (HW active|idle)|pressure level|_Limit|_Speed|thermal warning|performance warning/i.test(l));
  console.log(lines.length ? lines.map((l) => `power  ${when}: ${l}`).join('\n') : `power  ${when}: this machine does not say (powermetrics and pmset gave no reading)`);
}

/** Walk on, and turn aside when something is in the way. */
async function stroll(p, until) {
  const at = () => p.page.evaluate(() => { const t = window.useGameStore.getState().playerRigidBodyRef.current.translation(); return [t.x, t.z]; });
  let [x, z] = await at(), heading = 120, far = 0;
  while (Date.now() < until()) {
    await delay(1500);
    const [nx, nz] = await at(), d = Math.hypot(nx - x, nz - z);
    far += d; [x, z] = [nx, nz];
    if (d < 1.5) { heading = (heading + 70) % 360; await p.page.evaluate((h) => window.__craftyLookbook.look({ heading: h, pitch: 0 }), heading); await p.page.keyboard.press('Space'); }
  }
  return Math.round(far);
}

async function main() {
  const host = await serveBuild(resolve(arg('--build', join(APP, 'build'))));
  let browser = null;
  const samples = [];
  try {
    browser = await launch({ custom: arg('--chromium', null), free: false });
    const gpu = await cardOf(browser, host.url, { software: SOFTWARE });
    const p = await openPlay(browser, host.url, { tier: TIER, viewport: { width, height }, clocks: true, cap: 60, undrawn: UNDRAWN });
    p.page.on('crash', () => { console.log('session: THE PAGE CRASHED'); process.exit(3); });
    console.log(`session  ${TIER} ${width}x${height}, ${ROUNDS} rounds of ${LEGS.length} x ${SAMPLE_S} s, ${JSON.stringify(gpu)}`);
    power('at the start');
    const began = Date.now();
    /** Half a minute of `leg`, read; `act` is what the player does in it. */
    const sample = async (cycle, leg, act = null) => {
      let ends = Date.now() + SAMPLE_S * 1000;
      const did = act?.(() => ends);
      const a = await clocks(p), w = await watch(p, SAMPLE_S), b = await clocks(p);
      ends = 0;
      const walked = await did, per = (k) => Math.round(((b[k] - a[k]) / (b.at - a.at)) * 1e6), s = summarizeFrames(drawnFrames(w.frames));
      const held = await p.page.evaluate(() => {
        globalThis.gc?.();
        const { gl, scene } = window.__craftyLookbook.three() ?? {}, m = gl?.info?.memory ?? {};
        let objects = 0;
        scene?.traverse(() => { objects += 1; });
        return { heapMB: Math.round((performance.memory?.usedJSHeapSize ?? 0) / 1048576), geometries: m.geometries ?? null, textures: m.textures ?? null, objects };
      });
      const card = (await p.system.send('SystemInfo.getProcessInfo')).processInfo.find((i) => i.type === 'GPU');
      const row = { cycle, leg, at: Math.round((Date.now() - began) / 1000), fps: s.fps, frameP50: s.frameMs.p50, frameP95: s.frameMs.p95, worst: s.frameMs.max, mainMsPerS: per('main'), cardMsPerS: per('card'), cardMB: card ? heldBy(card.id) : null, ...held, ...(typeof walked === 'number' ? { walked } : {}) };
      samples.push(row);
      const { cycle: _c, leg: _l, at, ...rest } = row;
      console.log(`sample ${String(at).padStart(5)} s  round ${cycle + 1} ${leg.padEnd(8)} ${JSON.stringify(rest)}`);
    };
    const fight = async (until) => { while (Date.now() < until()) await SCENES.storm.act(p); };
    for (let cycle = 0; cycle < ROUNDS; cycle++) {
      await SCENES.walk.enter(p);
      await p.page.evaluate(() => window.__craftyLookbook.look({ heading: 120, pitch: 0 }));
      await sample(cycle, 'walk', (until) => stroll(p, until));
      await sample(cycle, 'walk on', (until) => stroll(p, until));
      await SCENES.walk.leave(p);
      await SCENES.night.enter(p);
      await sample(cycle, 'night');
      await SCENES.night.leave(p);
      await SCENES.storm.enter(p);
      await sample(cycle, 'fight', fight);
      await SCENES.storm.leave(p);
      await SCENES.village.enter(p);
      await sample(cycle, 'village');
      await SCENES.village.leave(p);
      if (cycle === ROUNDS >> 1) power('halfway');
    }
    power('at the end');
    if (p.errors.length) console.log(`errors ${p.errors.length}: ${JSON.stringify([...new Set(p.errors)].slice(0, 5))}`);
    const rows = drift(samples, RISE);
    console.log(`\nfrom the early rounds to the late ones (the first left out)`);
    for (const r of rows) console.log(`${r.key.padEnd(11)} ${String(r.from).padStart(8)} > ${String(r.to).padStart(8)}${r.rose ? '   ROSE' : ''}`);
    const rose = rows.filter((r) => r.rose).map((r) => `${r.key} ${r.from} to ${r.to}`);
    console.log(`session: ${rose.length ? `it does not hold: ${rose.join(', ')}` : 'nothing grew and nothing slowed'} over ${Math.round((Date.now() - began) / 60000)} minutes`);
  } finally {
    await Promise.race([browser?.close().catch(() => {}), delay(8000)]);
    host.close();
  }
}

main().then(() => process.exit(0), (e) => { console.error(e instanceof CouldNotMeasure ? `session: COULD NOT PLAY: ${e.message}` : e); process.exit(e instanceof CouldNotMeasure ? 3 : 2); });
