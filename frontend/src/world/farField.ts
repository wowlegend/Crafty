// farField.js — THE FAR HORIZON: a flat-shaded heightfield ring beyond the loaded chunks.
// Spec: docs/superpowers/specs/2026-09-22-crafty-far-horizon-design.md (EXTERNAL-BASELINE runner-up #1).
//
// Past the loaded square (72 m at high) the world used to end in fog over sky colour. This builds land and sea out to
// FAR_OUTER, and the horizon ring on to HORIZON_OUTER, from the SAME column sampler the game already uses
// (climate.surfaceBlockAt -> heightAt.computeHeight), so it is the real world's silhouette, not a painted one.
//
// Pure: the sampler and the tile colours are injected, so a test drives synthetic worlds. The component that
// draws it is world/FarFieldView.tsx.
//
// The ring sits AT the true surface: it never has to hide under real terrain, because its fragment shader
// discards every fragment over a loaded chunk (world/loadedChunks.js, QUEUE R3.9). A fixed sink was tried first
// and could not be right — the sink must be deep exactly where a chunk IS loaded, and that set moves.
import * as THREE from 'three';
import { BIOME_TINT, BIOME_ID, groundBiomeId, type BiomeName, type Rgb } from './biomeTable.ts';
import { BLOCK_ID, type BlockId } from './blockIds.ts';
import type { SurfaceHere } from './climate.ts';
import type { TileStack } from './proceduralTextures.ts';
import { BIOME_TINTED_BLOCKS } from './terrainTint.ts';
import { SEA_LEVEL, WAVES } from './oceanProfile.ts';
import { aboveTreeLine } from './columnSurface.ts';
import { RIVER_WATER_STRENGTH, type River } from './heightAt.ts';

/** A column as the ring reads it (world/climate.js farSurfaceAt). A test's synthetic world may leave out the last two. */
export type FarSurface = Omit<SurfaceHere, 'n' | 'groundY'> & Partial<Pick<SurfaceHere, 'n' | 'groundY'>>;
/** Each block layer's mean colour, linear. */
export type LayerMeans = readonly Rgb[];

/**
 * How far below sea level far WATER sits: just past the deepest trough the Gerstner sum can reach, so where the
 * ocean plane (render/Ocean.jsx) covers it no flat patch pokes through a trough. Derived from the wave table.
 */
export const FAR_WATER_SINK = WAVES.reduce((sum, w) => sum + w[3], 0) + 0.1;
/** Outer radius of the near ring, metres; the horizon ring (below) carries the land on from here. */
export const FAR_OUTER = 420;
/** The centre snaps to this grid, so the ring is rebuilt only when the player crosses a cell — never swims. */
export const FAR_RECENTRE = 32;
/** Rings (radial) x sectors (angular) at the shipped density. */
export const FAR_RINGS = 40;
export const FAR_SECTORS = 160;

// THE HORIZON RING (World W1): beyond the near ring, out to where a range 2.5 km away still stands over the haze. It
// re-centres on a coarse grid, so it is rebuilt about once every 256 m walked, and it is built a few rings a frame
// (FarFieldView.tsx), so the rebuild costs no frame more than a few milliseconds even on an iPad. Its own hole is punched
// round the NEAR ring's centre at FAR_OUTER, so the two never overlap; its inner radius reaches far enough in that no
// position of the two centres leaves a gap between them (horizonInnerRadius).
/** Outer radius of the horizon ring, metres. The camera's far plane (GameScene.jsx) sits past it. */
export const HORIZON_OUTER = 2600;
export const HORIZON_RECENTRE = 256;
export const HORIZON_RINGS = 56;
export const HORIZON_SECTORS = 224;
/** How far below the surface the near ring's outer skirt hangs, so a coarser horizon surface behind it shows no crack. */
export const FAR_SKIRT = 40;

/**
 * The horizon ring's inner radius. Both centres snap to cell middles of grids anchored at the origin, and the horizon
 * cell is a whole number of near cells, so the near cell holding the player lies inside the horizon cell and the two
 * centres sit at most ((HORIZON_RECENTRE - FAR_RECENTRE)/2)*sqrt2 apart. The near ring's outer circle is therefore at
 * least FAR_OUTER less that from the horizon centre: starting there, the horizon ring reaches under the near ring's
 * edge in every direction.
 */
