// WHAT THE PAGE'S MAIN THREAD DID IN ITS LONGEST BUSY STRETCH, from a V8 CPU profile (CDP Profiler), so a stall a spec
// sees as frames that never came is named, not guessed at. Pure and kept out of the specs so a unit gate can drive it
// (tests/gates/cpu-profile-gates.test.js): the profile's own shape is the one thing the browser decides.
//
// THE READ. A sample whose node is "(idle)" is a main thread waiting for work; every other sample is busy, "(program)"
// (native code, a GL call among it) and "(garbage collector)" included. The longest run of busy samples, by the time
// they cover, is the stretch in which no frame could be drawn. A sample covers the time until the next one (the last
// one, until the profile's end): V8 records each delta as the time SINCE the previous sample.
//
// WHAT IT CANNOT SAY: what another process did. A frame gap the page shows with no long busy run here was spent off the
// main thread (the GPU process, the compositor), and that absence is the finding.

/** Starts a sampling CPU profile of `page` (Chromium only). Resolves to { stop }, whose stop() resolves to the profile,
 *  or to null if the browser would not profile (the spec's verdict never depends on it). */
export async function startCpuProfile(page, { intervalUs = 1000 } = {}) {
  let cdp = null;
  try {
    cdp = await page.context().newCDPSession(page);
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.setSamplingInterval', { interval: intervalUs });
    await cdp.send('Profiler.start');
  } catch {
    if (cdp) await cdp.detach().catch(() => {});
    return { stop: async () => null };
  }
  // Chrome's own count of the main thread's time by kind (CDP Performance.getMetrics), read at both ends: the split of
  // what the sampler can only call "(program)" (splitMainThread below). Optional: a browser that will not count leaves
  // the profile as it was.
  const metrics = async () => {
    try {
      return (await cdp.send('Performance.getMetrics')).metrics;
    } catch {
      return null;
    }
  };
  const before = await cdp.send('Performance.enable').then(metrics, () => null);
  return {
    stop: async () => {
      try {
        const { profile } = await cdp.send('Profiler.stop');
        const after = before ? await metrics() : null;
        if (before && after) profile.pageMetrics = { before, after };
        return profile;
      } catch {
        return null;
      } finally {
        await cdp.detach().catch(() => {});
      }
    },
  };
}

const where = (f) => `${f.functionName || '(anon)'} ${(f.url || '').split('/').pop().split('?')[0]}:${(f.lineNumber ?? -1) + 1}`;

/** PURE. The profile's longest run of busy samples: { ms, atMs (from the profile's start), samples, hot, stack } or null
 *  for an empty profile. `hot` is the `top` frames by self time inside the run, "<ms>ms <function> <file>:<line>";
 *  `stack` is the call stack of the run's heaviest frame, leaf first, `depth` frames at most. */
export function longestBusyRun(profile, { top = 8, depth = 8 } = {}) {
  if (!profile || !profile.samples?.length) return null;
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const parent = new Map();
  for (const n of profile.nodes) for (const c of n.children || []) parent.set(c, n.id);
  const { samples, timeDeltas } = profile;
  const at = [];
  let t = profile.startTime;
  for (let i = 0; i < samples.length; i++) { t += timeDeltas[i]; at.push(t); }
  const cover = (i) => ((i + 1 < samples.length ? at[i + 1] : profile.endTime) - at[i]) / 1000;
  const idle = (i) => byId.get(samples[i])?.callFrame.functionName === '(idle)';

  let best = null;
  let start = -1;
  let ms = 0;
  const close = (end) => {
    if (start >= 0 && (!best || ms > best.ms)) best = { from: start, to: end, ms };
    start = -1;
    ms = 0;
  };
  for (let i = 0; i < samples.length; i++) {
    if (idle(i)) { close(i); continue; }
    if (start < 0) start = i;
    ms += cover(i);
  }
  close(samples.length);
  if (!best) return { ms: 0, atMs: 0, samples: 0, hot: [], stack: [] };

  const self = new Map();
  const nodeMs = new Map();
  for (let i = best.from; i < best.to; i++) {
    const node = byId.get(samples[i]);
    const name = where(node.callFrame);
    self.set(name, (self.get(name) || 0) + cover(i));
    nodeMs.set(node.id, (nodeMs.get(node.id) || 0) + cover(i));
  }
  const hot = [...self].sort((a, b) => b[1] - a[1]).slice(0, top).map(([n, v]) => `${Math.round(v)}ms ${n}`);
  const heaviest = [...nodeMs].sort((a, b) => b[1] - a[1])[0][0];
  const stack = [];
  for (let id = heaviest; id !== undefined && stack.length < depth; id = parent.get(id)) {
    const f = byId.get(id).callFrame;
    if (f.functionName === '(root)') break;
    stack.push(where(f));
  }
  return { ms: Math.round(best.ms), atMs: Math.round((at[best.from] - profile.startTime) / 1000), samples: best.to - best.from, hot, stack };
}

// THE WHOLE TEST'S READ, for the fixture's retries (tests/e2e/_fixtures.js): where a slow page's main thread went over
// the test, summed by source file and by function. A blind page (src/devtest/leanScene.js) still ran the lantern beat
// under 2 frames a second at 91 to 94 % busy on a slow runner, so the cost is not the draw, and the frame readout
// cannot say what it is.

