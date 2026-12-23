import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => { vi.doUnmock('../missions/sites.js'); vi.doUnmock('../world/blockIds.js'); });

/** The mark a page makes whose copy of `path` reads as `changed`. */
async function mark(path, changed) {
  vi.resetModules();
  if (path) vi.doMock(path, async (orig) => { const real = await orig(); return { ...real, ...changed(real) }; });
  return (await import('./sameGame.ts')).gameMark();
}

it('two copies of one game agree, and a mission moved or a block renumbered does not', async () => {
  const here = await mark();
  expect(await mark()).toBe(here);
  expect(await mark('../missions/sites.js', ({ missionSites }) => ({
    missionSites: (...a) => { const { tower, ...rest } = missionSites(...a); return { ...rest, tower: { ...tower, x: tower.x + 1 } }; },
  }))).not.toBe(here);
  vi.doUnmock('../missions/sites.js');
  expect(await mark('../world/blockIds.js', ({ BLOCK_ID }) => ({ BLOCK_ID: { ...BLOCK_ID, sand: BLOCK_ID.snow, snow: BLOCK_ID.sand } }))).not.toBe(here);
});

it('two browsers whose sines differ in the last digit hold the same game', async () => {
  const here = await mark();
  const f = new Float64Array(1), bits = new BigInt64Array(f.buffer);
  for (const by of [1n, -1n]) {
    for (const fn of ['sin', 'cos', 'pow', 'exp', 'hypot', 'atan2']) {
      const real = Math[fn];
      vi.spyOn(Math, fn).mockImplementation((...a) => { f[0] = real(...a); if (f[0]) bits[0] += by; return f[0]; });
    }
    expect(await mark()).toBe(here);
    vi.restoreAllMocks();
  }
});
