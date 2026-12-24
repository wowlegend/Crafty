// oceanProfile.ts: the sea's level, its shore and its bed.

/** Water fills a column up to and with this cell. */
export const SEA_LEVEL = 28;
/** Ground under this height is sand, so the beach stands a little out of the water. */
export const BEACH_BAND_TOP = 30;
/** The deepest ground of the sea: a dive is 22 m at most. */
export const DEEP_FLOOR = 6;

/**
 * Does the sea fill the cell at height `y` of a column whose surface block is at `surfaceY`? The terrain worker fills
 * with this, and the page asks whether a column is under water by it (`isSeaColumn`). A column whose surface IS the sea level is dry sand:
 * nothing lies above it up to SEA_LEVEL.
 */
export function seaFillsCell(y: number, surfaceY: number) {
  return y > surfaceY && y <= SEA_LEVEL;
}

/** Is the column under water: does the sea fill the cell just above its surface? */
export function isSeaColumn(surfaceY: number) {
  return seaFillsCell(surfaceY + 1, surfaceY);
}

// As `continent` falls below the threshold the ground goes from the land's own height down to the seabed, over a span of it.
export const OCEAN_CONTINENT_THRESHOLD = -0.35;
export const OCEAN_FULL_SPAN = 0.3;
// The shelf. A straight ramp from a hill to the deep crossed the waterline at 45 degrees: no beach to stand on and no
// shallows to see into. The land comes down to a beach, the beach runs on under the water as a shelf a wader can cross,
// and only then does the bed fall away.
/** Where on the ramp (0 land, 1 deep) the beach begins and the shelf ends. */
const SHELF = [0.25, 0.62] as const;
/** The beach's top over the water and the shelf's edge under it, metres. */
const SHELF_RISE = 2.2;
const SHELF_DROP = 2.8;

/** How far out a column is: 0 on land, 1 over the deep. */
export function oceanBlend(continent: number) {
  return Math.min(1, Math.max(0, (OCEAN_CONTINENT_THRESHOLD - continent) / OCEAN_FULL_SPAN));
}

/** The ground of a sea column, before it is floored to a cell. On the shore it is the land's own height. */
export function oceanGroundY(baseHeight: number, n: number, continent: number) {
  const t = oceanBlend(continent);
  // `n` runs a tenth past 0 and 1, and the bed must not.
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
