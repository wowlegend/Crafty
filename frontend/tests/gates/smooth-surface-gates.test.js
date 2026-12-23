import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import * as W from 'three/webgpu';
import { BLOCK_ID } from '../../src/world/blockIds.ts';
import { FACE_ROLE, faceLayer, faceLayerTable } from '../../src/world/materialGrammar.js';
import {
  SMOOTH_SHARPNESS, SMOOTH_SKIP, SMOOTH_MACRO_SHARE, smoothWeightsOf, smoothLayersOf, smoothSurfaceGlsl, smoothMacroUv,
} from '../../src/world/smoothSurface.ts';
import { sharedVoxelTextures } from '../../src/world/proceduralTextures.js';
import { TILE_TEXELS } from '../../src/world/materialGrammar.js';
import { terrainMaterial } from '../../src/world/terrainMaterial.js';
import { createTerrainNodeMaterial } from '../../src/world/terrainNodeMaterial.js';
import { buildNodeMesh } from './_nodeBuild.js';

/**
 * SMOOTH GROUND'S PAINT (World W2 U3, world/smoothSurface.js): a smooth vertex (colour b 1) shows its block's top tile
 * on a flat floor and its underside tile on a wall, blended by the normal, in the classic material and its node twin.
 *
 * The weight and layer statements are run as JavaScript against the twin, as the face grammar's vertex lines are
 * (material-grammar-gates.test.js). No GPU here: the look itself is a lookbook frame (World W2 U5).
 *
 * Mutation-proven (scripts/dev/mutate.sh):
 *   up-takes-side   the y projection shows the underside tile on a floor        -> floor/wall RED
 *   side-role       the vertex sends the side role (a grass side's lip) as the side layer -> vertex RED
 *   y-on-side       the y projection samples the side layer                     -> projection RED
 *   flat-sharpness  the weights skip the exponent                               -> weights RED
 *   tint-on-smooth  the block face's tint also runs on smooth ground            -> tint RED
 *   node-no-grad    the node twin's projections sample with implicit derivatives -> node RED
 *   no-macro        the second sample's share is near 0                          -> repeat RED
 *   axis-macro      the second sample is not turned                              -> repeat RED
 *   twin-drift      the JS twin turns the other way from the GLSL                -> smoothMacro RED
 *   node-no-macro   the node twin samples each projection once                   -> node RED
 *   no-skip         the weights keep every share, however small                   -> weights, reads RED
 *   read-all        the projections are read whatever their share                 -> reads RED
 *   node-read-all   the node twin reads its projections whatever their share      -> node RED
 *   node-late-grad  the node twin's gradients are left to be emitted at first use  -> node RED
 */

/** A tiny vec3 world for running the generated GLSL as JavaScript. */
const v3 = (x, y, z) => ({ x, y, z });
const lift = (f) => (a, b) => (typeof a === 'object' ? v3(f(a.x, b?.x ?? b), f(a.y, b?.y ?? b), f(a.z, b?.z ?? b)) : f(a, b));
const env = {
  vec3: (x, y = x, z = x) => v3(x, y, z),
  normalize: (a) => { const l = Math.hypot(a.x, a.y, a.z) || 1; return v3(a.x / l, a.y / l, a.z / l); },
  abs: lift(Math.abs),
  pow: lift(Math.pow),
  max: Math.max,
  floor: Math.floor,
  div: lift((a, b) => a / b),
  cut: lift((a, b) => Math.max(a - b, 0)),
};

function runWeights(normal, top, side) {
  const glsl = smoothSurfaceGlsl().weights
    .replace(/^(?:vec3|float) /gm, 'let ')
    .replace(/^(\w+) \/= (.*);$/gm, '$1 = div($1, $2);')
    .replace(/^(\w+) = max\(\1 - ([\d.]+), 0\.0\);$/gm, '$1 = cut($1, $2);');
  const run = new Function(...Object.keys(env), 'vSmoothNormal', 'vTopLayer', 'vSideLayer',
    `${glsl}\nreturn { w: [smoothW.x, smoothW.y, smoothW.z], up: smoothUp, side: smoothSide };`);
  return run(...Object.values(env), v3(...normal), top, side);
}

