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
  return {
    stop: async () => {
      try {
        const { profile } = await cdp.send('Profiler.stop');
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
