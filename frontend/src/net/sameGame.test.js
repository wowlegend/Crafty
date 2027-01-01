import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => { for (const path of ['../world/treePlanting.ts', '../missions/rift/site.ts', '../missions/maps/cave.ts', '../missions/lanterns/rules.ts', '../missions/sites.js', '../world/blockIds.js', '../world/caves/where.ts', '../world/caves/shape.ts']) vi.doUnmock(path); });

/** The mark a page makes whose copy of `path` reads as `changed`. */
async function mark(path, changed) {
  vi.resetModules();
  if (path) vi.doMock(path, async (orig) => { const real = await orig(); return { ...real, ...changed(real) }; });
  return (await import('./sameGame.ts')).gameMark();
}

it('two copies of one game agree, and a mission moved, a block renumbered or a cave that is not there does not', async () => {
  const here = await mark();
  expect(await mark()).toBe(here);
  expect(await mark('../missions/sites.js', ({ missionSites }) => ({
    missionSites: (...a) => { const { tower, ...rest } = missionSites(...a); return { ...rest, tower: { ...tower, x: tower.x + 1 } }; },
  }))).not.toBe(here);
  vi.doUnmock('../missions/sites.js');
  expect(await mark('../world/blockIds.js', ({ BLOCK_ID }) => ({ BLOCK_ID: { ...BLOCK_ID, sand: BLOCK_ID.snow, snow: BLOCK_ID.sand } }))).not.toBe(here);
  vi.doUnmock('../world/blockIds.js');
  // A friend whose page is from before the caves would walk through the rock that they are cut out of here; so would one whose caves are narrower.
  expect(await mark('../world/caves/where.ts', () => ({ homeCaves: () => [], cavesNear: () => [] }))).not.toBe(here);
  vi.doUnmock('../world/caves/where.ts');
  expect(await mark('../world/caves/shape.ts', ({ insideOf }) => ({ insideOf: (...a) => insideOf(...a) - 0.5 }))).not.toBe(here);
  vi.doUnmock('../world/caves/shape.ts');
  // Nor may a wood, the Rift's island or the hollow in Skull Rock stand elsewhere for one of them.
  for (const [path, changed] of [['../world/treePlanting.ts', ({ plantChunk }) => ({ plantChunk: (o) => plantChunk(o).slice(1) })], ['../missions/rift/site.ts', ({ riftSite }) => ({ riftSite: (...a) => ({ ...riftSite(...a), x: riftSite(...a).x + 20 }) })], ['../missions/maps/cave.ts', () => ({ hollow: () => false })],
    // Nor another island of the Lantern Road.
    ['../missions/lanterns/rules.ts', ({ roadOf }) => ({ roadOf: (no) => { const road = roadOf(no); return { ...road, steps: road.steps.map((step, i) => (i === 2 ? [...step].reverse() : step)) }; } })]]) {
    expect(await mark(path, changed), path).not.toBe(here);
    vi.doUnmock(path);
  }
});

it('a world that does without a cave holds the same game', async () => {
  const here = await mark();
  vi.resetModules();
  const { shutCaves } = await import('../world/caves/where.ts');
  shutCaves(['home0', '-1,1']);
  expect((await import('./sameGame.ts')).gameMark()).toBe(here);
});

it('a world whose ring had to stand elsewhere holds the same game, and its ring stays there', async () => {
  const here = await mark();
  vi.resetModules();
  const { settleLand } = await import('../world/settleLand.ts'), { ringSpot } = await import('../world/ringSpot.ts');
  const { columnSurface } = await import('../world/columnSurface.ts'), { climateNoise } = await import('../world/climate.ts');
  settleLand([-30, 49.05, -12], []);
  const land = () => { const at = []; for (let x = -48; x <= 48; x += 6) for (let z = -48; z <= 48; z += 6) at.push(columnSurface(climateNoise(), x, z).groundY); return at; }, was = land();
  expect((await import('./sameGame.ts')).gameMark()).toBe(here);
  expect(ringSpot()).toEqual([-30, 49.05, -12]);
  expect(land()).toEqual(was);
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
