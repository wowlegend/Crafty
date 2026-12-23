// _playPerf.mjs — play-perf.mjs's arithmetic, apart from the browser so a test can drive it.

const at = (sorted, q) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] : null);
const r1 = (v) => (v == null ? null : Math.round(v * 10) / 10);

/** Ticks on which the game drew nothing, folded into the next one on which it did: after a stall the browser may give a page a
 *  run of ticks a hundredth of a millisecond apart, and half of a scene's frames then cost nothing. */
export function drawnFrames(ticks) {
  const out = [];
  let gap = 0, spent = 0;
  for (const [ms, main] of ticks) {
    gap += ms; spent += main;
    if (main < 0.3) continue;
    out.push([gap, spent]);
    gap = spent = 0;
  }
  return out;
}

/** Frames as [interval ms, main-thread ms] pairs into the numbers a run is read by. */
export function summarizeFrames(frames) {
  const gap = frames.map((f) => f[0]).sort((a, b) => a - b);
  const cpu = frames.map((f) => f[1]).sort((a, b) => a - b);
  const total = gap.reduce((a, b) => a + b, 0);
  const over = (ms) => gap.filter((g) => g > ms).length;
  return {
    frames: frames.length,
    fps: total > 0 ? r1((frames.length * 1000) / total) : null,
    frameMs: { p50: r1(at(gap, 0.5)), p95: r1(at(gap, 0.95)), p99: r1(at(gap, 0.99)), max: r1(gap.at(-1)) },
    mainMs: { p50: r1(at(cpu, 0.5)), p95: r1(at(cpu, 0.95)), p99: r1(at(cpu, 0.99)), max: r1(cpu.at(-1)) },
    over16: over(16.7), over33: over(33.4), over50: over(50),
  };
}

/** A CDP CPU profile's self time by function, largest first; `share` is of the profiled time, idle left out. */
export function hotFunctions(profile, top = 40) {
  const self = new Map();
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  let busy = 0;
  profile.samples.forEach((id, i) => {
    const f = byId.get(id)?.callFrame;
    const ms = (profile.timeDeltas[i] ?? 0) / 1000;
    if (!f || f.functionName === '(idle)') return;
    busy += ms;
    const where = `${f.url.split('/').pop()}:${f.lineNumber + 1}`;
    const key = `${f.functionName || '(anonymous)'}|${where}`;
    self.set(key, (self.get(key) ?? 0) + ms);
  });
  return [...self].sort((a, b) => b[1] - a[1]).slice(0, top).map(([k, ms]) => { const [name, where] = k.split('|'); return { name, at: where, ms, share: busy ? (100 * ms) / busy : 0 }; });
}

/**
 * What ran in each of a page's long tasks, from a CDP CPU profile of the time around them: { at, ms, tree }, `at` in ms from
 * the profile's start. `tasks` are [start, length] on a clock that read `zero` as the profile started. A call that
 * is nearly all of the one above it takes its place in the tree, and small ones are left out.
 */
export function stopsIn(profile, tasks, zero) {
  const byId = new Map(profile.nodes.map((n) => [n.id, n])), parent = new Map(profile.nodes.flatMap((n) => (n.children ?? []).map((c) => [c, n.id])));
  const stops = tasks.map(([from, ms]) => ({ at: from - zero, ms, of: new Map() }));
  let at = 0, k = 0;
  profile.samples.forEach((id, i) => {
    at += (profile.timeDeltas[i] ?? 0) / 1000;
    while (k < stops.length && at > stops[k].at + stops[k].ms) k += 1;
    if (k < stops.length && at >= stops[k].at) stops[k].of.set(id, (stops[k].of.get(id) ?? 0) + (profile.timeDeltas[i + 1] ?? 0) / 1000);
  });
  return stops.map(({ at: when, ms, of }) => {
    const top = { ms: 0, kids: new Map() };
    for (const [id, t] of of) {
      const path = [];
      for (let k = id; k !== undefined; k = parent.get(k)) path.unshift(byId.get(k).callFrame);
      let here = top;
      top.ms += t;
      for (const f of path.slice(1)) {
        const name = `${f.functionName || '(anonymous)'} ${f.url ? `${f.url.split('/').pop()}:${f.lineNumber + 1}` : ''}`;
        if (!here.kids.has(name)) here.kids.set(name, { name, ms: 0, kids: new Map() });
        here = here.kids.get(name);
        here.ms += t;
      }
    }
    const tree = [], least = Math.max(8, ms * 0.08);
    const say = (n, depth, by = []) => {
      const kids = [...n.kids.values()].filter((k) => k.ms >= least).sort((a, b) => b.ms - a.ms);
      if (kids[0]?.ms > n.ms * 0.85) { say(kids[0], depth, n === top ? by : [...by, n.name.split(' ')[0]]); return; }
      if (n !== top) tree.push(`${'  '.repeat(depth)}${Math.round(n.ms)} ${n.name}${by.length ? `  by ${by.slice(-5).reverse().join(' < ')}` : ''}`);
      for (const k of kids) say(k, depth + 1);
    };
    say(top, 0);
    return { at: when, ms, tree };
  });
}
