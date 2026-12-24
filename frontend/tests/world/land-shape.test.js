import { describe, it, expect } from 'vitest';
import { computeHeight, wildRelief } from '../../src/world/heightAt.ts';
import { HOME_CALM_INNER, HOME_CALM_OUTER, LAIR_SITE, wildness } from '../../src/world/wilds.ts';
import { makeWorldNoise } from '../../src/world/worldNoise.ts';
import { blightHeartSite } from '../../src/world/blightHeart.js';
import { SEA_LEVEL, BEACH_BAND_TOP, OCEAN_CONTINENT_THRESHOLD, OCEAN_FULL_SPAN, oceanBlend, oceanGroundY } from '../../src/world/oceanProfile.ts';
import { aoFloorColor, pickBiome, BIOME_TINT } from '../../src/world/biomeTable.ts';
import { climateNoise, surfaceBlockAt } from '../../src/world/climate.js';
import { homeCaves } from '../../src/world/caves/where.ts';
import { groundUnderfoot } from '../../src/world/underfoot.ts';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { landBeforeMissions } from '../../src/world/heightAt.ts';
import { missionSites } from '../../src/missions/sites.ts';
import { HEARTH_Y } from '../../src/world/homeAnchor.js';

const { noise2D } = makeWorldNoise(12345);
// The Mirror Shrine's mountain is raised on purpose; its slopes are walked in tests/missions/mirror-shrine-play.test.jsx.
const shrine = missionSites(noise2D, landBeforeMissions(noise2D)).mirror;
const calm = [], wild = [];
for (let x = -1600; x <= 1600; x += 16) for (let z = -1600; z <= 1600; z += 16) {
  if (Math.hypot(x - shrine.x, z - shrine.z) < 130) continue;
  const c = computeHeight(noise2D, x, z);
  (wildness(x, z) === 0 ? calm : wild).push({ rise: c.baseHeight - (40 + c.n * 18), ranges: wildRelief(noise2D, x, z, c.continent), sea: oceanBlend(c.continent) > 0 });
}

describe('the lay of the land', () => {
  it('round home it is a plain to walk over, with a hill now and then', () => {
    expect(calm.length).toBeGreaterThan(3000);
    const highest = Math.max(...calm.map((c) => c.rise));
    expect(highest).toBeLessThan(20);
    expect(highest).toBeGreaterThan(3);
    expect(calm.filter((c) => c.rise > 0.5).length / calm.length).toBeLessThan(0.1);
    expect(calm.every((c) => c.ranges === 0)).toBe(true);
  });

  it('past it mountains stand on the horizon, and none straight out of the sea', () => {
    const ranges = wild.map((c) => c.ranges).sort((a, b) => a - b);
    expect(ranges[Math.floor(ranges.length * 0.99)]).toBeGreaterThan(40);
    expect(ranges.at(-1)).toBeGreaterThan(80);
    const sea = wild.filter((c) => c.sea);
    expect(sea.length).toBeGreaterThan(100);
    expect(sea.every((c) => c.ranges === 0)).toBe(true);
    expect([wildness(0, 0), wildness(HOME_CALM_INNER - 1, 0), wildness(LAIR_SITE.x, LAIR_SITE.z), wildness(HOME_CALM_OUTER + 1, -HOME_CALM_OUTER - 1)]).toEqual([0, 0, 0, 1]);
    expect(LAIR_SITE, 'the dragon\'s plain is not where the dragon is').toEqual(blightHeartSite());
  });

  it('home is on dry land, flush with it, and no deep water is near', () => {
    let top = -Infinity;
    for (let x = -7; x <= 7; x++) for (let z = -7; z <= 7; z++) top = Math.max(top, computeHeight(noise2D, x, z).baseHeight);
    expect(HEARTH_Y).toBeLessThanOrEqual(Math.ceil(top) + 1);
    expect(HEARTH_Y).toBeGreaterThan(SEA_LEVEL);
    for (let r = 0; r <= 80; r += 2) for (let a = 0; a < 8; a++) expect(oceanBlend(computeHeight(noise2D, Math.cos(a * Math.PI / 4) * r, Math.sin(a * Math.PI / 4) * r).continent), `${r} m out`).toBeLessThan(0.5);
  });
});

