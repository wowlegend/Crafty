import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useGameStore } from '../store/useGameStore';

// The page's terrain from the title on: the real streamer and the real store, over a worker that records what it is asked
// and answers when told. Each test loads the module afresh, since it starts one worker for the page's life.
const made = vi.hoisted(() => []);
vi.mock('./terrain.worker.js?worker', () => ({
  default: class {
    constructor() { this.asked = []; this.heard = []; made.push(this); }
    postMessage(m) { this.asked.push(m); }
    addEventListener(type, fn) { if (type === 'message') this.heard.push(fn); }
    say(type, payload) { for (const fn of this.heard) fn({ data: { type, payload } }); }
  },
}));

const chunksAsked = (w) => w.asked.filter((m) => m.type === 'generate').map((m) => m.payload);
/** Answers every chunk asked for, the ones each answer asks for in turn included. */
const answerAll = (w) => {
  let n = 0;
  for (let i = w.answered ?? 0; i < chunksAsked(w).length; i++, n++) { w.answered = i + 1; w.say('chunk_mesh', { ...chunksAsked(w)[i], positions: [] }); }
  return n;
};
const start = async () => {
  vi.resetModules();
  vi.doMock('../store/useGameStore', () => ({ useGameStore }));
  const { startTerrain } = await import('./terrainStream.js');
  const terrain = startTerrain();
  expect(startTerrain(), 'one worker for the page').toBe(terrain);
  return { terrain, worker: made.at(-1) };
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('document', { visibilityState: 'visible' });
  useGameStore.setState({ ...useGameStore.getInitialState(), titleCovering: true }, true);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('the terrain, from the title on', () => {
  it('builds the view round the player before anything can draw it, and says nothing is built yet', async () => {
    const { terrain, worker } = await start();
    expect(worker.asked[0]).toMatchObject({ type: 'init', payload: { seed: useGameStore.getState().worldSeed } });
    expect(answerAll(worker)).toBeGreaterThanOrEqual(25);
    expect(terrain.standing()).toEqual({});
    expect(useGameStore.getState().isSpawnChunkLoaded).toBe(false);
  });

  it('hands a mounted Terrain what is waiting one chunk a task, the world built with the ground at its feet', async () => {
    const { terrain, worker } = await start();
    const total = answerAll(worker);
    const counts = [];
    let builtAt = null;
    const off = useGameStore.subscribe((s) => { if (s.isSpawnChunkLoaded && builtAt === null) builtAt = counts.at(-1); });
    terrain.show({
      publish: (c) => counts.push(Object.keys(c).length),
      wiped: () => { throw new Error('nothing was wiped'); },
    });
    expect(counts, 'the first task lands the ground at the feet, and no more').toEqual([0, 1, 2, 3, 4]);
    terrain.landFrame();
    expect(counts.length, 'a frame lands no more beside it').toBe(5);
    vi.runAllTimers();
    off();
    expect(counts).toEqual(Array.from({ length: total + 1 }, (_, i) => i));
    expect(builtAt).toBe(4);
    expect(Object.keys(terrain.standing()).slice(0, 4).sort()).toEqual(['-1_-1', '-1_0', '0_-1', '0_0']);
  });

  it("asks for a loaded world's chunks after the worker has read its edits, once each, round its player", async () => {
    useGameStore.setState({ _worldEditsPending: true, resumeSpawn: { x: 408, y: 60, z: -200 } });
    const { terrain, worker } = await start();
    expect(worker.asked.map((m) => m.type)).toEqual(['init', 'load_modifications']);
    worker.say('load_modifications_done');
    answerAll(worker);
    const asked = chunksAsked(worker).map(({ cx, cz }) => `${cx}_${cz}`);
    expect(asked[0]).toBe('25_-13');
    expect(new Set(asked).size).toBe(asked.length);
    const heard = [];
    terrain.show({ publish: () => heard.push('publish'), wiped: () => heard.push('wiped') });
    expect(heard.slice(0, 2), 'Terrain hears of the wipe it missed, before the land').toEqual(['wiped', 'publish']);
  });

  it('a world loaded in play is wiped and told of, and an unmounted Terrain is told nothing', async () => {
    const { terrain, worker } = await start();
    answerAll(worker);
    const heard = [];
    const leave = terrain.show({ publish: (c) => heard.push(Object.keys(c).length), wiped: () => heard.push('wiped') });
    vi.runAllTimers();
    heard.length = 0;
    worker.say('load_modifications_done');
    expect(heard).toEqual(['wiped', 0]);
    leave();
    terrain.follow({ x: 0, z: 0 });
    answerAll(worker);
    vi.runAllTimers();
    expect(heard).toEqual(['wiped', 0]);
  });
});
