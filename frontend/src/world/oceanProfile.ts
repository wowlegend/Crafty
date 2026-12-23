// Ocean + coastline profile (World-Design M2). The worldgen shoreline used three magic literals
// (28 the water line, 30 the beach band, 12+n*12 the seabed). This names them + deepens the
// seabed so oceans become a DIVABLE place. Pure math (no state) -> the worker imports + uses it.
//
// SEA_LEVEL (28) and BEACH_BAND_TOP (30) are TWO SEPARATE consts on purpose: water fills up to
// SEA_LEVEL, and sand renders up to BEACH_BAND_TOP, so the 28->30 gap IS the visible shoreline
// (a thin sand beach above the waterline). Do NOT unify them.
import type { Point, Triple } from '../types/place.ts';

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
// from 27m to 98m (8-cardinal). The ocean-depth/ocean-coast/hearth capture cameras were re-posed to
// the new coast in the same slice. OCEAN_FULL_SPAN (the shore->deep RAMP width) is unchanged — it's a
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

// --- W2 stylized-toon ocean SURFACE (summed Gerstner) ---
// World-space (x,z) in, height around SEA_LEVEL out. 4 summed Gerstner components with world-space
// phase (k.x*x + k.z*z) so the surface is CROSS-CHUNK coherent (no per-chunk reset) and the Ocean.jsx
// plane can be re-positioned under the camera without seams. `time` is the wave clock; the Ocean
// component FREEZES it to a fixed phase in capture mode for byte-stable frames. Pure (no THREE/state)
// -> unit-testable without GL. REPLACES the old voxel-water foam/depth bake (the mesher no longer
// emits water faces; this animated plane owns the whole ocean surface read).
// --- REAL-OCEAN SURFACE (true Gerstner, deep-water dispersion) ---
//
// Kevin, 2026-08-08: "make it more tropical and dynamic looking, its waves should be moving like real
// ocean." Two things were wrong, and the second one is why it never read as water.
//
// (1) IT WAS NOT GERSTNER. It was a sum of four sines with the name attached. A sine sum gives round
// symmetric swell; real water piles up toward the crest, so crests are SHARP and troughs are BROAD.
// That asymmetry is the single strongest "that is the sea" cue and it comes from HORIZONTAL
// displacement, which a height-only field cannot express at any amplitude.
//
// (2) THE DISPERSION WAS INVERTED. Deep-water waves travel at c = sqrt(g/k), so a long swell OUTRUNS
// short chop. The old table ran the other way -- 6.5m chop at 0.55, a 27m swell at 0.40 -- so the
// small stuff raced across the big stuff. Real seas never look like that, and no amount of colour
// tuning fixes it, because the eye reads relative motion before it reads hue. Speed is now DERIVED
// from wavelength rather than typed, so the relation cannot be broken by editing one row.
//
// Six components on a spread of headings: a dominant swell plus wind chop at an angle to it, which is
// what stops the surface reading as a repeating corduroy. World-space phase keeps it cross-chunk
// coherent so the plane can slide under the camera without a seam, and `time` is frozen by Ocean.jsx
// in capture mode, so every frame stays byte-stable.
export const GRAVITY = 9.81;
/** Scales real m/s into game-plausible motion. The DISPERSION RATIO between waves is preserved. */
export const WAVE_TIME_SCALE = 0.14;
/** Gerstner steepness Q. Sum of Q*k*A must stay <= 1 or the surface folds through itself. */
export const STEEPNESS = 1.0;

const _dispersion = (wl: number) => Math.sqrt(GRAVITY / ((Math.PI * 2) / wl)) * WAVE_TIME_SCALE;

// [dirX, dirZ, wavelength, amplitude] -- speed is DERIVED, never typed.
const _SPEC: readonly (readonly [dirX: number, dirZ: number, wavelength: number, amplitude: number])[] = [
  [1.0, 0.18, 34.0, 0.75],
  [0.82, -0.55, 21.0, 0.5],
  [0.45, 0.95, 13.0, 0.32],
  [-0.35, 0.9, 8.5, 0.2],
  [0.95, -0.3, 5.5, 0.12],
  [-0.7, -0.65, 3.5, 0.07]
];

/** Speed derived from the deep-water relation. */
export type Wave = readonly [dirX: number, dirZ: number, wavelength: number, amplitude: number, speed: number];
export const WAVES: readonly Wave[] = _SPEC.map(([dx, dz, wl, amp]) => [dx, dz, wl, amp, _dispersion(wl)]);

const _norm = (x: number, z: number) => {
  const l = Math.hypot(x, z) || 1;
  return [x / l, z / l] as const;
};

// Per-wave derived constants, precomputed ONCE. The surface is displaced on the GPU now (gerstnerGlsl,
// 9860eaa9); gerstnerDisplace/gerstnerNormal remain as the TESTED REFERENCE the generated shader is
// interpreted against (ocean-gpu-waves-gates) — they have no runtime caller. (gerstnerHeight had none either
// and was deleted, review #3 R4.7.)
const _WAVES_D = WAVES.map(([dx, dz, wl, amp, spd]) => {
  const [nx, nz] = _norm(dx, dz);
  const k = (Math.PI * 2) / wl;
  return { nx, nz, k, amp, spd, wa: k * amp };
});

