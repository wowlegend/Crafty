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
