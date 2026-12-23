// WHERE A SLOW PAGE'S MAIN THREAD WENT, from a V8 CPU profile (CDP Profiler), so a stall a spec sees as frames that never
// came is named, not guessed at. A sample whose node is "(idle)" is a main thread waiting for work; every other sample is
// busy, "(program)" (native code, a GL call among it) and "(garbage collector)" included. A sample covers the time until the
// next one: V8 records each delta as the time SINCE the previous sample. What it cannot say: what another process did (the
// GPU process, the compositor).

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
