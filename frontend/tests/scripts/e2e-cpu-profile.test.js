import { describe, it, expect } from 'vitest';
import { summarizeProfile, profileLine, splitMainThread } from '../e2e/_cpuProfile.js';

// A CDP profile in miniature: four nodes, samples leading their deltas (each delta is the gap before its sample).
const node = (id, functionName, url, lineNumber = 0) => ({ id, callFrame: { functionName, url, lineNumber } });
const profile = {
  nodes: [
    node(1, '(root)', ''),
    node(2, 'stepMobs', 'http://localhost:4173/src/game/mobAI.js?t=1', 41),
    node(3, 'buildChunk', 'http://localhost:4173/src/world/mesher.js', 9),
    node(4, 'step', 'http://localhost:4173/node_modules/.vite/deps/@dimforge_rapier3d-compat.js', 99),
    node(5, '(idle)', ''),
    node(6, 'render', 'http://localhost:4173/node_modules/.vite/deps/three.module-DoyyD9VX.js?v=1', 4201),
  ],
  samples: [2, 2, 3, 4, 2, 5],
  timeDeltas: [0, 10000, 10000, 10000, 10000, 10000],
  startTime: 0,
  endTime: 60000,
};

describe('the e2e CPU profile summary', () => {
  it('sums each sample\'s time to the next one by function and by file, largest first', () => {
    const s = summarizeProfile(profile);
    expect(s.fns[0]).toEqual({ key: 'stepMobs game/mobAI.js:42', ms: 30 });
    expect(s.fns.map((f) => f.key)).toEqual(['stepMobs game/mobAI.js:42', 'buildChunk world/mesher.js:10', 'step dep:@dimforge_rapier3d-compat:100']);
    expect(s.files[0]).toEqual({ key: 'game/mobAI.js', ms: 30 });
    expect(s.totalMs).toBe(50);
    expect(s.wallMs).toBe(60);
  });

  it('names a shared dep chunk without its content hash', () => {
    const s = summarizeProfile({ ...profile, samples: [6, 6], timeDeltas: [0, 10000] });
    expect(s.fns).toEqual([{ key: 'render dep:three.module:4202', ms: 10 }]);
  });

  it('keeps idle time out of the functions and in the files, so the share of real work reads off the line', () => {
    const s = summarizeProfile({ ...profile, samples: [5, 5, 2], timeDeltas: [0, 10000, 10000] });
    expect(s.fns.map((f) => f.key)).toEqual([]);
    expect(s.files).toEqual([{ key: '(idle)', ms: 20 }]);
    expect(profileLine('t', summarizeProfile(profile))).toMatch(/^\[e2e-cpu\] t · 50 ms sampled of 60 ms · by file: game\/mobAI\.js 60 %/);
  });
});

describe("Chrome's own split of the main thread", () => {
  const m = (task, script, style, layout) => [
    { name: 'Timestamp', value: 1 },
    { name: 'TaskDuration', value: task },
    { name: 'ScriptDuration', value: script },
    { name: 'RecalcStyleDuration', value: style },
    { name: 'LayoutDuration', value: layout },
  ];

  it('takes each count between the two reads, in ms, and leaves the rest of the task time as other', () => {
    expect(splitMainThread(m(1, 0.5, 0.1, 0.1), m(11, 3.5, 2.1, 1.1))).toEqual({
      taskMs: 10000, scriptMs: 3000, styleMs: 2000, layoutMs: 1000, otherMs: 4000,
    });
  });

  it('reads nothing from a read with no task count', () => {
    expect(splitMainThread([], m(1, 0, 0, 0))).toBeNull();
    expect(splitMainThread(m(1, 0, 0, 0), null)).toBeNull();
  });

  it('appends the split to the line as shares of the busy time', () => {
    const split = splitMainThread(m(0, 0, 0, 0), m(10, 6, 1, 1));
    expect(profileLine('t', summarizeProfile(profile), split))
      .toMatch(/ · Chrome's count: 10000 ms busy, script 60 % · style 10 % · layout 10 % · other 20 %$/);
    expect(profileLine('t', summarizeProfile(profile))).not.toMatch(/Chrome's count/);
  });
});
