// Whether the sea may be left out of the picture (world/waterSight.ts), against rays sent finely over the same land.
import { describe, expect, it } from 'vitest';
import { PerspectiveCamera } from 'three';
import { SEA_LEVEL } from '../../src/world/oceanProfile.ts';
import { buildWaterMap, waterMapOrigin, WATER_FAR_STEP, WATER_MAP_SIZE, WATER_NEAR_STEP } from '../../src/world/waterMap.ts';
import { WaterSight } from '../../src/world/waterSight.ts';
import { makeWorldNoise } from '../../src/world/worldNoise.ts';
import { columnSurface } from '../../src/world/columnSurface.ts';

const { noise2D } = makeWorldNoise(12345);
const eye = new PerspectiveCamera(60, 2, 0.1, 3000);
/** Looks along `way` (0 toward +z, a quarter turn toward +x), `up` radians over the level. */
function look(x: number, y: number, z: number, way: number, up = 0) {
  eye.position.set(x, y, z);
  eye.lookAt(x + Math.sin(way) * Math.cos(up), y + Math.sin(up), z + Math.cos(way) * Math.cos(up));
  return eye;
}
function sightAt(x: number, z: number) {
  const sight = new WaterSight(), maps = ([['near', WATER_NEAR_STEP], ['far', WATER_FAR_STEP]] as const).map(([level, step]) => {
    const o = waterMapOrigin(x, z, step), map = { ...buildWaterMap(noise2D, o.x, o.z, step), step };
    sight.take(level, map);
    return map;
  });
  /** The ground over the water, metres, by the nearest height either map has. */
  const top = (px: number, pz: number) => {
    for (const m of maps) {
      const i = Math.round((px - m.originX) / m.step), j = Math.round((pz - m.originZ) / m.step);
      if (i >= 0 && j >= 0 && i < WATER_MAP_SIZE && j < WATER_MAP_SIZE) return m.tops[j * WATER_MAP_SIZE + i]! / 10;
    }
    return null;
  };
  return { sight, top };
}

describe('what is known of the water in sight', () => {
  it('never misses any that is there, all round, from many places of the real land', () => {
    let hidden = 0, seen = 0;
    for (const [cx, cz] of [[0, 0], [900, -700], [-1300, 400], [2600, 1900]] as const) {
      const { sight, top } = sightAt(cx, cz);
      for (let n = 0; n < 24; n++) {
        const x = cx + Math.sin(n * 2.4) * n * 14, z = cz + Math.cos(n * 2.4) * n * 14, stands = top(x, z)!;
        const up = Math.max(stands, 0) + [2, 4, 9][n % 3]!, y = SEA_LEVEL + up;
        for (let k = 0; k < 6; k++) sight.seen(look(x, y, z, 0), SEA_LEVEL); // a frame looks at some of the ways
        for (let w = 0; w < 180; w++) {
          const way = (w / 180) * 2 * Math.PI, dx = Math.sin(way), dz = Math.cos(way);
          let over = -Infinity, water = 0;
          for (let d = 1; d < 1400 && !water; d += 1 + d * 0.004) {
            const t = top(x + dx * d, z + dz * d);
            if (t === null) break;
            if (t < 0 && -up / d > over) water = d;
            over = Math.max(over, (t - up) / d);
          }
          if (water) { seen++; expect(sight.seen(look(x, y, z, way), SEA_LEVEL), `water ${Math.round(water)} m from (${Math.round(x)}, ${Math.round(z)}), ${Math.round((way * 180) / Math.PI)} degrees round`).toBe(true); }
          else if (!sight.seen(look(x, y, z, way), SEA_LEVEL)) hidden++;
        }
      }
    }
    expect(seen, 'SETUP: some of them see the sea').toBeGreaterThan(200);
    expect(hidden, 'and it is left out for others').toBeGreaterThan(1000);
  });

  it('is there for whoever looks down from high up, turned any way, for an eye under the land, and before the maps have come', () => {
    let at: [number, number] | null = null;
    for (let x = -1500; x < 1500 && !at; x += 25) if (columnSurface(noise2D, x, 300).groundY < SEA_LEVEL - 4) at = [x, 300];
    const [x, z] = at!, { sight } = sightAt(x, z);
    for (let w = 0; w < 8; w++) for (const down of [-0.1, -0.8, -1.4]) expect(sight.seen(look(x, SEA_LEVEL + 60, z, w, down), SEA_LEVEL)).toBe(true);
    const inland = sightAt(0, 0);
    expect(inland.sight.seen(look(0, SEA_LEVEL - 10, 0, 1), SEA_LEVEL), 'in a cave').toBe(true);
    expect(new WaterSight().seen(look(0, 90, 0, 1), SEA_LEVEL), 'no maps yet').toBe(true);
  });
});
