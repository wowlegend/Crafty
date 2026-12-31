import { describe, it, expect, vi, beforeEach } from 'vitest';
import { whenDrawn } from '../_support/whenLoaded.js';

// The far land's worker (world/farLand.worker.ts), visited twice: what it worked out for a world the first time is there the second time, and only what
// players changed since is made again. The maps are small arithmetic here; the store is a Map.
const store = new Map<string, Map<string, unknown>>();
vi.mock('../../src/utils/kept.ts', async (real) => ({
  ...await real<object>(),
  shelf: (kind: string, _: string, name: string) => {
    const on = () => { const key = `${kind} ${name}`; if (!store.has(key)) store.set(key, new Map()); return store.get(key)!; };
    return { all: async () => new Map(structuredClone(on())), one: async (key: string) => structuredClone(on().get(key)), put: async (things: Iterable<[string, unknown]>) => { for (const [key, thing] of things) on().set(key, structuredClone(thing)); } };
  },
}));
const moved: number[] = [], mended: [number, readonly unknown[]][] = [], grown: string[] = [];
vi.mock('../../src/world/farLevels.ts', async (real) => {
  const own = await real<typeof import('../../src/world/farLevels.ts')>();
  return {
    ...own,
    moveLevel: (map: { level: number; ox: number; oz: number; h: Float32Array }, _: unknown, __: unknown, seed: number, ox: number, oz: number) => { moved.push(map.level); map.ox = ox; map.oz = oz; map.h.fill(seed + map.level); return 1; },
    mendLevel: (map: { level: number }, _: unknown, __: unknown, at: readonly unknown[]) => { mended.push([map.level, at]); return true; },
  };
});
vi.mock('../../src/world/farTrees.ts', async (real) => ({ ...await real<object>(), tileTrees: (_: unknown, __: unknown, tx: number, tz: number) => { grown.push(`${tx}_${tz}`); return { data: new Float32Array(8).fill(tx), count: 1, kept: 1 }; } }));
vi.mock('../../src/world/farCrags.ts', () => ({ cragTexture: () => new Uint8Array(4) }));

const { FAR_LEVELS, levelOrigin } = await import('../../src/world/farLevels.ts');
type Said = { type: string; level?: number; h?: Float32Array; ox?: number; tx?: number; data?: Float32Array };
const corners = (x: number, z: number) => Float64Array.from({ length: FAR_LEVELS * 2 }, (_, i) => levelOrigin(i & 1 ? z : x, i >> 1));

/** A visit: what the worker says of a world with `edits`, seen from (x, z), until it rests and has put away what is new. */
async function visit(x: number, z: number, edits: [number, number, number, number][] = [], seed = 5) {
  vi.resetModules();
  moved.length = mended.length = grown.length = 0;
  const said: Said[] = [];
  const me = { location: { href: 'far.js' }, postMessage: (m: Said) => said.push(m), onmessage: null as ((e: MessageEvent) => void) | null };
  vi.stubGlobal('self', me);
  await import('../../src/world/farLand.worker.ts');
  const tell = (data: unknown) => me.onmessage!({ data } as MessageEvent);
  tell({ type: 'seed', seed, ring: [0, 50, 0], shut: [], generation: 1 });
  if (edits.length) tell({ type: 'edits', cells: edits });
  tell({ type: 'place', corners: corners(x, z) });
  tell({ type: 'trees', tiles: [[0, 0], [3, 3]] });
  await whenDrawn(() => said.filter((m) => m.type === 'trees').length === 2 && said.some((m) => m.type === 'crags'), () => vi.advanceTimersByTimeAsync(10));
  await vi.advanceTimersByTimeAsync(12000);
  await whenDrawn(() => [...store.values()].some((s) => s.has(`map ${FAR_LEVELS - 1}`)), () => vi.advanceTimersByTimeAsync(10));
  return said;
}

beforeEach(() => { store.clear(); vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true }); return () => { vi.useRealTimers(); vi.unstubAllGlobals(); }; });

describe('the far land of a world visited before', () => {
  it('is there again with nothing worked out', async () => {
    await visit(0, 0);
    expect(moved).toHaveLength(FAR_LEVELS);
    const said = await visit(0, 0), maps = said.filter((m) => m.type === 'level');
    expect([moved, mended, grown]).toEqual([[], [], []]);
    expect(maps.map((m) => m.level).sort()).toEqual([0, 1, 2, 3, 4]);
    for (const m of maps) expect([m.h![7], m.ox]).toEqual([5 + m.level!, levelOrigin(0, m.level!)]);
    expect(said.filter((m) => m.type === 'trees').map((m) => m.data![0])).toEqual([0, 3]);
  });

  it('goes on from where it was for whoever comes back elsewhere', async () => {
    await visit(0, 0);
    const said = await visit(70, 0);
    expect(moved.length).toBeGreaterThan(0);
    expect(moved).not.toContain(FAR_LEVELS - 1);
    expect(said.filter((m) => m.type === 'level').map((m) => m.level).sort(), 'each map once, in its place').toEqual([0, 1, 2, 3, 4]);
  });

  it('is mended where the ground was changed since, and the trees there are made again', async () => {
    await visit(0, 0, [[1, 50, 1, 0]]);
    await visit(0, 0, [[1, 50, 1, 0]]);
    expect([mended, grown], 'the same ground as last time').toEqual([[], ['0_0']]);
    await visit(0, 0, [[1, 50, 1, 0], [400, 50, 400, 0]]);
    expect(mended).toHaveLength(FAR_LEVELS);
    for (const [, at] of mended) expect(at).toEqual([[400, 400].map((c) => Math.floor(c / 16) * 16)]);
    expect(grown.sort()).toEqual(['0_0', '3_3']);
  });

  it('is another in another world', async () => {
    await visit(0, 0);
    await visit(0, 0, [], 6);
    expect(moved).toHaveLength(FAR_LEVELS);
  });
});