const fileOf = (url) => {
  if (!url) return '(native)';
  const path = url.replace(/^[a-z]+:\/\/[^/]+/, '').replace(/[?#].*$/, '');
  // Vite's prebundled deps are one file each (node_modules/.vite/deps/@dimforge_rapier3d-compat.js), and a chunk two of
  // them share carries a content hash (three.module-DoyyD9VX.js), dropped so a dep reads the same across builds.
  const prebundled = path.match(/node_modules\/\.vite\/deps\/([^/]+?)(?:-[A-Za-z0-9_]{8})?\.js$/);
  if (prebundled) return `dep:${prebundled[1]}`;
  const dep = path.match(/node_modules\/((?:@[^/]+\/)?[^/]+)/);
  if (dep) return `dep:${dep[1]}`;
  return path.replace(/^\/(?:src\/)?/, '') || '(page)';
};

/**
 * The profile's self time, in ms, summed by function (name at file:line) and by file, the largest first.
 * @param {{ nodes: Array<{ id: number, callFrame: { functionName: string, url: string, lineNumber: number } }>,
 *   samples?: number[], timeDeltas?: number[], startTime: number, endTime: number }} profile a CDP Profiler.Profile
 * @param {number} [top] how many of each to keep
 */
export function summarizeProfile(profile, top = 8) {
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const self = new Map();
  const samples = profile.samples || [];
  const deltas = profile.timeDeltas || [];
  // A sample's time is the gap to the next one (the profile's own deltas, which lead each sample).
  for (let i = 0; i < samples.length; i++) {
    const ms = (deltas[i + 1] ?? 0) / 1000;
    if (!(ms > 0)) continue;
    self.set(samples[i], (self.get(samples[i]) || 0) + ms);
  }
  const fns = new Map();
  const files = new Map();
  let total = 0;
  for (const [id, ms] of self) {
    const f = byId.get(id)?.callFrame;
    if (!f) continue;
    total += ms;
    const name = f.functionName || '(anonymous)';
    if (name === '(idle)' || name === '(program)' || name === '(garbage collector)') {
      files.set(name, (files.get(name) || 0) + ms);
      continue;
    }
    const file = fileOf(f.url);
    const key = `${name} ${file}:${f.lineNumber + 1}`;
    fns.set(key, (fns.get(key) || 0) + ms);
    files.set(file, (files.get(file) || 0) + ms);
  }
  const ranked = (m) => [...m].sort((a, b) => b[1] - a[1]).slice(0, top).map(([k, ms]) => ({ key: k, ms: Math.round(ms) }));
  return { totalMs: Math.round(total), wallMs: Math.round((profile.endTime - profile.startTime) / 1000), fns: ranked(fns), files: ranked(files) };
}

/**
 * PURE. The main thread's busy time between two CDP Performance.getMetrics reads, split as Chrome counts it, in ms:
 * script (V8, with the native calls it makes, WebGL's among them), style, layout, and the rest of the task time
 * (paint, compositing commits, timers' own overhead). A blind page's profile read "(program)" 76 to 82 %; this says
 * whether that is the page's DOM or its scripts' native calls. Null where either read lacks the task count.
 * @param {Array<{ name: string, value: number }>} before
 * @param {Array<{ name: string, value: number }>} after
 */
export function splitMainThread(before, after) {
  const read = (list) => new Map((list || []).map((m) => [m.name, m.value]));
  const a = read(before);
  const b = read(after);
  if (!a.has('TaskDuration') || !b.has('TaskDuration')) return null;
  const ms = (name) => Math.max(0, Math.round(((b.get(name) ?? 0) - (a.get(name) ?? 0)) * 1000));
  const taskMs = ms('TaskDuration');
  const scriptMs = ms('ScriptDuration');
  const styleMs = ms('RecalcStyleDuration');
  const layoutMs = ms('LayoutDuration');
  return { taskMs, scriptMs, styleMs, layoutMs, otherMs: Math.max(0, taskMs - scriptMs - styleMs - layoutMs) };
}

/** One [e2e-cpu] line from summarizeProfile's answer, and splitMainThread's where the profile carried both reads. */
export function profileLine(title, s, split = null) {
  const pct = (ms) => (s.totalMs > 0 ? Math.round((100 * ms) / s.totalMs) : 0);
  const list = (xs) => xs.map((x) => `${x.key} ${pct(x.ms)} %`).join(' · ');
  const line = `[e2e-cpu] ${title} · ${s.totalMs} ms sampled of ${s.wallMs} ms · by file: ${list(s.files)} · by function: ${list(s.fns)}`;
  if (!split) return line;
  const of = (ms) => (split.taskMs > 0 ? Math.round((100 * ms) / split.taskMs) : 0);
  return `${line} · Chrome's count: ${split.taskMs} ms busy, script ${of(split.scriptMs)} % · style ${of(split.styleMs)} %`
    + ` · layout ${of(split.layoutMs)} % · other ${of(split.otherMs)} %`;
}
