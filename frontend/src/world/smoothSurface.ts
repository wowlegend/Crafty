// smoothSurface.ts — how the terrain material paints smooth ground (world/smoothMesher.ts), in both materials.
//
// Smooth ground has no faces to hang a tile on, so it is projected: the block texture array is sampled at the world
// position along each axis the surface faces, and blended by how much it faces that axis (triplanar mapping). The
// projection down the y axis shows the block's TOP tile (grass, snow, sand); the two side projections show its
// UNDERSIDE tile, the layer the block lies on (grass on dirt, snow on stone; world/materialGrammar.js), so a slope turns
// from turf to bare earth as it steepens instead of repeating a grass side's lip every metre. A face that looks down
// (an overhang, a cave roof) shows the underside tile on all three.
//
// The marker: the smooth mesher writes colour b over SMOOTH_MARK on every smooth vertex; the greedy mesher's block faces leave it 0.
// The GLSL here and the node twin in world/terrainNodeMaterial.js are generated from the constants below, and the
// weight formula has a JS twin (smoothWeightsOf) that the gates run against the generated GLSL.
import { FACE_ROLE, BLOCK_LAYER_COUNT, faceLayer } from './materialGrammar.js';
import type { Triple } from '../types/place.ts';

/** The exponent on |normal| before the weights are normalised: higher narrows the band where two projections blend. */
export const SMOOTH_SHARPNESS = 4;
/**
 * A projection whose share is under this is dropped and the rest renormalised, so a fragment reads only the projections
 * it shows: on a floor or a wall one of three, two texture reads where it would be six. The cut is subtracted rather
 * than clipped, so a share fades to nothing and no seam marks the band where a projection drops out.
 */
export const SMOOTH_SKIP = 0.02;
/** A vertex whose colour b exceeds this is smooth ground. */
export const SMOOTH_MARK = 0.5;
/** What the smooth mesher writes there: on the land as generation left it, and beside a cell that was dug or raised, whose
 *  walls are earth however steep (a hole in a meadow showed torn edges of grey cliff). */
export const SMOOTH_WHOLE = 1, SMOOTH_CUT = 0.75;

// The block tiles repeat every metre, which on a long slope or a cliff draws the voxel grid back as a lattice of
// identical squares. Each projection is therefore sampled twice, at the metre tile and at a second copy turned by
// SMOOTH_MACRO_ANGLE, stretched to 1 / SMOOTH_MACRO_SCALE metres and shifted by SMOOTH_MACRO_OFFSET, and the two are
// mixed. The second grid is neither parallel to the first nor a whole multiple of it, so their sum does not repeat at
// the metre; both are the same tile, so the mean colour stays the tile's own.
/** Tiles per metre of the second sample: a tile spans about 2.7 m. */
export const SMOOTH_MACRO_SCALE = 0.37;
/** The second sample's turn, in radians: about 36 degrees, off both axes and off the diagonal. */
export const SMOOTH_MACRO_ANGLE = 0.62;
/** The second sample's shift, in tiles, so its texels do not line up with the first's at the world origin. */
export const SMOOTH_MACRO_OFFSET = [0.37, 0.71] as const;
/** The second sample's share of each projection. */
export const SMOOTH_MACRO_SHARE = 0.5;

/**
 * The JS twin of the GLSL smoothMacro: where the second sample reads for a projection coordinate.
 * @internal the gates' oracle for the generated function.
 */
export function smoothMacroUv([u, v]: readonly [u: number, v: number]): [u: number, v: number] {
  const c = Math.cos(SMOOTH_MACRO_ANGLE);
  const s = Math.sin(SMOOTH_MACRO_ANGLE);
  return [(c * u - s * v) * SMOOTH_MACRO_SCALE + SMOOTH_MACRO_OFFSET[0], (s * u + c * v) * SMOOTH_MACRO_SCALE + SMOOTH_MACRO_OFFSET[1]];
}

/**
 * The JS twin of the GLSL weights: the share of the x, y and z projections at a surface normal.
 * @internal the gates' oracle for the generated weight formula.
 */
export function smoothWeightsOf([nx, ny, nz]: Triple) {
  const len = Math.hypot(nx, ny, nz) || 1;
  const w0 = [nx, ny, nz].map((c) => Math.abs(c / len) ** SMOOTH_SHARPNESS);
  const sum0 = Math.max(w0[0] + w0[1] + w0[2], 1e-4);
  const w = w0.map((c) => Math.max(c / sum0 - SMOOTH_SKIP, 0));
  const sum = Math.max(w[0] + w[1] + w[2], 1e-4);
  return w.map((c) => c / sum);
}

/**
 * The layers a smooth vertex of `block` shows: its top tile up the y projection, its underside tile on the sides.
 * @internal the gates' oracle for the generated FACE_LAYER lookups.
 */
