import { describe, expect, it } from 'vitest';
import { roadWay } from '../robot/page/road.js';
import { makeSeededRandom } from '../../src/game/seededRandom.ts';
import { BEAM } from '../../src/missions/rift/site.ts';
import { toWorld } from '../../src/missions/sites.ts';
import { sitesHere } from '../../src/missions/ward.ts';
import type { MapsSite } from '../../src/missions/maps/places.ts';
import type { PupSite } from '../../src/missions/pup/where.ts';
import type { Frame } from '../../src/missions/sites.ts';
import type { Flat } from '../../src/types/place.ts';
import { blightHeartSite } from '../../src/world/blightHeart.ts';
import { homeCaves } from '../../src/world/caves/where.ts';
import { climateNoise, seedClimate, surfaceBlockAt } from '../../src/world/climate.ts';
import { WATCHTOWER } from '../../src/world/hubLayout.ts';
import { SEA_LEVEL } from '../../src/world/oceanProfile.ts';
import { nearestShrine } from '../../src/world/shrines.ts';
import { mintWorldSeed } from '../../src/world/worldMint.ts';

const ground = (p: Flat) => surfaceBlockAt(Math.round(p.x), Math.round(p.z)).groundY;

/** Where the story sends a player in the world that is open, by name. */
function places(): Record<string, Flat | undefined> {
  const s = sitesHere() as unknown as { bell: Frame; mirror: Frame; tower: Frame; rift: Frame; pup: PupSite | null; maps: MapsSite };
  const shrine = nearestShrine(0, 0, 40);
  return {
    'the slope by the forge': { x: 26, z: -4 }, 'the nearest cave': homeCaves(climateNoise())[0]?.nodes[0], 'the nearest shrine': shrine ? { x: shrine.worldX, z: shrine.worldZ } : undefined,
    'the Sunken Bell': toWorld(s.bell, 0.5, 12), 'the Mirror Shrine': toWorld(s.mirror, 0.5, 40), 'the pup\'s den': s.pup ?? undefined, 'the hollow log': s.pup?.points.at(-1),
    'the tower': toWorld(s.tower, 0, 40), 'the Rift\'s beam': toWorld(s.rift, BEAM.x, BEAM.z), 'the Blight Heart': blightHeartSite(), 'the pirates\' cove': s.maps.cove.oldMan,
  };
}

/** Walk from a to b by the robot's own way, a metre at a time: what it swam, and what stopped it. */
function walk(a: Flat, b: Flat, seed: number) {
  const up = [ground(a)];
  let at = a, swum = 0, walked = 0;
  for (; Math.hypot(b.x - at.x, b.z - at.z) > 4; walked++) {
    if (walked > 6000) return { at, stopped: 'it never came there' };
    const to = roadWay(at, b, seed) ?? b, d = Math.hypot(to.x - at.x, to.z - at.z) || 1, next = { x: at.x + (to.x - at.x) / d, z: at.z + (to.z - at.z) / d };
    up.push(Math.max(SEA_LEVEL - 1, ground(next)));
    if (ground(next) < SEA_LEVEL - 1) swum += 1;
    // Feet walk up 45 degrees, and a jump is two metres more (game/locomotion.ts).
    const rise = up[up.length - 1] - up[Math.max(0, up.length - 3)];
    if (rise > 4) return { at, stopped: `a wall, ${rise.toFixed(1)} m in two` };
    at = next;
  }
  return { walked, swum };
}

/** Three robots play one new land after a landing (tests/robot); this asks ten, in seconds, for what can be asked without playing. */
describe('in a land that New World makes, every place the story sends a player to is there, dry and reached on foot', () => {
  it.each(Array.from({ length: 10 }, (_, i) => i + 1))('land %i', (n) => {
    const seed = mintWorldSeed(makeSeededRandom(`land ${n}`));
    seedClimate(seed);
    // The first flight, off the watchtower's board into the wind before it: no hillside to land on at once.
    for (let d = 4; d <= 24; d += 4) expect(ground({ x: WATCHTOWER.tip.x - d, z: WATCHTOWER.z }), `land ${seed}: ${d} m before the board`).toBeLessThan(WATCHTOWER.y + WATCHTOWER.floor);
    let at: Flat = { x: 0, z: 0 };
    for (const [name, place] of Object.entries(places())) {
      if (!place) throw new Error(`land ${seed} has no place for ${name}`);
      expect(ground(place), `land ${seed}: ${name} is under water`).toBeGreaterThan(SEA_LEVEL);
      const way = walk(at, place, seed);
      expect(way, `land ${seed}: from ${JSON.stringify(at)} to ${name} at ${JSON.stringify({ x: place.x, z: place.z })}`).not.toHaveProperty('stopped');
      at = place;
    }
  });
});
