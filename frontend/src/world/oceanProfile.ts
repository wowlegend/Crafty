// Ocean + coastline profile (World-Design M2). The worldgen shoreline used three magic literals
// (28 the water line, 30 the beach band, 12+n*12 the seabed). This names them + deepens the
// seabed so oceans become a DIVABLE place. Pure math (no state) -> the worker imports + uses it.
//
// SEA_LEVEL (28) and BEACH_BAND_TOP (30) are TWO SEPARATE consts on purpose: water fills up to
// SEA_LEVEL, and sand renders up to BEACH_BAND_TOP, so the 28->30 gap IS the visible shoreline
// (a thin sand beach above the waterline). Do NOT unify them.

export const SEA_LEVEL = 28;        // water fills y <= SEA_LEVEL; foliage only at surfaceY > SEA_LEVEL
export const BEACH_BAND_TOP = 30;   // surfaceY < BEACH_BAND_TOP renders as sand (the beach band)
export const DEEP_FLOOR = 6;        // deepest seabed -> max divable depth = SEA_LEVEL - DEEP_FLOOR = 22

/**
 * Does the sea fill the cell at height `y` of a column whose surface block is at `surfaceY`? The terrain worker fills
 * with this, and `isSeaColumn` is derived from it, so the voxels and the main thread's "is this column under water"
 * (climate.ts: the wind bed, the far-field ring) are one fact. A column whose surface IS the sea level is dry sand:
 * nothing lies above it up to SEA_LEVEL.
 */
export function seaFillsCell(y: number, surfaceY: number) {
  return y > surfaceY && y <= SEA_LEVEL;
}

/** Is the column under water: does the sea fill the cell just above its surface? */
export function isSeaColumn(surfaceY: number) {
  return seaFillsCell(surfaceY + 1, surfaceY);
}

// The ocean blend: as `continent` falls below the threshold, the surface lerps from the land
// baseHeight down toward the deep seabed over a transition band (the shore -> deep ramp).
// De-island (Kevin "seemingly on an island") EXECUTED in W2-T7 (2026-06-17): the threshold dropped
// -0.15 -> -0.35 to push every coastline outward, paired with a lower continent-noise frequency in
// heightAt.ts (0.002 -> 0.0011, bigger landmasses). Measured (seed 12345): nearest deep water moved
// from 27m to 98m (8-cardinal). OCEAN_FULL_SPAN (the shore->deep RAMP width) is unchanged — it's a
// separate concern from WHERE the shore sits; the ramp now runs continent [-0.50, -0.35].
export const OCEAN_CONTINENT_THRESHOLD = -0.35;
export const OCEAN_FULL_SPAN = 0.3; // continent in [thr - SPAN, thr] = shore -> full-ocean (ramp width)
// THE SHELF. A straight ramp from a hill to the deep crossed the waterline at 45 degrees: no beach to stand on and no
// shallows to see into. The land comes down to a beach, the beach runs on under the water as a shelf a wader can cross,
// and only then does the bed fall away.
/** Where on the ramp (0 land, 1 deep) the beach begins and the shelf ends. */
export const SHELF = [0.25, 0.62] as const;
/** The beach's top over the water and the shelf's edge under it, metres. */
export const SHELF_RISE = 2.2;
export const SHELF_DROP = 2.8;

export function oceanBlend(continent: number) {
  return Math.min(1, Math.max(0, (OCEAN_CONTINENT_THRESHOLD - continent) / OCEAN_FULL_SPAN));
}

// Surface height in the OCEAN branch only (the worker keeps `floor(baseHeight)` for land). At
// full ocean the seabed = DEEP_FLOOR + n*4 (∈ [6,10]) -> depth = SEA_LEVEL - seabed ∈ [18,22].
// At the threshold (blend 0) it returns floor(baseHeight), continuous with the land branch.
export function oceanSurfaceY(baseHeight: number, n: number, continent: number) {
  return Math.floor(oceanGroundY(baseHeight, n, continent));
}

/** The ocean branch's ground before it is floored to a cell: what the smooth ground (World W2) passes through. */
export function oceanGroundY(baseHeight: number, n: number, continent: number) {
  const t = oceanBlend(continent);
  // Clamp n to [0,1] for the seabed: the worldgen `n` overshoots to ~[-0.1,1.1] (the +noise*0.1
  // octave), which would otherwise push the deepest seabed to y5 (depth 23). Clamping keeps the
  // divable depth STRICTLY 18-22 (seabed ∈ [6,10]) — a predictable, bounded basin.
  const swell = Math.min(1, Math.max(0, n));
  const seabed = DEEP_FLOOR + swell * 4;
  // The shelf rolls a little with the land's own noise, so the waterline wanders and bars and pools form. A river's bed
  // comes in lower than the beach and keeps its level.
  const roll = (swell - 0.5) * 1.6;
  const top = Math.min(baseHeight, SEA_LEVEL + SHELF_RISE + roll), edge = Math.min(baseHeight, SEA_LEVEL - SHELF_DROP + roll);
  const [a, b] = SHELF;
  if (t < a) return baseHeight + (top - baseHeight) * ease(t / a);
  if (t < b) return top + (edge - top) * ((t - a) / (b - a));
  return edge + (seabed - edge) * ease((t - b) / (1 - b));
}

/** The baseHeight whose oceanGroundY is `ground`, or null out where the shelf has taken the land over. */
export function baseForGround(ground: number, n: number, continent: number) {
  const t = oceanBlend(continent);
  if (t === 0) return ground;
  const e = ease(t / SHELF[0]);
  if (t >= SHELF[0] || e > 0.9) return null;
  const top = SEA_LEVEL + SHELF_RISE + (Math.min(1, Math.max(0, n)) - 0.5) * 1.6;
  return ground <= top ? ground : (ground - top * e) / (1 - e);
}

const ease = (s: number) => s * s * (3 - 2 * s);