export function horizonInnerRadius(step = HORIZON_RECENTRE, nearStep = FAR_RECENTRE) {
  return Math.max(0, FAR_OUTER - ((step - nearStep) / 2) * Math.SQRT2 - 2);
}
/** Radial spacing exponent: fine near the loaded edge, coarse toward the horizon. */
const RADIAL_POW = 1.7;

/**
 * How much of each biome's ground reads as tree canopy from a distance (0..1). The near terrain has real
 * trees; at 200 m what survives of them is a darker, higher silhouette. An impostor's approximation, stated
 * as data so it can be tuned in one place.
 */
export const FAR_CANOPY: Readonly<Record<BiomeName, number>> = {
  forest: 0.85, jungle: 0.9, taiga: 0.6, snow: 0.35, swamp: 0.25, plains: 0.15, meadow: 0.1,
  savanna: 0.1, desert: 0, mesa: 0,
};
/** Canopy height at full coverage, metres. */
export const FAR_CANOPY_HEIGHT = 5;
/** The ocean plane's own colour (render/Ocean.jsx), linear — so far sea and near sea agree. */
export const FAR_WATER_LINEAR = new THREE.Color('#10BCC6').toArray() as Rgb;

/** Water shallower than this shows the sand under it, metres, and how much of it at the water's edge. */
const SHOAL_M = 6;
const SHOAL_TINT = 0.9;

const TINTED: ReadonlySet<BlockId> = new Set(BIOME_TINTED_BLOCKS.map((b) => BLOCK_ID[b]));

/**
 * Whether a column's surface carries trees, read off the worker's flora branches (terrain.worker.js): grass in
 * every biome, pines on snow, and DIRT only in the swamp, whose droopy trees grow on the murky flats (QUEUE R3.8
 * — dirt was missing, so a far swamp read bare). The desert's cacti are too sparse to read at distance; stone
 * cliffs, beaches and dirt anywhere else stay bare.
 */
export function carriesCanopy(block: BlockId, biome: BiomeName) {
  return block === BLOCK_ID.grass || block === BLOCK_ID.snow || (block === BLOCK_ID.dirt && biome === 'swamp');
}

const CHUNK = 16;

/**
 * The ring's inner radius, measured from its (snapped) centre.
 *
 * The loaded square is `renderDistance` chunks each way around the player's CHUNK, so once streamed it always
 * covers the disk of radius renderDistance*16 around the player. The ring centre sits up to `slack` =
 * (step/2)*sqrt2 from the player (snapCentre picks the cell centre). The hole the ring leaves must lie INSIDE
 * that disk, or there is a band of nothing between the real terrain and the far field; inside it, the ring
 * would only be discarded fragment by fragment. inner = renderDistance*16 - slack.
 */
export function farInnerRadius(renderDistance: number, step = FAR_RECENTRE) {
  return Math.max(0, renderDistance * CHUNK - (step / 2) * Math.SQRT2);
}

/** The ring centre for a player position: the CENTRE of its FAR_RECENTRE grid cell. */
export function snapCentre(x: number, z: number, step = FAR_RECENTRE) {
  return { x: Math.floor(x / step) * step + step / 2, z: Math.floor(z / step) * step + step / 2 };
}

/**
 * Per-layer mean colour of the voxel texture array, LINEAR: each texel decoded with pow 2.2 exactly as the
 * terrain shader decodes it, then averaged — the colour a tile converges to at distance.
 */
export function layerMeanLinear(texture: Pick<TileStack, 'image'>): LayerMeans {
  const linear = Float64Array.from({ length: 256 }, (_, v) => Math.pow(v / 255, 2.2));
  const { width, height, depth, data } = texture.image;
  const n = width * height, per = n * 4, out: Rgb[] = [];
  for (let l = 0; l < depth; l++) {
    let r = 0, g = 0, b = 0;
    for (let i = 0; i < n; i++) {
      const o = l * per + i * 4;
      r += linear[data[o]]; g += linear[data[o + 1]]; b += linear[data[o + 2]];
    }
    out.push([r / n, g / n, b / n]);
  }
  return out;
}