function runVertex(block, b = 1) {
  const g = smoothSurfaceGlsl();
  const FACE_LAYER = [...faceLayerTable];
  const run = new Function('color', 'normal', 'FACE_LAYER', 'int', 'clamp',
    `let vSmooth, vTopLayer, vSideLayer, vSmoothNormal;\n${g.vertex}\nreturn { vSmooth, vTopLayer, vSideLayer };`);
  return run({ r: block, g: 0, b }, v3(0, 1, 0), FACE_LAYER, Math.trunc, (v, lo, hi) => Math.min(hi, Math.max(lo, v)));
}

const close = (a, b) => a.forEach((x, i) => expect(x).toBeCloseTo(b[i], 6));

describe('smooth ground shows its top tile on a floor and its underside tile on a wall', () => {
  it('the weights: all y on a floor, all x or z on a wall, a 45 degree slope shared, and every set sums to 1', () => {
    close(smoothWeightsOf([0, 1, 0]), [0, 1, 0]);
    close(smoothWeightsOf([1, 0, 0]), [1, 0, 0]);
    close(smoothWeightsOf([0, 0, -1]), [0, 0, 1]);
    close(smoothWeightsOf([1, 1, 0]), [0.5, 0.5, 0]);
    // A 30 degree slope is mostly floor, by the exponent: cos^4 against sin^4, each share less the cut, renormalised.
    const w30 = smoothWeightsOf([Math.sin(Math.PI / 6), Math.cos(Math.PI / 6), 0]);
    const raw = Math.cos(Math.PI / 6) ** SMOOTH_SHARPNESS / (Math.cos(Math.PI / 6) ** SMOOTH_SHARPNESS + Math.sin(Math.PI / 6) ** SMOOTH_SHARPNESS);
    expect(w30[1]).toBeCloseTo((raw - SMOOTH_SKIP) / (1 - 2 * SMOOTH_SKIP), 6);
    expect(w30[1]).toBeGreaterThan(0.85);
    for (const n of [[0.3, 0.8, -0.2], [-1, 0.1, 0.4], [0, -1, 0]]) expect(smoothWeightsOf(n).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6);
  });

  it('a share under the cut drops to nothing, and one just over it is barely there: no seam where a projection stops', () => {
    // 15 degrees off flat: sin^4 is half a percent of the whole, so the side projections are not read at all.
    close(smoothWeightsOf([Math.sin(Math.PI / 12), Math.cos(Math.PI / 12), 0]), [0, 1, 0]);
    expect(SMOOTH_SKIP).toBeGreaterThan(0.005);
    // Find the tilt where the x share crosses the cut: just past it, x is a sliver, not a step to the cut's size.
    let t = 0;
    while (smoothWeightsOf([Math.sin(t), Math.cos(t), 0])[0] === 0) t += 1e-4;
    expect(smoothWeightsOf([Math.sin(t), Math.cos(t), 0])[0]).toBeLessThan(0.001);
  });

  it('the layers: grass shows grass over dirt, snow shows snow over stone, sand is sand all round', () => {
    expect(smoothLayersOf(BLOCK_ID.grass)).toEqual({ top: BLOCK_ID.grass, side: BLOCK_ID.dirt });
    expect(smoothLayersOf(BLOCK_ID.snow)).toEqual({ top: BLOCK_ID.snow, side: BLOCK_ID.stone });
    expect(smoothLayersOf(BLOCK_ID.sand)).toEqual({ top: BLOCK_ID.sand, side: BLOCK_ID.sand });
    expect(smoothLayersOf(BLOCK_ID.grass).side, 'a smooth slope must never repeat a grass side\'s lip').not.toBe(faceLayer(BLOCK_ID.grass, FACE_ROLE.side));
  });

  it('the generated vertex lines send the marker and both layers from the face table', () => {
    for (const block of [BLOCK_ID.grass, BLOCK_ID.snow, BLOCK_ID.stone, BLOCK_ID.sand, BLOCK_ID.dirt]) {
      const got = runVertex(block);
      expect(got.vSmooth).toBe(1);
      expect({ top: got.vTopLayer, side: got.vSideLayer }, `block ${block}`).toEqual(smoothLayersOf(block));
    }
    expect(runVertex(BLOCK_ID.grass, 0).vSmooth, 'a block face carries colour b 0').toBe(0);
  });

  it('the generated weights match the twin, and the y projection reads the top layer on a floor and the underside under an overhang', () => {
    const { top, side } = smoothLayersOf(BLOCK_ID.grass);
    for (const n of [[0, 1, 0], [1, 0, 0], [0, 0, 1], [1, 1, 0], [0.3, 0.8, -0.2], [-1, 0.1, 0.4]]) {
      close(runWeights(n, top, side).w, smoothWeightsOf(n));
    }
    const floor = runWeights([0, 1, 0], top, side);
    expect(floor.up, 'a flat floor of grass shows the grass tile').toBe(top);
    expect(floor.w[1]).toBe(1);
    const wall = runWeights([1, 0, 0], top, side);
    expect(wall.w[0], 'a wall is all side projection').toBe(1);
    expect(wall.side, 'a grass wall shows dirt').toBe(side);
    expect(runWeights([0, -1, 0], top, side).up, 'a cave roof shows the underside tile, not turf').toBe(side);
  });

  it('the projections: down y at the x and z of the world with the up layer, along x and z with the side layer, each with its own gradient', () => {
    const lines = smoothSurfaceGlsl().project.split('\n').filter((l) => l.includes('textureGrad('));
    const parse = (l) => l.match(/textureGrad\(voxelTextures, vec3\(vWorldPos\.(\w), vWorldPos\.(\w), (\w+)\), smoothDx\.(\w\w), smoothDy\.(\w\w)\)/).slice(1);
    const [x, y, z] = lines.map(parse);
    expect(x).toEqual(['z', 'y', 'smoothSide', 'zy', 'zy']);
    expect(y).toEqual(['x', 'z', 'smoothUp', 'xz', 'xz']);
    expect(z).toEqual(['x', 'y', 'smoothSide', 'xy', 'xy']);
  });
});