describe('the shore', () => {
  const at = (base, n, t) => oceanGroundY(base, n, OCEAN_CONTINENT_THRESHOLD - OCEAN_FULL_SPAN * t);
  it('comes down to a beach, runs on as a shelf a wader can cross, and falls to a bed 18 to 22 m down', () => {
    for (const base of [40, 50, 58]) for (const n of [-0.1, 0, 0.5, 1, 1.1]) {
      expect(at(base, n, 0), 'the land breaks off at the shore').toBe(base);
      expect(at(base, n, 0.35)).toBeLessThan(SEA_LEVEL + 3);
      expect(at(base, n, 0.55)).toBeGreaterThan(SEA_LEVEL - 4);
      expect(SEA_LEVEL - at(base, n, 1)).toBeGreaterThanOrEqual(18);
      expect(SEA_LEVEL - at(base, n, 3)).toBeLessThanOrEqual(22);
      for (let t = 0.01; t <= 1; t += 0.01) expect(at(base, n, t)).toBeLessThanOrEqual(at(base, n, t - 0.01) + 1e-9);
    }
    expect(at(25.5, 0.5, 0.3), 'a river\'s bed rises over the beach').toBeLessThanOrEqual(25.5);
  });
});

describe('the ground a player sees and steps on', () => {
  it('is sand at the water', () => {
    expect(surfaceBlockAt(-400, -400).surfaceY, 'SETUP: the column is no beach any more').toBeLessThan(BEACH_BAND_TOP);
    expect(surfaceBlockAt(-400, -400).surfaceBlock).toBe(4);
  });

  it('feet and blows down in a cave are on rock, whatever grows on the hill over it', () => {
    const floors = homeCaves(climateNoise()).flatMap((c) => [c.nodes[c.gallery], c.nodes[c.hall]]);
    expect(floors.length).toBeGreaterThan(0);
    expect(new Set(floors.map((n) => groundUnderfoot(n.x, n.y, n.z, true)))).toEqual(new Set(['stone']));
  });

  // A step in a cave, a hall or one's own house was heard as the grass of the land over or under it.
  it('a foot treads on what is under it: the land on its top, its soil and then its rock below, the village\'s flags, and whatever was built', () => {
    const under = (x, z, deep, roofed) => groundUnderfoot(x + 0.5, surfaceBlockAt(x, z).groundY - deep, z + 0.5, roofed);
    expect([under(60, 60, 0), under(200, 232, 0), under(0, 0, 0)]).toEqual(['grass', 'snow', 'stone']);
    expect([under(60, 60, 3), under(60, 60, 3, true), under(60, 60, 20)], 'a hole, a cave as deep, and far down').toEqual(['dirt', 'stone', 'stone']);
    const y = surfaceBlockAt(60, 60).surfaceY + 1;
    useGameStore.setState({ worldBlocks: new Map([[`60_${y}_60`, 6], [`63_${y}_60`, 3]]) });
    expect(groundUnderfoot(60.5, y + 1.05, 60.5)).toBe('wood');
    expect(groundUnderfoot(61.2, y + 1.05, 60.5), 'its middle is past the edge').toBe('wood');
    expect(groundUnderfoot(63.5, y + 1.05, 60.5)).toBe('stone');
    useGameStore.setState({ worldBlocks: new Map() });
  });

  it('is of the biome its climate makes it: every one of the ten is somewhere, and the coast is its own', () => {
    const seen = new Set();
    for (let t = 0; t <= 1; t += 0.05) for (let m = 0; m <= 1; m += 0.05) for (const c of [-0.2, 0.3]) seen.add(pickBiome(t, m, c).name);
    expect(seen.size).toBe(10);
    expect([pickBiome(0.1, 0.9, 0.3), pickBiome(0.9, 0.1, 0.3), pickBiome(0.55, 0.75, -0.2), pickBiome(0.55, 0.75, 0.5)].map((b) => b.name)).toEqual(['snow', 'desert', 'swamp', 'forest']);
  });

  it('takes its biome\'s hue and no darkness with it, and a corner takes the light\'s hue and is never black', () => {
    const bright = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    for (let i = 0; i < 10; i++) expect(bright(BIOME_TINT.slice(i * 3, i * 3 + 3))).toBeCloseTo(1, 6);
    for (const light of [[0.4, 0.6, 1], [0.1, 0.04, 0.05], [0, 0, 0]]) expect(bright(aoFloorColor(light, [0, 0, 0]))).toBeCloseTo(0.55, 9);
    const blue = aoFloorColor([0.4, 0.6, 1], [0, 0, 0]);
    expect(blue[2]).toBeGreaterThan(blue[0]);
  });
});