/**
 * Is the column a river's water as the far field draws it? A river 20 to 40 metres across would fall between the
 * ring's vertices (16 m apart at the near ring's edge, about 70 m at the horizon), so a vertex within `reach` (half its
 * spacing) of a river's centre line draws water, and the river reads as an unbroken line to the horizon.
 */
export function farRiver(river: River | null, reach = 0) {
  return !!river && river.strength >= RIVER_WATER_STRENGTH && river.dist <= Math.max(river.halfWidth, reach);
}

/** A column's bare ground from afar, linear: its top block's mean colour in its biome's tint. */
export function farGround(s: FarSurface, means: LayerMeans): Rgb {
  const c = means[s.surfaceBlock] || means[BLOCK_ID.stone];
  if (!TINTED.has(s.surfaceBlock)) return c;
  const bi = groundBiomeId(s.biome, s.surfaceBlock) * 3;
  return [c[0] * BIOME_TINT[bi], c[1] * BIOME_TINT[bi + 1], c[2] * BIOME_TINT[bi + 2]];
}

/**
 * One column of the far field: its height (the ground, plus canopy) and linear colour. `lift` is the canopy's share of the
 * height, on land. `reach` is half the spacing of the vertices it stands for (farRiver).
 */
export function farColumn(s: FarSurface, means: LayerMeans, reach = 0): { y: number; lift?: number; r: number; g: number; b: number } {
  if (s.isWater || farRiver(s.river, reach)) {
    const w = FAR_WATER_LINEAR, sand = means[BLOCK_ID.sand];
    // Over a shallow bed the water shows its sand. The ring runs from this column straight up to the next one on land, and
    // where the first was open water's blue, the blue was drawn up every beach and cliff in tongues.
    const shoal = s.isWater && s.groundY !== undefined && s.groundY > SEA_LEVEL - SHOAL_M && sand ? SHOAL_TINT * Math.min(1, 1 - (SEA_LEVEL - s.groundY) / SHOAL_M) : 0;
    const c = shoal > 0 ? w.map((v, k) => v + (sand[k] - v) * shoal) : w;
    return { y: SEA_LEVEL - FAR_WATER_SINK, r: c[0], g: c[1], b: c[2] };
  }
  const bi = BIOME_ID[s.biome] ?? 0;
  const tint = [BIOME_TINT[bi * 3], BIOME_TINT[bi * 3 + 1], BIOME_TINT[bi * 3 + 2]];
  const ground = farGround(s, means);
  const leaves = means[BLOCK_ID.leaves];
  // No canopy above the tree line (world/columnSurface.js), where the worker grows nothing. A sampler that gives no
  // height noise `n` (the synthetic worlds of the tests) is read at the line's middle.
  const bare = aboveTreeLine(s.surfaceY, s.n ?? 0.5);
  const cov = !bare && carriesCanopy(s.surfaceBlock, s.biome) ? (FAR_CANOPY[s.biome] || 0) : 0;
  const c = [0, 1, 2].map((k) => ground[k] * (1 - cov) + leaves[k] * tint[k] * cov);
  // The ground as the smooth surface draws it (World W2: through groundY + 0.5 at a column's centre), so the far hills
  // are as smooth as the near ones and meet them without a step; a sampler with no groundY reads its top cell's face.
  const groundTop = s.groundY === undefined ? s.surfaceY + 1 : s.groundY + 0.5;
  return { y: groundTop + cov * FAR_CANOPY_HEIGHT, lift: cov * FAR_CANOPY_HEIGHT, r: c[0], g: c[1], b: c[2] };
}