/**
 * Full Gerstner vertex: where this parcel of water actually sits, horizontal displacement included.
 * Returns world (x, y, z). The x/z shift is what sharpens the crests -- see note (1) above.
 */
/** @internal The JS twin of a shader formula, for its parity test. */
export function gerstnerDisplace(x: number, z: number, time: number): Point {
  let dx = 0;
  let dz = 0;
  let h = 0;
  for (let i = 0; i < _WAVES_D.length; i++) {
    const w = _WAVES_D[i];
    const phase = w.k * (w.nx * x + w.nz * z) + time * w.spd * w.k;
    const c = Math.cos(phase);
    dx += STEEPNESS * w.amp * w.nx * c;
    dz += STEEPNESS * w.amp * w.nz * c;
    h += w.amp * Math.sin(phase);
  }
  return { x: x + dx, y: SEA_LEVEL + h, z: z + dz };
}

/**
 * Analytic normal of the DISPLACED surface -- this is what Fresnel, the glossy bands and the foam all
 * read off, so it has to describe the surface that is actually drawn.
 *
 * It is NOT the height-field gradient. That form is only correct when the sample point does not move,
 * and Gerstner moves it: the y term picks up a `1 - sum(Q*k*A*sin)` factor because the parcel is being
 * dragged toward the crest as it rises. Keeping the old gradient here would have left the lighting
 * reading a rounder surface than the one on screen -- subtly wrong everywhere and hardest to spot
 * exactly where the new crests are sharpest.
 */
/** @internal The JS twin of a shader formula, for its parity test. */
export function gerstnerNormal(x: number, z: number, time: number): Triple {
  let nx = 0;
  let nz = 0;
  let ny = 1;
  for (let i = 0; i < _WAVES_D.length; i++) {
    const w = _WAVES_D[i];
    const phase = w.k * (w.nx * x + w.nz * z) + time * w.spd * w.k;
    nx -= w.nx * w.wa * Math.cos(phase);
    nz -= w.nz * w.wa * Math.cos(phase);
    ny -= STEEPNESS * w.wa * Math.sin(phase);
  }
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

/** How a wave fades with the width of the sheet's cells against its own length: whole at a fifth of it, gone at two fifths. */
export const CELL_KEEP = 2;
export const CELL_LOSE = 5;

/**
 * THE SAME WAVES, ON THE GPU. GLSL for `void gerstnerWave(vec2 p, float t, out vec3 disp, out vec3 nrm)`:
 * `p` is world (x, z), `disp` is (horizontal x shift, height above SEA_LEVEL, horizontal z shift) and `nrm`
 * the normalised surface normal — exactly gerstnerDisplace minus the sample point, and gerstnerNormal.
 *
 * Generated from the wave table with every constant substituted BY VALUE and the waves unrolled, so the
 * shader cannot drift from the functions above by a retuned row, and ocean-gpu-waves-gates can INTERPRET the
 * text against them. Scalar locals only, for that reason. With `cell` the function takes the width of the sheet's cells there. Ocean.jsx displaces the plane with it, which
 * removed a ~9,400-vertex CPU loop that ran every frame.
 */
export function gerstnerGlsl(waves: readonly Wave[] = WAVES, q = STEEPNESS, { cell = false } = {}) {
  const f = (n: number) => Number(n).toFixed(9);
  const lines = [
    `void gerstnerWave(vec2 p, float t, ${cell ? 'float cell, ' : ''}out vec3 disp, out vec3 nrm) {`,
    '  float dx = 0.0; float dz = 0.0; float h = 0.0;',
    '  float nx = 0.0; float nz = 0.0; float ny = 1.0;',
  ];
  waves.forEach(([dirX, dirZ, wl, amp, spd], i) => {
    const [wx, wz] = _norm(dirX, dirZ);
    const k = (Math.PI * 2) / wl;
    const wa = k * amp;
    // A sheet drawn in cells too wide for a wave leaves it out, so the far water rests instead of flickering.
    const a = cell ? ` * clamp(${f(CELL_KEEP)} - cell * ${f(CELL_LOSE / wl)}, 0.0, 1.0)` : '';
    lines.push(
      `  float ph${i} = ${f(k)} * (${f(wx)} * p.x + ${f(wz)} * p.y) + t * ${f(spd * k)}; float c${i} = cos(ph${i})${a}; float s${i} = sin(ph${i})${a};`,
      `  dx += ${f(q * amp * wx)} * c${i}; dz += ${f(q * amp * wz)} * c${i}; h += ${f(amp)} * s${i};`,
      `  nx -= ${f(wx * wa)} * c${i}; nz -= ${f(wz * wa)} * c${i}; ny -= ${f(q * wa)} * s${i};`,
    );
  });
  lines.push(
    '  float il = inversesqrt(nx * nx + ny * ny + nz * nz);',
    '  disp = vec3(dx, h, dz);',
    '  nrm = vec3(nx * il, ny * il, nz * il);',
    '}',
  );
  return lines.join('\n');
}
