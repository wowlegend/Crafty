#!/usr/bin/env node
/**
 * playtest.mjs: play Crafty many times over, fast. The real game (the dev build, nothing drawn) runs on a stepped clock
 * (_steppedClock.js) under a bot with a person's limits (_bot.js), so a fight takes a second and a whole night about
 * twenty, and a change to how fights feel is judged on dozens of runs instead of one.
 *
 *   node scripts/play/playtest.mjs duel  --group zombie+zombie+skeleton --skill steady --runs 12
 *   node scripts/play/playtest.mjs night --n 1 --level 2 --skill new,steady,skilled --runs 4
 *   node scripts/play/playtest.mjs night --n 9 --level 14 --weapon "Diamond Sword" --dark 10      (a step of the dark the player picks)
 *   node scripts/play/playtest.mjs night --n 1 --nights 5 --level 4 --runs 4      (night after night, each from full health)
 *   node scripts/play/playtest.mjs opening --runs 4
 *   node scripts/play/playtest.mjs dragon --level 6 --weapon "Iron Sword" --tier 0 --skill steady --runs 6
 *   node scripts/play/playtest.mjs rift --level 3 --from 1 --skill new,steady --runs 4
 *   node scripts/play/playtest.mjs great --who giant|warden|gloam --level 7 --zone 1 --skill new,steady,skilled --runs 6
 *   node scripts/play/playtest.mjs shrine --level 6 --zone 1 --runs 6
 *   node scripts/play/playtest.mjs burst --level 7      (every spell, then a full heavy: the most one moment can do)
 *   node scripts/play/playtest.mjs lord --query '&lords=1' --natures stone,twice --body geodolith --n 5 --level 6   (_lordScene.js)
 *   options: --pages 3 (browsers side by side)  --step 33 (ms of game time a step)  --level N --weapon "Iron Sword"
 *            --form fire|ice|lightning|arcane (a duel fought as that beast)
 *            --family steel|weave|pull|wild|many|none (a duel in that family's runes, one in every open place; none: spells
 *            and blade alone)  --ember 0 (how full the fire is at the start: 80 unless said, and 100 awakens)
 *            --wear steel-blow,steel-heavy,weave-spell,weave-dodge (a duel in just these runes and the bond they wake, `ash` or another
 *            with a price among them; with `apart` among them the bond sleeps; several to compare, with / between)
 *            --as-night 8 (a duel's monsters as tough and as fierce as that night's are for this player)  --as-day 1 (as a roaming pack is)
 *            --still 1 (the player only stands there)
 *            --boons '{"frost":3,"winter":2}' (the Rift's powers held as --from begins: play one build's later waves)
 *            --bot '{"cast":0}' (change the skill's numbers: _bot.js SKILLS)  --seconds N  --json out.json
 *            --relic "Glass Fang"  --fell 3 (how often this one has beaten the player already)
 *            --query '&fight' (the game behind a flag)  --url http://... (a server already up)  --quiet (the medians only)
 *
 * It prints one line a run and the medians, and exits 1 when the page threw. A run replays closely from its seed, not to
 * the frame. The numbers say what a player of that skill met. The bot knows where everything is and never stops to look
 * or read, so its times are the least a player needs; whether it was fun is still for eyes and hands. Run it from
 * frontend/, and restart a server you left up after editing _bot.js or _scenes.js (hot reload would load them twice).
 */
import { chromium } from '@playwright/test';
import { existsSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { installSteppedClock } from './_steppedClock.js';
import { serveVite } from '../visual/_serve.mjs';
import { noPicture } from '../../tests/_support/noPicture.js';
import { softCard, takeSoftCard } from '../../tests/_support/softCard.js';

const arg = (k, d = null) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };

let pageErrors = 0;

