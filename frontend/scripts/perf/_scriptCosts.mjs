// What each of the game's own frame callbacks takes, by name: play-perf.mjs --scripts. A React Three Fiber callback is a
// closure without one, so it goes by the first line of its body; build with CRAFTY_READABLE=1 to read it.

/** IN THE PAGE, once the world stands. */
export function timeCallbacks() {
  const root = window.__craftyLookbook.three().scene.__r3f.root.getState();
  const T = window.__scripts = { by: new Map(), frames: 0 };
  const seen = new WeakSet();
  const watch = () => {
    T.frames += 1;
    for (const { ref } of root.internal.subscribers) {
      if (seen.has(ref)) continue;
      seen.add(ref);
      let fn = ref.current;
      const names = new WeakMap();
      Object.defineProperty(ref, 'current', { configurable: true, set: (v) => { fn = v; }, get: () => (...a) => {
        const from = performance.now();
        const out = fn(...a);
        const ms = performance.now() - from;
        let name = names.get(fn);
        if (!name) names.set(fn, name = String(fn).replace(/\s+/g, ' ').replace(/^[^{]*\{ ?/, '').slice(0, 90));
        const e = T.by.get(name) ?? T.by.set(name, [0, 0]).get(name);
        e[0] += ms; e[1] += 1;
        return out;
      } });
    }
    if (!T.off) requestAnimationFrame(watch);
  };
  requestAnimationFrame(watch);
}

/** IN THE PAGE: milliseconds a frame by callback, largest first. */
export function callbackCosts(top = 45) {
  const T = window.__scripts;
  const all = [...T.by].map(([name, [ms, n]]) => ({ ms: ms / T.frames, n: n / T.frames, name })).sort((a, b) => b.ms - a.ms);
  const text = all.slice(0, top).map((c) => `${c.ms.toFixed(2)} ms  ${c.n.toFixed(1)}x  ${c.name}`);
  return `${all.reduce((a, c) => a + c.ms, 0).toFixed(1)} ms a frame in ${all.length} callbacks\n   ${text.join('\n   ')}`;
}
