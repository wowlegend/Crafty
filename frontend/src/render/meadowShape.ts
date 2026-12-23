// The meadow's shapes and its thinning with distance (render/Meadow.jsx draws them; world/meadow.js places the clumps).
// Pure, so node tests drive it.
import { TIERS } from './quality.ts';
import { renderDistanceFor, type Tier } from './tierGovernor.ts';
import { CHUNK_SIZE } from '../world/chunkLayout.ts';

/** Blades in one clump, and the levels each blade is cut into below its tip. */
export const CLUMP_BLADES = 3;
const LEVELS = 3;
/** One blade's half-width at its root, in metres of a clump one metre tall; it narrows to a point at the tip. */
const HALF_WIDTH = 0.045;
/** How far a blade's root sits from the clump's centre, and how far its tip leans out beyond that. */
const ROOT_RING = 0.05;
const LEAN = 0.22;
/** Each blade's height as a share of the clump's, so a clump is ragged, not a cut hedge. */
const BLADE_HEIGHTS = [1, 0.78, 0.9];

/**
 * One clump: three tapered blades turned a third of a circle apart, each leaning out and curving as it rises. The clump
 * is one metre tall; the shader scales it per clump. `bladeT` runs 0 at a root to 1 at a tip: the wind, the bend and
 * the root-to-tip shade all read it. Normals face across each blade; the materials bend them toward up.
 * @returns {{positions: Float32Array, normals: Float32Array, bladeT: Float32Array, indices: Uint16Array}}
 */
export function clumpGeometry() {
  const perBlade = LEVELS * 2 + 1;
  const positions = new Float32Array(CLUMP_BLADES * perBlade * 3);
  const normals = new Float32Array(CLUMP_BLADES * perBlade * 3);
  const bladeT = new Float32Array(CLUMP_BLADES * perBlade);
  const indices = new Uint16Array(CLUMP_BLADES * ((LEVELS - 1) * 6 + 3));
  let v = 0, ix = 0;
  for (let b = 0; b < CLUMP_BLADES; b++) {
    const yaw = (b / CLUMP_BLADES) * Math.PI * 2 + 0.4;
    const out = [Math.cos(yaw), Math.sin(yaw)];
    const across = [-out[1], out[0]];
    const height = BLADE_HEIGHTS[b % BLADE_HEIGHTS.length];
    const base = v;
    const put = (t: number, side: number) => {
      const reach = ROOT_RING + LEAN * t * t;
      const w = HALF_WIDTH * Math.pow(1 - t, 0.7) * side;
      positions.set([out[0] * reach + across[0] * w, t * height, out[1] * reach + across[1] * w], v * 3);
      normals.set([out[0], 0, out[1]], v * 3);
      bladeT[v] = t;
      v++;
    };
    for (let l = 0; l < LEVELS; l++) { const t = l / LEVELS; put(t, -1); put(t, 1); }
    put(1, 0);
    for (let l = 0; l < LEVELS - 1; l++) {
      const a = base + l * 2;
      indices.set([a, a + 1, a + 2, a + 1, a + 3, a + 2], ix);
      ix += 6;
    }
    const top = base + (LEVELS - 1) * 2;
    indices.set([top, top + 1, top + 2], ix);
    ix += 3;
  }
  return { positions, normals, bladeT, indices };
}

/**
 * The share of the meadow's layers drawn at `d` metres from the camera: all of them inside `near`, none past `end`,
 * thinning on a square between so the falloff is quick where blades are a few pixels tall. The shaders run the same curve
 * (`meadowDensityGLSL`), so a clump shrinks away as its layer leaves the drawn share.
 */
export function meadowDensity(d: number, { near, end }: { near: number; end: number }) {
  if (d <= near) return 1;
  if (d >= end) return 0;
  const f = (end - d) / (end - near);
  return f * f;
}

/**
 * The tier's meadow row, its `end` held inside the chunks loaded: on a coarse pointer the chunk radius stays the boot
 * tier's while the tier steps, and the meadow must not reach for chunks that are not there.
 */
export function meadowRow(tier: Tier, pinTier: Tier | null) {
  const row = TIERS[tier].meadow;
  const end = Math.min(row.end, renderDistanceFor(tier, pinTier) * CHUNK_SIZE);
  return { layers: row.layers, near: Math.min(row.near, end / 2), end };
}

/**
 * Layers a chunk draws when its nearest point is `d` metres away. `held` is how many it has: a chunk built for a lower tier
 * has fewer than the tier draws until the worker sends the rest (terrain.worker.js meadow_layers), and drawing past its
 * buffers draws nothing at all under WebGPU.
 */
export function layersAt(d: number, row: ReturnType<typeof meadowRow>, held = row.layers) {
  return Math.min(held, row.layers, Math.ceil(meadowDensity(d, row) * row.layers));
}

/** The distance in the ground plane from (x, z) to the nearest point of the square [x0, x0 + size] x [z0, z0 + size]. */
export function squareDistance(x: number, z: number, x0: number, z0: number, size: number) {
  const dx = Math.max(x0 - x, 0, x - (x0 + size));
  const dz = Math.max(z0 - z, 0, z - (z0 + size));
  return Math.hypot(dx, dz);
}

/** The shaders' copy of meadowDensity, `fade` being (layers, near, end). */
export const meadowDensityGLSL = `
float meadowDensity(float d, vec3 fade) {
  float f = clamp((fade.z - d) / (fade.z - fade.y), 0.0, 1.0);
  return f * f;
}`;