/**
 * A GLSL vector for running the generated projections as JavaScript: components by index, swizzles by name, built by
 * vec2 and vec3 from scalars and vectors in any mix.
 */
const SWZ = { x: 0, y: 1, z: 2, r: 0, g: 1, b: 2 };
function gv(c) {
  return new Proxy(c, {
    get(t, k) {
      if (typeof k === 'string' && /^[xyzrgb]+$/.test(k)) return k.length === 1 ? t[SWZ[k]] : gv([...k].map((q) => t[SWZ[q]]));
      return t[k];
    },
  });
}
const flat = (args) => args.flatMap((a) => (typeof a === 'number' ? [a] : [...a]));
const each = (f) => (...a) => {
  const n = Math.max(...a.map((x) => (typeof x === 'number' ? 1 : x.length)));
  if (n === 1 && a.every((x) => typeof x === 'number')) return f(...a);
  return gv(Array.from({ length: n }, (_, i) => f(...a.map((x) => (typeof x === 'number' ? x : x[i])))));
};

/** Level 0 of the real block array, read bilinearly with REPEAT, as the GPU reads it up close. */
const TEX = sharedVoxelTextures().image.data;
function texel(layer, i, j) {
  const n = TILE_TEXELS;
  const o = (layer * n * n + (((j % n) + n) % n) * n + (((i % n) + n) % n)) * 4;
  return [TEX[o] / 255, TEX[o + 1] / 255, TEX[o + 2] / 255];
}
let reads = 0;
function textureGrad(_tex, [u, v, layer]) {
  reads++;
  const x = u * TILE_TEXELS - 0.5;
  const y = v * TILE_TEXELS - 0.5;
  const i = Math.floor(x); const j = Math.floor(y); const fx = x - i; const fy = y - j;
  const a = texel(layer, i, j); const b = texel(layer, i + 1, j); const c = texel(layer, i, j + 1); const d = texel(layer, i + 1, j + 1);
  return gv(a.map((_, k) => (a[k] * (1 - fx) + b[k] * fx) * (1 - fy) + (c[k] * (1 - fx) + d[k] * fx) * fy));
}

/** The generated fragment declarations and projections, run at one world position; returns the three projections. */
function runProject(world, side, up, w = [1, 1, 1]) {
  const g = smoothSurfaceGlsl();
  const fns = g.fragmentDecl.split('\n').filter((l) => l.startsWith('vec2 '))
    .map((l) => l.replace(/^vec2 (\w+)\(vec2 (\w+)\)/, 'function $1($2)'));
  const body = g.project.replace(/^vec3 /gm, 'let ');
  const run = new Function('vec2', 'vec3', 'pow', 'mix', 'textureGrad', 'voxelTextures', 'vWorldPos', 'smoothDx', 'smoothDy', 'smoothSide', 'smoothUp', 'smoothW',
    `${fns.join('\n')}\n${body}\nreturn [smoothX, smoothY, smoothZ];`);
  const zero = gv([0, 0, 0]);
  const ctor = (n) => (...a) => { const c = flat(a); return gv(c.length === 1 ? Array(n).fill(c[0]) : c); };
  return run(ctor(2), ctor(3), each(Math.pow), each((a, b, t) => a + (b - a) * t),
    textureGrad, null, gv(world), zero, zero, side, up, gv(w));
}

