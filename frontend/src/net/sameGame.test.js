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
