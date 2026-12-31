#!/usr/bin/env node
// speed.mjs: did this landing make the game slower? (speed.yml, on a Mac runner, after a landing that touches what is drawn.)
//
// It builds this commit and the last good one, opens both in one browser and lets them take turns of a few seconds in each
// scene of _scenes.mjs, the other one standing still: _speed.mjs says why, and when a scene counts as slower. A scene that
// fails is timed twice more in fresh pages before it is believed. Then it looks for the landing by halves while there is time.
//
//   READ IT   the job's log: two lines a scene, a table at the end. The `speed` status on the commit is the answer in one line.
//             `git fetch origin refs/speed/last && git show FETCH_HEAD:speed.json` has the last good commit, every number of the
//             last run and what is still slower; `git log --format=%s FETCH_HEAD` is every run so far.
//   A slowdown that is meant: `gh workflow run speed.yml -f accept=true`. From then on the new speed is what counts.
//
//   node scripts/perf/speed.mjs [--accept] [--self]                    in the workflow. --self: this build against itself, the noise
//   node scripts/perf/speed.mjs --find <good>..<slow> --tiers med --scenes walk    which landing between the two made that scene slower;
//        on the Mac: push a commit to a branch (cloud/, mac/) that touches this folder and says [find <good>..<slow> walk med]
//   node scripts/perf/speed.mjs --was <build> --now <build>            two builds that are already there; tells nobody
//        [--tiers high,med] [--scenes walk,night] [--pairs 4] [--seconds 2.5] [--size 1280x800] [--no-card] [--large 2560x1600,3840x2400] [--allow-software] [--chromium <path>]
//   node scripts/perf/speed.mjs --self --hold                          the story's world against one where the night is held (?hold), in this build
//   On a machine with no card, --undrawn: nothing is sent to be drawn, and the page's own work is what is compared.
//
// On main it writes refs/speed/last; on any other branch refs/speed/try, set against the main that is merged into it.
import { spawnSync } from 'node:child_process';
import { existsSync, symlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';
import os from 'node:os';
import { git, setStatus, sh, tryGit, sleep } from '../ci/_gh.mjs';
import { today } from '../dev/names.mjs';
import { CouldNotMeasure, cardOf, census, clocks, delay, launch, openPlay, serveBuild, watch } from './_page.mjs';
import { SCENES } from './_scenes.mjs';
import { drawnFrames, summarizeFrames } from './_playPerf.mjs';
import { DRAWN, SLOWER, compare, fails, marginOf, middle, nameOf, narrow, sortFindings, turns, verdict, words } from './_speed.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d; };
const has = (k) => process.argv.includes(k);
const asked = /\[find (\S+\.\.\S+) (\w+) (\w+)\]/.exec(process.env.SAID ?? '');
if (asked) process.argv.push('--find', asked[1], '--scenes', asked[2], '--tiers', asked[3]);
const list = (k, d) => arg(k, d).split(',');
const TIERS = list('--tiers', 'high,med'), WANT = list('--scenes', 'village,walk,storm,night,rift,road');
const SECONDS = Number(arg('--seconds', '2.5')), PAIRS = Number(arg('--pairs', '4'));
const [width, height] = arg('--size', '1280x800').split('x').map(Number);
/** What the address of the new one's page asks for beside the lookbook. */
const NOW_ASKS = has('--hold') ? '&hold' : '';
/** The day whose Lantern Road the `road` scene walks. */
const ROAD = '&road=20816';
const UNDRAWN = has('--undrawn'), SOFTWARE = UNDRAWN || has('--allow-software'), CARD = !UNDRAWN && !has('--no-card');
/** Each page plays this long by itself, twice, before anything is timed: models and shaders go on arriving after the land has. */
const LEAD_S = 3;
/** After a turn begins: the first frames make up for the time that stood still. */
const WARM_MS = 350;
/** So large that the card is what a frame waits for; what the second costs more is the price of its pixels. */
const LARGE = list('--large', '2560x1600,3840x2400').map((s) => { const [w, h] = s.split('x').map(Number); return { width: w, height: h }; });
/** The job has 25 minutes, installing included; a step of the search takes about three. */
const MOST_MS = 21 * 60_000, STEP_MS = 3 * 60_000;
const SIDES = ['was', 'now'];
const began = Date.now();
const log = (s) => console.log(`${String(Math.round((Date.now() - began) / 1000)).padStart(4)} s  ${s}`);
const each = async (ask) => Object.fromEntries(await Promise.all(SIDES.map(async (side) => [side, await ask(side)])));

/** One turn of one page: it alone runs. */
async function turn(p, seconds, { act = null, hz = 0, warm = WARM_MS } = {}) {
  let on = true;
  await p.page.evaluate((n) => { window.__pp.hz = n; window.__pp.go(); }, hz);
  try {
    await delay(warm);
    const acting = (async () => { while (on && act) await act(); })();
    acting.catch(() => {}); // told below, not while the turn is still being timed
    const a = await clocks(p), w = await watch(p, seconds), b = await clocks(p);
    on = false;
    await acting;
    const frames = drawnFrames(w.frames);
    if (!frames.length) throw new CouldNotMeasure('a turn without one frame');
    return { ...w, frames, card: b.card - a.card, page: b.main - a.main, took: (b.at - a.at) / 1000 };
  } finally {
    on = false;
    await p.page.evaluate(() => { window.__pp.hz = 0; window.__pp.hold(); });
  }
}
const running = async (p, ask) => { await p.page.evaluate(() => window.__pp.go()); try { return await ask(); } finally { await p.page.evaluate(() => window.__pp.hold()); } };

/** What a megapixel costs the card, in ms a frame, of each build where it stands: the runner's card has no clock to ask. */
async function pixelPrice(pages) {
  const at = { was: LARGE.map(() => []), now: LARGE.map(() => []) };
  for (const side of turns(2)) {
    const p = pages[side];
    for (const [i, size] of LARGE.entries()) {
      await p.page.setViewportSize(size);
      const t = await turn(p, 1.5, { warm: 900 });
      const [w, h] = await p.page.evaluate(() => { const c = window.__craftyLookbook.three().gl.domElement; return [c.width, c.height]; });
      at[side][i].push({ ms: summarizeFrames(t.frames).frameMs.p50, mpx: (w * h) / 1e6 });
    }
    await p.page.setViewportSize({ width, height });
    await running(p, () => delay(400));
  }
  const price = (side) => { const [a, b] = at[side].map((rows) => ({ ms: middle(rows.map((r) => r.ms)), mpx: rows[0].mpx })); return b.mpx > a.mpx * 1.2 ? +((b.ms - a.ms) / (b.mpx - a.mpx)).toFixed(2) : null; };
  return { was: price('was'), now: price('now') };
}

/** Both builds through these scenes at one tier: { [scene]: { slices, was, now } or { missing: { side: why } } }. `threw` takes what only the new one's
 *  page threw: a page that throws in a frame leaves the rest of it undrawn, and is quick. */
async function timeTier(hosts, tier, scenes, { first = 'was', whole = true, gpu = null, threw = new Set() } = {}) {
  const out = {};
  const browser = await launch({ custom: arg('--chromium', null) });
  try {
    if (gpu) gpu.name ??= await cardOf(browser, hosts.now.url, { software: SOFTWARE });
    const pages = await each((side) => openPlay(browser, hosts[side].url, { tier, viewport: { width, height }, clocks: true, undrawn: UNDRAWN, search: ROAD + (side === 'now' ? NOW_ASKS : '') }));
    if (NOW_ASKS && !(await pages.now.page.evaluate(() => !!window.useGameStore.getState().vigil))) throw new Error('the night is not held on the page that asked for it');
    for (const side of [...SIDES, ...SIDES]) await turn(pages[side], LEAD_S);
    log(`${tier}: both builds are in play`);
    for (const name of scenes) {
      const it = SCENES[name], missing = {};
      const made = await each(async (side) => { try { return await running(pages[side], () => it.enter(pages[side])); } catch (e) { missing[side] = String(e.message).split('\n')[0].slice(0, 160); return null; } });
      const r = out[name] = Object.keys(missing).length ? { missing } : { slices: [], made };
      if (!r.missing) try {
        const taken = { was: [], now: [] };
        for (const side of SIDES) await turn(pages[side], it.warm ?? 1); // what the scene draws for the first time is not its speed
        for (const side of turns(PAIRS, first)) {
          const t = await turn(pages[side], SECONDS, { act: it.act && (() => it.act(pages[side])) });
          const s = summarizeFrames(t.frames);
          r.slices.push({ side, main: s.mainMs.p50, frame: s.frameMs.p50 });
          taken[side].push(t);
        }
        if (whole) for (const side of SIDES) {
          const p = pages[side], act = it.act && (() => it.act(p));
          const sixty = await turn(p, SECONDS, { act, hz: 60 }), asks = await running(p, () => census(p.page));
          const s = summarizeFrames(taken[side].flatMap((t) => t.frames)), long = taken[side].flatMap((t) => t.long);
          const perS = (v) => Math.round((v / sixty.took) * 1000);
          r[side] = {
            frame: [s.frameMs.p50, s.frameMs.p95], main: [s.mainMs.p50, s.mainMs.p95], stops: long.filter((d) => d > 80).length, worstStop: Math.round(Math.max(0, ...long)),
            at60: { frames: summarizeFrames(sixty.frames).fps, main: perS(sixty.page), card: perS(sixty.card) }, asks: asks && { draws: asks.draws, passes: asks.passes, uploads: asks.writes, kb: asks.writeKB },
          };
        }
      } catch (e) {
        if (!browser.isConnected()) throw e;
        const why = String(e.message).split('\n')[0].slice(0, 160);
        for (const k of Object.keys(r)) delete r[k];
        r.missing = { was: why, now: why };
      }
      for (const side of SIDES) await it.leave(pages[side]).catch((e) => { if (!browser.isConnected()) throw e; });
      if (whole && CARD && name === 'walk' && tier === TIERS[0] && !r.missing) {
        try {
          const price = await pixelPrice(pages);
          for (const side of SIDES) r[side].cardMsPerMpx = price[side];
        } catch (e) { log(`${tier}: the card's price could not be read: ${String(e.message).split('\n')[0]}`); }
      }
      say(tier, name, r);
    }
    for (const side of SIDES) if (pages[side].errors.length) log(`${tier}: ${side} threw ${JSON.stringify(pages[side].errors.slice(0, 3))}`);
    for (const e of pages.now.errors) if (!pages.was.errors.includes(e)) threw.add(`${e} (${tier})`);
  } finally { await Promise.race([browser.close().catch(() => {}), delay(8000)]); }
  return out;
}

function say(tier, name, r) {
  const head = `${tier.padEnd(4)} ${name.padEnd(8)}`;
  if (r.missing) return log(`${head} could not be timed: ${Object.entries(r.missing).map(([s, why]) => `${s}: ${why}`).join('; ')}`);
  for (const side of SIDES) {
    const n = r[side];
    if (!n) continue;
    const a = n.asks ?? {};
    log(`${head} ${side} frame ${n.frame.join('/')} page ${n.main.join('/')} ms | at 60: ${n.at60.frames} frames, page ${n.at60.main}, card's process ${n.at60.card} ms/s | ${a.draws} draws ${a.passes} passes ${a.uploads} uploads ${a.kb} KB | ${n.stops} stops, worst ${n.worstStop} ms${n.cardMsPerMpx === undefined ? '' : ` | card ${n.cardMsPerMpx} ms/Mpx`}`);
  }
  const m = compare(r.slices, 'main'), f = compare(r.slices, 'frame');
  log(`${head} page x${m.ratio} [${m.pairs.join(' ')}]  frame x${f.ratio} [${f.pairs.join(' ')}]${fails([r.slices], marginOf(name)) ? '  SLOWER?' : ''}`);
}

function table(all) {
  const rows = [['tier', 'scene', 'frame p50', 'p95', 'page p50', 'p95', 'page ms/s', 'card ms/s', 'draws', 'stops', 'page', 'frame']];
  for (const [tier, scenes] of Object.entries(all)) for (const [name, r] of Object.entries(scenes)) {
    const { was, now } = r;
    if (!was || !now) { rows.push([tier, name, 'not timed']); continue; }
    const two = (get) => `${get(was)}>${get(now)}`;
    rows.push([tier, name, two((s) => s.frame[0]), two((s) => s.frame[1]), two((s) => s.main[0]), two((s) => s.main[1]), two((s) => s.at60.main), two((s) => s.at60.card), two((s) => s.asks?.draws), two((s) => s.stops), `x${compare(r.slices, 'main').ratio}`, `x${compare(r.slices, 'frame').ratio}`]);
  }
  const wide = rows[0].map((_, i) => Math.max(...rows.map((r) => String(r[i] ?? '').length)));
  const priced = Object.entries(all).filter(([, r]) => r.walk?.now?.cardMsPerMpx !== undefined).map(([tier, { walk }]) => `the card, ms a megapixel on ${tier}: ${walk.was.cardMsPerMpx}>${walk.now.cardMsPerMpx} (not judged)`);
  return [...rows.map((r) => r.map((c, i) => String(c).padEnd(wide[i])).join('  ').trimEnd()), ...priced].join('\n');
}

const built = new Map();
/** The build of a commit, beside this one. */
function buildOf(sha) {
  if (built.has(sha)) return built.get(sha);
  const run = (cmd, args, cwd) => { if (spawnSync(cmd, args, { cwd, stdio: ['ignore', 'ignore', 'inherit'] }).status !== 0) throw new Error(`${sha.slice(0, 10)}: ${cmd} ${args[0]} failed`); };
  const tree = resolve('..', '..', 'speed-trees', sha.slice(0, 10)), out = `${tree}-build`, app = join(tree, 'frontend');
  git('worktree', 'add', '--quiet', '--force', '--detach', tree, sha);
  if (tryGit('diff', '--quiet', 'HEAD', sha, '--', ':/frontend/package-lock.json') === null) run('npm', ['install', '--no-audit', '--no-fund', '--ignore-scripts'], app);
  else if (!existsSync(join(app, 'node_modules'))) symlinkSync(resolve('node_modules'), join(app, 'node_modules'));
  run('npx', ['vite', 'build', '--outDir', out, '--emptyOutDir', '--logLevel', 'error'], app);
  log(`built ${sha.slice(0, 10)}`);
  built.set(sha, out);
  return out;
}

/** Two builds through every scene, each scene that fails twice more in fresh pages, for as long as it goes on failing. */
async function timeAll(was, now) {
  const hosts = { was: await serveBuild(was), now: await serveBuild(now) }, gpu = {};
  const all = {}, found = [], crept = [], missing = [], threw = new Set();
  try {
    for (const tier of TIERS) {
      const r = all[tier] = await timeTier(hosts, tier, WANT, { gpu, threw });
      const timings = Object.fromEntries(Object.entries(r).map(([scene, { slices }]) => [scene, slices ? [slices] : []]));
      for (const first of ['now', 'was']) {
        const bad = Object.keys(r).filter((scene) => timings[scene].length && fails(timings[scene], marginOf(scene)));
        if (!bad.length) break;
        const again = await timeTier(hosts, tier, bad, { first, whole: false, threw });
        for (const scene of bad) timings[scene].push(again[scene].slices ?? []); // not timed is not slower
      }
      for (const [scene, one] of Object.entries(r)) {
        if (one.missing) { if (one.missing.now) missing.push(`${scene} on ${tier}`); continue; }
        const f = fails(timings[scene], marginOf(scene));
        if (f) { found.push({ tier, scene, ...f }); continue; }
        for (const metric of ['main', 'frame']) { const c = compare(timings[scene].flat(), metric); if (c.crept) { crept.push({ tier, scene, metric, was: c.was, now: c.now, ratio: c.ratio }); break; } }
      }
    }
  } finally { hosts.was.close(); hosts.now.close(); }
  return { all, found, crept, missing, threw: [...threw], gpu: gpu.name };
}

/** The landings of main from one commit to another that changed what is drawn, oldest first, each on top of the one before. From the
 *  history itself: GitHub lists the last hundred pushes, which is less than a day. */
function between(from, to) {
  const all = git('rev-list', '--topo-order', '--reverse', '--no-commit-header', '--format=%H%x09%s', `${from}..${to}`).split('\n').map((l) => l.split('\t'));
  const units = [];
  let at = from;
  for (const [sha, subject] of all) {
    const pr = /^Land #(\d+)/.exec(subject)?.[1];
    if (!pr || tryGit('merge-base', '--is-ancestor', at, sha) === null) continue;
    units.push({ before: at, after: sha, pr: Number(pr) });
    at = sha;
  }
  if (at !== to) units.push({ before: at, after: to, pr: null });
  return units.filter((u) => tryGit('diff', '--quiet', u.before, u.after, '--', ...DRAWN) === null);
}

/** Whose a finding is, as far as there is time to look. */
async function blame(f, good, head, last) {
  // One that was slower already and is slower again: by what landed since the last run.
  const units = between(f.grew && last ? last : good, head);
  if (units.length < 2 || f.grew) return units.map(nameOf);
  const was = await serveBuild(buildOf(good));
  try {
    const left = await narrow(units, async (sha) => {
      const now = await serveBuild(buildOf(sha));
      try {
        const r = (await timeTier({ was, now }, f.tier, [f.scene], { whole: false }))[f.scene];
        if (r.missing) throw new CouldNotMeasure(`${f.scene} at ${sha.slice(0, 10)}`);
        const { ratio } = compare(r.slices, f.metric);
        log(`${f.scene} on ${f.tier} at ${sha.slice(0, 10)}: x${ratio}`);
        return ratio >= 1 + (f.ratio - 1) / 2;
      } finally { now.close(); }
    }, () => Date.now() - began < MOST_MS - STEP_MS);
    return left.map(nameOf);
  } catch (e) { log(`the search stopped: ${e.message}`); return units.map(nameOf); } finally { was.close(); }
}

/** The last run's file, and the commit that holds it. */
function lastRun(ref) {
  if (tryGit('fetch', '--quiet', 'origin', `+${ref}:${ref}`) === null) return { at: null, state: null };
  const at = git('rev-parse', ref), text = tryGit('show', `${at}:speed.json`);
  try { return { at, state: JSON.parse(text) }; } catch { return { at, state: null }; }
}
async function keep(ref, before, state, subject) {
  const blob = sh('git', ['hash-object', '-w', '--stdin'], { input: `${JSON.stringify(state, null, 1)}\n`, stdio: ['pipe', 'pipe', 'pipe'] });
  const tree = sh('git', ['mktree'], { input: `100644 blob ${blob}\tspeed.json\n`, stdio: ['pipe', 'pipe', 'pipe'] });
  const commit = git('-c', 'user.name=wowlegend', '-c', 'user.email=36414223+wowlegend@users.noreply.github.com', 'commit-tree', tree, ...(before ? ['-p', before] : []), '-m', subject);
  for (let left = 3; ; left--) try { return git('push', '--quiet', 'origin', `${commit}:${ref}`); } catch (e) { if (!left) throw e; await sleep(10_000); }
}

/** Which landing made one scene slower, and what every build on the way took. */
async function find(range) {
  const [from, to] = range.split('..').map((r) => git('rev-parse', r)), [tier] = TIERS, [scene] = WANT, units = between(from, to);
  log(`${scene} on ${tier}: ${units.map(nameOf).join(' ')}`);
  const was = await serveBuild(buildOf(from));
  const at = async (sha) => {
    const now = await serveBuild(buildOf(sha));
    try {
      const r = (await timeTier({ was, now }, tier, [scene]))[scene];
      if (r.missing) throw new CouldNotMeasure(`${scene} at ${sha.slice(0, 10)}`);
      const c = compare(r.slices, 'frame');
      log(`${sha.slice(0, 10)}: x${c.ratio}, ${c.was} to ${c.now} ms a frame`);
      return c.ratio;
    } finally { now.close(); }
  };
  try {
    const worst = await at(to);
    if (worst < SLOWER) return log('no slower: nothing to find');
    const left = await narrow(units, async (sha) => await at(sha) >= 1 + (worst - 1) / 2, () => Date.now() - began < MOST_MS - STEP_MS);
    log(`FOUND ${left.map((u) => `${nameOf(u)} (${u.after.slice(0, 10)})`).join(' or ')}`);
  } finally { was.close(); }
}

async function main() {
  if (arg('--find', null)) return find(arg('--find'));
  if (arg('--was', null)) { // by hand
    const r = await timeAll(resolve(arg('--was')), resolve(arg('--now', 'build')));
    console.log(`\n${table(r.all)}\n${verdict({ ...r, slow: r.found.map((f) => ({ ...f, by: ['this build'] })) }).text}`);
    return;
  }
  const head = git('rev-parse', 'HEAD'), onMain = process.env.GITHUB_REF === 'refs/heads/main';
  try {
    const ref = onMain ? 'refs/speed/last' : 'refs/speed/try';
    const { at, state } = lastRun(ref);
    const last = today(state?.good), seen = today(state?.head);
    const known = (sha) => sha && tryGit('merge-base', '--is-ancestor', sha, head) !== null;
    const good = has('--self') ? head : onMain ? git('rev-parse', known(last) ? last : 'HEAD^1') : git('merge-base', 'origin/main', head);
    log(`${head.slice(0, 10)} against ${good.slice(0, 10)}`);
    const now = buildOf(head), was = buildOf(good);
    await delay(15_000); // the builds' own load
    const r = await timeAll(was, now);
    const { old, fresh } = sortFindings(r.found, onMain ? state?.slow : []);
    for (const f of fresh) Object.assign(f, { by: onMain ? await blame(f, good, head, known(seen) ? seen : null) : [has('--self') ? 'nothing, the two are one build' : 'this branch'], since: head });
    const slow = [...old, ...fresh].map(({ grew: _, ...f }) => f), held = onMain ? state?.held ?? 0 : 0, v = verdict({ slow, crept: r.crept, missing: r.missing, threw: r.threw, held });
    console.log(`\n${table(r.all)}`);
    for (const f of slow) log(`SLOWER ${words(f)}: ${f.by.join(' or ')}${f.since === head ? '' : `, told at ${f.since.slice(0, 10)}`}`);
    for (const f of r.crept) log(`a little slower: ${words(f)}`);
    log(`${v.text} (${SLOWER} times counts as slower)`);
    setStatus(head, v.state, 'speed', v.text);
    if (onMain || has('--self') || !v.good) log(v.good || has('--accept') ? `${head.slice(0, 10)} is the last good build now` : `${good.slice(0, 10)} stays the last good build`);
    await keep(ref, at, { good: v.good || has('--accept') ? head : good, head, against: good, when: new Date().toISOString(), text: v.text, held: v.state === 'success' && !v.good ? held + 1 : 0, slow: has('--accept') ? [] : slow, crept: r.crept, missing: r.missing, host: { cpu: os.cpus()[0]?.model, cores: os.cpus().length, gpu: r.gpu }, scenes: r.all }, `${head.slice(0, 10)} ${v.state}: ${v.text}`);
  } catch (e) {
    setStatus(head, 'error', 'speed', `could not run: ${String(e.message).split('\n')[0]}`);
    throw e;
  }
}

if (import.meta.main) await main().then(() => process.exit(0), (e) => { console.error(e instanceof CouldNotMeasure ? `speed: COULD NOT MEASURE: ${e.message}` : e); process.exit(e instanceof CouldNotMeasure ? 3 : 2); });