/** Luminance along a line of world points; `which` picks the projection. */
const lum = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
function series(which, at, layer, n, step) {
  return Array.from({ length: n }, (_, i) => lum([...runProject(at(i * step), layer, layer)[which]]));
}
/** The correlation of a series with itself one lag on: 1 for a series that repeats at that lag. */
function autocorr(s, lag) {
  const m = s.reduce((a, b) => a + b, 0) / s.length;
  let num = 0; let den = 0;
  for (let i = 0; i < s.length; i++) den += (s[i] - m) ** 2;
  for (let i = 0; i + lag < s.length; i++) num += (s[i] - m) * (s[i + lag] - m);
  return (num / den) * (s.length / (s.length - lag));
}

describe('smooth ground reads only the projections it shows', () => {
  it('a floor and a wall read two texels each, a 45 degree slope four, and a dropped projection is black', () => {
    const stone = BLOCK_ID.stone;
    const at = (n) => { reads = 0; const p = runProject([3.3, 7.1, -2.4], stone, stone, smoothWeightsOf(n)); return { reads, p }; };
    const floor = at([0, 1, 0]);
    expect(floor.reads, 'a flat floor').toBe(2);
    expect([...floor.p[0]], 'the x projection on a floor is not read').toEqual([0, 0, 0]);
    expect(at([0.2, 0.98, 0]).reads, 'a gentle slope').toBe(2);
    expect(at([1, 0, 0]).reads, 'a wall').toBe(2);
    expect(at([1, 1, 0]).reads, 'a 45 degree slope').toBe(4);
    expect(at([1, 1, 1]).reads, 'a corner').toBe(6);
  });
});

describe('smooth ground does not repeat at the metre', () => {
  const STEP = 1 / 32;
  const N = 32 * 24; // 24 m of cliff
  const stone = BLOCK_ID.stone;
  it('the generated smoothMacro matches its twin', () => {
    const g = smoothSurfaceGlsl();
    const src = g.fragmentDecl.split('\n').find((l) => l.startsWith('vec2 smoothMacro('))
      .replace(/^vec2 (\w+)\(vec2 (\w+)\)/, 'function $1($2)');
    const macro = new Function('vec2', `${src}\nreturn smoothMacro;`)((...a) => flat(a));
    // The GLSL carries its constants to six places.
    for (const p of [[0, 0], [1, 0], [0, 1], [3.7, -12.25], [-40, 81.5]]) macro(gv(p)).forEach((x, i) => expect(x).toBeCloseTo(smoothMacroUv(p)[i], 4));
  });
  it('down a stone cliff, across it and over a floor, the paint one metre on is no copy of the paint here', () => {
    const lines = {
      'down a wall facing x': series(0, (t) => [0, 30 - t, 0.3], stone, N, STEP),
      'across a wall facing x': series(0, (t) => [0, 30.2, t], stone, N, STEP),
      'across a wall facing z': series(2, (t) => [t, 30.6, 0], stone, N, STEP),
      'over a stone floor': series(1, (t) => [t * 0.8, 30, t * 0.6], stone, N, STEP),
    };
    for (const [name, s] of Object.entries(lines)) {
      // The metre tile alone gives exactly 1 here (a whole-metre lag on every line but the slanted floor's, whose
      // lag of 1.25 m hits the tile every 5 m and still reads 0.9 or more).
      expect(autocorr(s, 32), name).toBeLessThan(0.7);
      expect(autocorr(s, 64), `${name}, two metres on`).toBeLessThan(0.7);
    }
  });
  it('the second sample keeps the tile\'s own colour: the mean over a wall is the tile\'s mean', () => {
    let tile = 0;
    for (let j = 0; j < TILE_TEXELS; j++) for (let i = 0; i < TILE_TEXELS; i++) tile += lum(texel(stone, i, j).map((c) => c ** 2.2));
    tile /= TILE_TEXELS * TILE_TEXELS;
    let wall = 0; let n = 0;
    for (let y = 0; y < 16; y += 0.125) for (let z = 0; z < 16; z += 0.125) { wall += lum([...runProject([0, y, z], stone, stone)[0]]); n++; }
    expect(wall / n).toBeCloseTo(tile, 2);
    expect(SMOOTH_MACRO_SHARE).toBeGreaterThan(0.3);
  });
});

