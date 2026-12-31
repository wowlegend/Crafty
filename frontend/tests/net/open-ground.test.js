// Whoever comes into a world that a server leads has the land its server has (net/guestSave.ts joinedSave). What the server makes of that land is held to the
// page's own chunks in open-land.test.js.
import { expect, it } from 'vitest';
import { openWorld } from '../_support/openWorld.js';

/** What the land of each comes to, metres, all its heights in one sum. */
const LAND = { 20260: 165250181, [20260 + 2 ** 32]: 909160926 };
it.each([['made before mountains were carved', 20260], ['made since', 20260 + 2 ** 32]])('a page stands on the ground that the server walks its monsters on, in a world %s', async (_, seed) => {
  const v = await openWorld(['cy'], { seed }), S = v.cy.S(), { surfaceBlockAt } = v.cy.page.game.climate;
  const off = [];
  let sum = 0;
  for (let x = -1500; x <= 1500; x += 50) for (let z = -1500; z <= 1500; z += 50) { const y = v.server.ground(x, z), d = Math.abs(surfaceBlockAt(x, z).groundY - y); sum = (sum * 31 + Math.round(y * 100)) % 1_000_000_007; if (d > 0.01) off.push([x, z, d]); }
  expect(off.slice(0, 5), `${off.length} places of 3721 are not the server's`).toEqual([]);
  // An open world keeps its seed and what was built, and no word of which land that was. Strangers' houses stand in it: a new land is for worlds that say they have it.
  expect(sum, 'the land of every open world would change under what people built there').toBe(LAND[seed]);
  expect([S.worldSeed, S.ringAt, S.cavesShut]).toEqual([seed, v.server.S().ringAt, v.server.S().cavesShut]);
  v.end();
}, 120_000);

it('a pit that a player digs is there for the server\'s monsters, in a world that woke too, and a mission\'s own stone stands whoever strikes it', async () => {
  const seed = 20260, v = await openWorld(['ann', 'bob'], { seed }), { ann, bob, server } = v, floor = (x, z, feet) => server.S().getMobFloor(x + 0.5, z + 0.5, feet);
  const dig = async (...cells) => { ann.S().setWorldBlocks(new Map([...ann.S().worldBlocks, ...cells.map((k) => [k, 0])])); await v.seconds(1); };
  ann.go({ x: 90, z: 90 }); bob.go({ x: 94, z: 90 });
  await v.seconds(1);
  const top = Math.round(floor(92, 92, 200) - 1), pit = [0, 1, 2].map((d) => `92_${top - d}_92`), was = floor(92, 92, top + 1);
  await dig(...pit);
  expect(was - floor(92, 92, top - 2)).toBeGreaterThan(1.5);

  const { wardAt } = await ann.page.load('/src/missions/stamp.ts'), { missionSites } = await ann.page.load('/src/missions/sites.ts'), { landBeforeMissions } = await ann.page.load('/src/world/heightAt.ts'), { climateNoise } = ann.page.game.climate;
  const noise = climateNoise(), landAt = landBeforeMissions(noise), { tower } = missionSites(noise, landAt), stones = [];
  ann.go({ x: tower.x + 3, z: tower.z }); bob.go({ x: tower.x - 3, z: tower.z });
  await v.seconds(1);
  const x = Math.floor(ann.at().x), z = Math.floor(ann.at().z), feet = Math.floor(ann.at().y); // on its roof, an arm's length from its stones
  for (let y = feet; y > feet - 9 && stones.length < 2; y--) if (wardAt(noise, landAt, x, y, z) === 'stone') stones.push(`${x}_${y}_${z}`);
  expect(stones).toHaveLength(2);
  await dig(...stones);
  expect(stones.map((k) => [ann, bob, server].map((p) => p.S().worldBlocks.get(k) ?? 'whole'))).toEqual(stones.map(() => ['whole', 'whole', 'whole']));

  const { cells } = server.world.changes();
  expect(cells.map(([k]) => k).sort()).toEqual([...pit].sort());
  v.end();
  const { openWorld: wake } = await import('../../src/open/leader.ts'), { useGameStore } = await import('../../src/store/useGameStore.tsx');
  const woken = wake({ seed, cells, chests: [], gameTime: 100, nightCount: 0, hearthFlame: 1 }, seed);
  expect(was - useGameStore.getState().getMobFloor(92.5, 92.5, top - 2)).toBeGreaterThan(1.5);
  woken.stop('closed');
}, 120_000);
