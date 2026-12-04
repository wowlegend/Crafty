import { describe, it, expect } from 'vitest';
import { longestBusyRun } from '../e2e/_cpuProfile.js';

// THE LONGEST BUSY STRETCH OF A CPU PROFILE (tests/e2e/_cpuProfile.js), which a spec prints to name what ran while no
// frame was drawn (lazy-motion.spec.js under ?renderer=webgpu drew none for 5.2 s after the Talents tab opened on CI run
// 47349790550). The profile here is built by hand in V8's own shape (CDP Profiler.stop): nodes with call frames and
// children, a sample list of node ids, and each sample's delta SINCE the previous one, in microseconds.
//
// THE PROFILE. A short busy run of 2 ms, then a long one of 1225 ms: three compile samples, 100 ms, 100 ms and 1000 ms
// apart, then a native "(program)" sample, a "(garbage collector)" sample and a render sample. The gaps are uneven on
// purpose, so reading a sample's delta as its own time (the previous gap) gives another answer.
//
// WHAT THIS DOES NOT CHECK: that Chromium hands back this shape (the spec prints what it got, and a profile the browser
// refuses is null, never a failure), or that the stretch named is the one the spec's frame gap saw (both are printed).
//
// Mutation-Proof: via cp backups of tests/e2e/_cpuProfile.js, 5 tests each, against a green baseline:
//   C1 the idle check deleted (every sample busy) -> RED 3 of 5, "the long run" and "an idle sample ends a run" among them
//   C2 the first run kept, not the longest (`ms > best.ms` -> `false`) -> RED 3 of 5, "the long run" first
//   C3 a sample's time read as its own delta (the gap BEFORE it) -> RED 4 of 5, "the long run" first
//   C4 "(program)" read as idle -> RED 2 of 5, "native and collector samples are busy" among them
//   C5 the last sample given no time -> RED 1 of 5, "the last sample covers until the profile ends"
//   C0 identity (a comment edit in _cpuProfile.js) SURVIVED.

const frame = (functionName, url = '', lineNumber = -1) => ({ functionName, url, lineNumber, scriptId: '0', columnNumber: 0 });
const NODES = [
  { id: 1, callFrame: frame('(root)'), children: [2, 3, 5, 6] },
  { id: 2, callFrame: frame('(idle)'), children: [] },
  { id: 3, callFrame: frame('(program)'), children: [] },
  { id: 5, callFrame: frame('render', 'http://localhost:5173/node_modules/.vite/deps/renderer.js?v=1', 4), children: [4] },
  { id: 4, callFrame: frame('compileShader', 'http://localhost:5173/node_modules/.vite/deps/webglBackend.js?v=1', 9), children: [] },
  { id: 6, callFrame: frame('(garbage collector)'), children: [] },
];
// Sample times (µs from the start): 1000 idle, 2000 render, 3000 render, 4000 idle, 5000 compile, 105000 compile,
// 205000 compile, 1205000 (program), 1215000 gc, 1225000 render, 1230000 idle; the profile ends at 1240000.
const PROFILE = {
  nodes: NODES,
  startTime: 0,
  endTime: 1240000,
  samples: [2, 5, 5, 2, 4, 4, 4, 3, 6, 5, 2],
  timeDeltas: [1000, 1000, 1000, 1000, 1000, 100000, 100000, 1000000, 10000, 10000, 5000],
};

describe('longestBusyRun', () => {
  it('the long run: the stretch with the most busy time, not the first, each sample covering until the next', () => {
    const r = longestBusyRun(PROFILE);
    expect(r.ms, 'the time the long run covers').toBe(1225);
    expect(r.atMs, 'where it starts, from the profile start').toBe(5);
    expect(r.samples).toBe(6);
    expect(r.hot[0], 'the frame with the most self time in the run').toBe('1200ms compileShader webglBackend.js:10');
    expect(r.hot).toEqual([
      '1200ms compileShader webglBackend.js:10',
      '10ms (program) :0',
      '10ms (garbage collector) :0',
      '5ms render renderer.js:5',
    ]);
  });

  it('names the heaviest frame by its call stack, leaf first, stopping at the root', () => {
    expect(longestBusyRun(PROFILE).stack).toEqual(['compileShader webglBackend.js:10', 'render renderer.js:5']);
    expect(longestBusyRun(PROFILE, { depth: 1 }).stack).toEqual(['compileShader webglBackend.js:10']);
  });

  it('native and collector samples are busy: neither breaks a run', () => {
    // The long run without its compile samples: (program), gc and render, 25 ms between two idle samples.
    const p = { ...PROFILE, samples: [2, 5, 5, 2, 2, 2, 2, 3, 6, 5, 2] };
    expect(longestBusyRun(p).ms).toBe(25);
    expect(longestBusyRun(p).samples).toBe(3);
  });

  it('an idle sample ends a run, and a profile with no busy sample reads 0 ms; no profile reads null', () => {
    const allIdle = { ...PROFILE, samples: PROFILE.samples.map(() => 2) };
    expect(longestBusyRun(allIdle)).toEqual({ ms: 0, atMs: 0, samples: 0, hot: [], stack: [] });
    expect(longestBusyRun(null)).toBeNull();
    expect(longestBusyRun({ ...PROFILE, samples: [], timeDeltas: [] })).toBeNull();
  });

  it('the last sample covers until the profile ends', () => {
    const p = { nodes: NODES, startTime: 0, endTime: 51000, samples: [4], timeDeltas: [1000] };
    expect(longestBusyRun(p).ms).toBe(50);
  });
});