// THE SEAM, FROM THE AIR. The canopy's height stood the ring up to 5 m over the loaded land's edge, and from a kite the
// sky shone through under it, a white band round the whole square. So near the square the ring is bare ground and a
// little under the land's own: from anywhere above, the land's edge then covers the seam. Only near it: a lower tier's
// square is smaller, and past it the forests stand as they did.
const SEAM_FADE_M = 45;
const SEAM_UNDER_M = 0.8;
/** The furthest from the ring's centre that the loaded land's edge can be: the square's corner, the two centres apart. */
export function seamRadius(renderDistance: number, step = FAR_RECENTRE) {
  return ((renderDistance + 1) * CHUNK + step / 2) * Math.SQRT2;
}
/** How much lower than farColumn's height the ring sits `r` metres out, for a column whose canopy is `lift` tall. */
export function seamDrop(r: number, lift: number, seam: number) {
  if (!(seam > 0)) return 0;
  const t = Math.min(1, Math.max(0, (r - seam) / SEAM_FADE_M));
  return (1 - t * t * (3 - 2 * t)) * (lift + SEAM_UNDER_M);
}

/** A ring's vertices, three numbers each. */
export interface RingArrays { positions: Float32Array; colors: Float32Array; normals: Float32Array }
export interface RingArgs {
  cx: number; cz: number; r0: number; r1: number; rings?: number; sectors?: number;
  sample(x: number, z: number): FarSurface;
  means: LayerMeans;
  out?: RingArrays; skirt?: number; seam?: number;
}

/**
 * The ring's geometry around (cx, cz): `rings` radii from r0 to r1 (geometric spacing) x `sectors` angles,
 * stitched into one indexed triangle list.
 */
/** @internal No game code calls it; only its tests do (registry REVIEW:w2g:test-only-exports). */
export function farFieldGeometry({ cx, cz, r0, r1, rings = FAR_RINGS, sectors = FAR_SECTORS, sample, means, seam }: Omit<RingArgs, 'out' | 'skirt'>) {
  const { positions, colors } = farFieldVertices({ cx, cz, r0, r1, rings, sectors, sample, means, seam });
  return { positions, colors, index: farFieldIndex(rings, sectors) };
}

/**
 * The ring's vertices, written INTO `out` when given (QUEUE R3.10: a rebuild on every 32 m cell crossing used
 * to allocate two 19k-float arrays and three BufferAttributes; the component now keeps one set and refills it).
 * With `skirt` > 0 one more row follows the outer ring: the same points, `skirt` metres lower, so the ring's edge
 * hangs a wall down behind it (rings + 1 rows in all; index it with farFieldIndex(rings + 1, sectors)).
 * `seam` (seamRadius) lowers the ring where the loaded land's edge can be; 0 for a ring that meets none.
 */
export function farFieldVertices(args: RingArgs) {
  const steps = farFieldVertexSteps(args);
  let r = steps.next();
  while (!r.done) r = steps.next();
  return r.value;
}

/**
 * farFieldVertices one ring row at a time: a generator that yields after each row.
 * FarFieldView.tsx runs a few rows a frame, so a rebuild is spread over frames instead of landing in one.
 */
export function* farFieldVertexSteps({ cx, cz, r0, r1, rings = FAR_RINGS, sectors = FAR_SECTORS, sample, means, out, skirt = 0, seam = 0 }: RingArgs): Generator<number, RingArrays> {
  const rows = skirt > 0 ? rings + 1 : rings;
  const positions = out?.positions || new Float32Array(rows * sectors * 3);
  const colors = out?.colors || new Float32Array(rows * sectors * 3);
  const normals = out?.normals || new Float32Array(rows * sectors * 3);
  let v = 0;
  for (let i = 0; i < rings; i++) {
    const r = r0 + (r1 - r0) * Math.pow(i / (rings - 1), RADIAL_POW);
    const rNext = r0 + (r1 - r0) * Math.pow(Math.min(1, (i + 1) / (rings - 1)), RADIAL_POW);
    const reach = Math.max((Math.PI * 2 * r) / sectors, rNext - r) / 2;
    for (let j = 0; j < sectors; j++) {
      const a = (j / sectors) * Math.PI * 2;
      const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      const col = farColumn(sample(x, z), means, reach);
      positions[v] = x; positions[v + 1] = col.lift === undefined ? col.y : col.y - seamDrop(r, col.lift, seam); positions[v + 2] = z;
      colors[v] = col.r; colors[v + 1] = col.g; colors[v + 2] = col.b;
      v += 3;
    }
    yield i;
  }
  if (skirt > 0) {
    const last = (rings - 1) * sectors * 3;
    for (let j = 0; j < sectors * 3; j += 3) {
      positions[v + j] = positions[last + j]; positions[v + j + 1] = positions[last + j + 1] - skirt; positions[v + j + 2] = positions[last + j + 2];
      colors[v + j] = colors[last + j]; colors[v + j + 1] = colors[last + j + 1]; colors[v + j + 2] = colors[last + j + 2];
    }
  }
  ringNormals(positions, normals, cx, cz, rings, sectors, skirt);
  return { positions, colors, normals };
}