/** The classic material's compiled fragment, includes expanded. */
function classicFragment() {
  const shader = { vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader, uniforms: {} };
  terrainMaterial.onBeforeCompile(shader);
  return shader;
}

describe('the classic material runs the smooth paint on marked fragments only', () => {
  const { vertexShader, fragmentShader } = classicFragment();
  const g = smoothSurfaceGlsl();
  it('the vertex stage writes the marker and the layers after the face table', () => {
    expect(vertexShader.indexOf(g.vertex)).toBeGreaterThan(vertexShader.indexOf('vTexLayer = FACE_LAYER['));
  });
  it('the gradients are taken before any branch, and the projections run inside the marker\'s branch', () => {
    const grads = fragmentShader.indexOf(g.gradients);
    const branch = fragmentShader.indexOf(`if (${g.mark}) {`);
    expect(grads).toBeGreaterThan(0);
    expect(branch).toBeGreaterThan(grads);
    expect(fragmentShader.indexOf(g.project)).toBeGreaterThan(branch);
    expect(fragmentShader.slice(0, grads), 'a projection runs before the gradients exist').not.toContain('textureGrad(');
  });
  it('the block face\'s tint runs only off smooth ground, which took its tint per projection', () => {
    const guard = fragmentShader.indexOf('if (smoothGround < 0.5) {');
    const faceTint = fragmentShader.indexOf('float biomeTintOn = uBiomeTintMask[');
    expect(guard).toBeGreaterThan(0);
    expect(faceTint).toBeGreaterThan(guard);
    expect(fragmentShader.slice(guard, faceTint)).not.toContain('}');
  });
});

describe('the node twin', () => {
  it('builds to GLSL and WGSL with nothing logged, six explicit-gradient samples of the block array on smooth ground', async () => {
    const g = new W.BufferGeometry();
    g.setAttribute('position', new W.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 0, 1]), 3));
    g.setAttribute('normal', new W.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
    g.setAttribute('uv', new W.BufferAttribute(new Float32Array(6), 2));
    g.setAttribute('color', new W.BufferAttribute(new Float32Array([2, 0, 1, 2, 0, 1, 2, 0, 1]), 3));
    g.setAttribute('aAO', new W.BufferAttribute(new Float32Array([3, 3, 3]), 1));
    const mesh = new W.Mesh(g, createTerrainNodeMaterial());
    const scene = new W.Scene();
    scene.add(new W.DirectionalLight(0xffffff, 3), mesh);
    for (const Builder of [W.GLSLNodeBuilder, W.WGSLNodeBuilder]) {
      const built = await buildNodeMesh(Builder, mesh, scene);
      expect(built.logged, Builder.name).toEqual([]);
      const grads = (built.fragment.match(Builder === W.GLSLNodeBuilder ? /\btextureGrad\s*\(/g : /\btextureSampleGrad\s*\(/g) || []).length;
      expect(grads, `${Builder.name}: explicit-gradient samples, two per projection`).toBe(6);
      // Each projection behind a branch on its own share, and the world position's gradients taken once, at the top
      // of main (one tab in), before any branch can split a quad.
      const share = [...built.fragment.matchAll(/\bif \( \( (\w+)\.x > 0\.0 \) \)/g)].map((m) => m[1]);
      expect(share.length, `${Builder.name}: one branch on the x share`).toBe(1);
      for (const c of 'yz') expect(built.fragment.split(`if ( ( ${share[0]}.${c} > 0.0 ) )`).length - 1, `${Builder.name}: one branch on the ${c} share`).toBe(1);
      const derivs = built.fragment.split('\n').filter((l) => /\b(dFdx|dFdy|dpdx|dpdy)\( vWorldPos \)/.test(l));
      expect(derivs.length, `${Builder.name}: the world position's gradients, once each`).toBe(2);
      for (const l of derivs) expect(l, `${Builder.name}: a gradient inside a branch`).toMatch(/^\t[^\t]/);
      expect(built.fragment, `${Builder.name}: the marker reaches the fragment`).toMatch(/\bvBiomeTint\b/);
    }
  });
});