export function smoothLayersOf(block: number) {
  const b = Math.min(BLOCK_LAYER_COUNT - 1, Math.max(0, Math.round(block)));
  return { top: faceLayer(b, FACE_ROLE.top), side: faceLayer(b, FACE_ROLE.bottom) };
}

/**
 * The GLSL for the classic material. `vertex` runs after world/materialGrammar.js faceLayerGlsl's vertex lines, whose
 * FACE_LAYER table it reads. `fragment` runs where the block face's own sample has filled `landRgb`, `texLayer` and
 * `texColor`, and the screen-space gradients of the world position are already taken outside any branch: a texture
 * read inside a branch that a 2x2 pixel quad can split (a smooth triangle beside a block face) has no defined implicit
 * derivative, so each projection passes its gradient explicitly.
 */
export function smoothSurfaceGlsl() {
  const last = BLOCK_LAYER_COUNT - 1;
  const block = `clamp(int(color.r + 0.5), 0, ${last}) * 3`;
  const f = (x: number) => x.toFixed(6);
  const c = f(Math.cos(SMOOTH_MACRO_ANGLE));
  const sn = f(Math.sin(SMOOTH_MACRO_ANGLE));
  const k = f(SMOOTH_MACRO_SCALE);
  const [ox, oy] = SMOOTH_MACRO_OFFSET.map(f);
  // One projection: the metre tile and the turned, stretched copy of it, both read with explicit gradients, and read
  // at all only where the projection has a share (a real branch: the gradients are explicit, so it may split a quad).
  type Axis = 'x' | 'y' | 'z';
  const sample = (name: string, w: Axis, a: Axis, b: Axis, layer: 'smoothSide' | 'smoothUp') => `vec3 ${name} = vec3(0.0);\nif (smoothW.${w} > 0.0) { ${name} = mix(`
    + `pow(textureGrad(voxelTextures, vec3(vWorldPos.${a}, vWorldPos.${b}, ${layer}), smoothDx.${a}${b}, smoothDy.${a}${b}).rgb, vec3(2.2)), `
    + `pow(textureGrad(voxelTextures, vec3(smoothMacro(vWorldPos.${a}${b}), ${layer}), smoothMacroD(smoothDx.${a}${b}), smoothMacroD(smoothDy.${a}${b})).rgb, vec3(2.2)), `
    + `${SMOOTH_MACRO_SHARE.toFixed(2)}); }`;
  const norm = 'smoothW /= max(smoothW.x + smoothW.y + smoothW.z, 0.0001);';
  const varyings = [
    'flat varying float vSmooth;',
    'flat varying float vTopLayer;',
    'flat varying float vSideLayer;',
    'varying vec3 vSmoothNormal;',
  ].join('\n');
  return {
    vertexDecl: varyings,
    vertex: [
      'vSmooth = color.b;',
      `vTopLayer = FACE_LAYER[${block} + ${FACE_ROLE.top}];`,
      `vSideLayer = FACE_LAYER[${block} + ${FACE_ROLE.bottom}];`,
      'vSmoothNormal = normal;',
    ].join('\n'),
    fragmentDecl: [
      varyings,
      // A position and a gradient go through the same turn and stretch; the gradient takes no shift.
      `vec2 smoothMacro(vec2 p) { return vec2((${c} * p.x - ${sn} * p.y) * ${k} + ${ox}, (${sn} * p.x + ${c} * p.y) * ${k} + ${oy}); }`,
      `vec2 smoothMacroD(vec2 d) { return vec2((${c} * d.x - ${sn} * d.y) * ${k}, (${sn} * d.x + ${c} * d.y) * ${k}); }`,
    ].join('\n'),
    gradients: [
      'vec3 smoothDx = dFdx(vWorldPos);',
      'vec3 smoothDy = dFdy(vWorldPos);',
    ].join('\n'),
    // The weights and the y projection's layer, as plain statements the gates run as JavaScript.
    weights: [
      'vec3 smoothN = normalize(vSmoothNormal);',
      `vec3 smoothW = pow(abs(smoothN), vec3(${SMOOTH_SHARPNESS.toFixed(1)}));`,
      norm,
      `smoothW = max(smoothW - ${SMOOTH_SKIP.toFixed(3)}, 0.0);`,
      norm,
      'float smoothUp = smoothN.y > 0.0 ? floor(vTopLayer + 0.5) : floor(vSideLayer + 0.5);',
      'float smoothSide = floor(vSideLayer + 0.5);',
    ].join('\n'),
    project: [
      sample('smoothX', 'x', 'z', 'y', 'smoothSide'),
      sample('smoothY', 'y', 'x', 'z', 'smoothUp'),
      sample('smoothZ', 'z', 'x', 'y', 'smoothSide'),
    ].join('\n'),
    mark: `vSmooth > ${SMOOTH_MARK.toFixed(1)}`,
  };
}