/**
 * Smooth normals for a built ring, so far hills shade as smoothly as the near ground does rather than in facets tens of
 * metres across. A vertex's normal is the cross of its central differences along the sector (wrapping) and along the
 * radius (one-sided at the first and last ring), which is up-facing on any ground the ring can carry. The skirt row
 * faces the centre, flat, as its wall does.
 */
export function ringNormals(positions: Float32Array, normals: Float32Array, cx: number, cz: number, rings: number, sectors: number, skirt = 0) {
  const at = (i: number, j: number) => (i * sectors + ((j + sectors) % sectors)) * 3;
  for (let i = 0; i < rings; i++) {
    const inner = Math.max(0, i - 1), outer = Math.min(rings - 1, i + 1);
    for (let j = 0; j < sectors; j++) {
      const a = at(i, j - 1), b = at(i, j + 1), c = at(inner, j), d = at(outer, j);
      const tx = positions[b] - positions[a], ty = positions[b + 1] - positions[a + 1], tz = positions[b + 2] - positions[a + 2];
      const rx = positions[d] - positions[c], ry = positions[d + 1] - positions[c + 1], rz = positions[d + 2] - positions[c + 2];
      // Angle runs from +x toward +z and radius outward, so (along the sector) x (along the radius) points up.
      const nx = ty * rz - tz * ry, ny = tz * rx - tx * rz, nz = tx * ry - ty * rx;
      const l = Math.hypot(nx, ny, nz) || 1;
      const v = at(i, j);
      normals[v] = nx / l; normals[v + 1] = ny / l; normals[v + 2] = nz / l;
    }
  }
  if (skirt > 0) {
    for (let j = 0; j < sectors; j++) {
      const v = at(rings, j);
      const dx = cx - positions[v], dz = cz - positions[v + 2], l = Math.hypot(dx, dz) || 1;
      normals[v] = dx / l; normals[v + 1] = 0; normals[v + 2] = dz / l;
    }
  }
}

/**
 * The ring's triangles: a function of its resolution alone, so the component builds it ONCE. With `skirt` > 0 the band
 * from the outer ring down to the skirt row (farFieldVertices) follows. The material culls back faces, so the ring is
 * wound to face the sky and the skirt to face its centre, where the player stands: angle runs from +x toward +z, which
 * is clockwise seen from above, so (a, b, c) with b the next angle and c the next radius is counter-clockwise.
 */
export function farFieldIndex(rings = FAR_RINGS, sectors = FAR_SECTORS, skirt = 0) {
  const bands = skirt > 0 ? rings : rings - 1;
  const index = new Uint32Array(bands * sectors * 6);
  let k = 0;
  for (let i = 0; i < bands; i++) {
    const wall = i === rings - 1; // the skirt band: c and d hang straight below a and b
    for (let j = 0; j < sectors; j++) {
      const a = i * sectors + j, b = i * sectors + ((j + 1) % sectors);
      const c = a + sectors, d = b + sectors;
      if (wall) { index[k++] = a; index[k++] = c; index[k++] = b; index[k++] = b; index[k++] = c; index[k++] = d; }
      else { index[k++] = a; index[k++] = b; index[k++] = c; index[k++] = b; index[k++] = d; index[k++] = c; }
    }
  }
  return index;
}