async function openGame(browser, url, { seed = 1, fresh = false } = {}) {
  const page = await (await browser.newContext({ viewport: { width: 320, height: 200 } })).newPage();
  page.on('pageerror', (e) => { pageErrors += 1; console.error(`  page error: ${e.message.slice(0, 200)}`); });
  await page.addInitScript(takeSoftCard);
  await page.addInitScript(noPicture);
  await page.addInitScript(installSteppedClock);
  await page.addInitScript((f) => {
    window.__e2eLean = 'blind';
    if (!f) localStorage.setItem('crafty_onboarded', '1');
  }, fresh);
  await page.goto(`${url}/?seed=${seed}${arg('query', '')}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => ((s) => !!s?.isSpawnChunkLoaded && s.worldDrawn !== false)(window.useGameStore?.getState()) && window.__craftyTest?.ready?.(), null, { timeout: 90000, polling: 200 });
  await page.evaluate(() => window.__craftyTest.call('setQualityTier', 'low'));
  // The play clock starts here: the ground under the spawn, then the player standing on it.
  await page.waitForFunction(() => {
    window.__craftyTest.call('forcePlay');
    const b = window.useGameStore.getState().playerRigidBodyRef?.current?.translation();
    return b && b.y < 100 && b.y > 20;
  }, null, { timeout: 60000, polling: 200 });
  await page.evaluate(() => { window.__clock.take(); });
  return page;
}

/** A page that wedged would hold the run for ever: Playwright's evaluate has no time limit of its own. */
const within = (ms, work) => {
  let t;
  return Promise.race([work, new Promise((_r, no) => { t = setTimeout(() => no(new Error(`no answer from the page in ${ms / 1000} s`)), ms); })]).finally(() => clearTimeout(t));
};

const median = (xs) => { const s = xs.filter((x) => typeof x === 'number').sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; };

async function main() {
  const scene = process.argv[2];
  if (!['duel', 'night', 'opening', 'dragon', 'rift', 'great', 'shrine', 'burst', 'lord'].includes(scene)) { console.error('playtest.mjs duel|night|opening|dragon|rift|great|shrine|burst|lord [options]: see the top of the file'); process.exit(2); }
  const runs = Number(arg('runs', 4));
  const skills = arg('skill', 'steady').split(',');
  const opts = { stepMs: Number(arg('step', 33)), level: Number(arg('level', 1)), weapon: arg('weapon') ?? undefined, n: Number(arg('n', 1)) };
  if (arg('nights')) opts.nights = Number(arg('nights'));
  if (arg('from')) opts.from = Number(arg('from'));
  if (arg('tier')) opts.tier = Number(arg('tier'));
  if (arg('form')) opts.form = arg('form');
  if (arg('family')) opts.family = arg('family');
  if (arg('ember')) opts.ember = Number(arg('ember'));
  if (arg('as-night')) opts.asNight = Number(arg('as-night'));
  if (arg('as-day')) opts.asDay = true;
  if (arg('still')) opts.still = true;
  for (const k of ['who', 'relic', 'heart']) if (arg(k)) opts[k] = arg(k);
  for (const k of ['zone', 'fell', 'dark', 'plus']) if (arg(k)) opts[k] = Number(arg(k));
  if (arg('natures')) opts.natures = arg('natures').split(',');
  if (arg('body')) opts.form = arg('body');
  if (arg('group')) opts.group = arg('group').split('+');
  if (arg('boons')) opts.boons = JSON.parse(arg('boons'));
  if (arg('bot')) opts.tune = JSON.parse(arg('bot'));
  if (arg('seconds')) opts.seconds = Number(arg('seconds'));
  let url = arg('url');
  let server = null;
  if (!url) { server = serveVite(Number(arg('port', 4391))); await server.waitReady(); url = server.url; }
  // Where Playwright has no browser of its own (a cloud session), the one scripts/visual/local-eyes.mjs unpacked.
  const eyes = process.env.CRAFTY_CHROMIUM || join(homedir(), '.cache/crafty-eyes/158.0.1/chromium');
  const launch = softCard(!existsSync(chromium.executablePath()) && existsSync(eyes) ? { executablePath: eyes } : {});
  const browsers = [];
  const out = [];
  let code = 0;
  try {
    // A duel puts the player back as it found them, so each page fights a batch. A night or an opening gets its own page.
    const batch = ['duel', 'great', 'shrine', 'burst'].includes(scene) ? Number(arg('batch', 24)) : 1;
    const wears = arg('wear')?.split('/') ?? [null];
    const jobs = wears.flatMap((wear) => skills.flatMap((skill) => Array.from({ length: Math.ceil(runs / batch) }, (_, i) => ({
      skill, wear, seeds: Array.from({ length: Math.min(batch, runs - i * batch) }, (_x, j) => i * batch + j + 1) }))));
    const worker = async () => {
      const browser = await chromium.launch(launch);
      browsers.push(browser);
      let page = null;
      while (jobs.length) {
        const job = jobs.shift();
        const t0 = Date.now();
        page ??= await openGame(browser, url, { seed: job.seeds[0], fresh: scene === 'opening' });
        for (const seed of job.seeds) {
          const r = await within(300000, page.evaluate(async ([url, s, o]) => (await import(url)).SCENES[s](o), [scene === 'lord' ? '/scripts/play/_lordScene.js' : '/scripts/play/_scenes.js', scene, { ...opts, skill: job.skill, wear: job.wear?.split(',') ?? null, seed }]));
          out.push({ skill: [job.wear, job.skill].filter(Boolean).join(' '), seed, ...r });
          if (!process.argv.includes('--quiet')) console.log(`${job.skill} #${seed} (${((Date.now() - t0) / 1000).toFixed(0)}s) ${JSON.stringify(r)}`);
        }
        if (scene === 'duel') continue; // which puts the player back as it found them
        await page.context().close();
        page = null;
      }
    };
    await Promise.all(Array.from({ length: Math.min(Number(arg('pages', 3)), jobs.length) }, worker));
    for (const skill of new Set(out.map((r) => r.skill))) {
      const rs = out.filter((r) => r.skill === skill);
      const keys = Object.keys(rs[0] ?? {}).filter((k) => typeof rs[0][k] === 'number' && k !== 'seed');
      console.log(`MEDIAN ${skill} (${rs.length}): ${keys.map((k) => `${k} ${median(rs.map((r) => r[k]))}`).join('  ')}`);
      const names = [...new Set(rs.flatMap((r) => (r.beats ?? []).map((b) => b.name)))];
      const at = (name) => rs.map((r) => r.beats.find((b) => b.name === name)?.t).filter((t) => t != null);
      if (names.length) console.log(`  BEATS ${names.map((n) => `${n} ${median(at(n))}s${at(n).length < rs.length ? ` (${at(n).length}/${rs.length})` : ''}`).join('  ')}`);
    }
    if (arg('json')) writeFileSync(arg('json'), JSON.stringify(out, null, 1));
  } catch (e) { console.error(e); code = 1; } finally {
    await Promise.all(browsers.map((b) => b.close().catch(() => {})));
    await server?.shutdown();
  }
  process.exit(code || (pageErrors ? 1 : 0));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
