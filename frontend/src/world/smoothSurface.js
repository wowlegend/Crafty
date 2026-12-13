// smoothSurface.js — how the terrain material paints smooth ground (world/smoothMesher.js), in both materials.
//
// Smooth ground has no faces to hang a tile on, so it is projected: the block texture array is sampled three times at
// the world position, along each axis, and blended by how much the surface faces that axis (triplanar mapping). The
// projection down the y axis shows the block's TOP tile (grass, snow, sand); the two side projections show its
// UNDERSIDE tile, the layer the block lies on (grass on dirt, snow on stone; world/materialGrammar.js), so a slope turns
// from turf to bare earth as it steepens instead of repeating a grass side's lip every metre. A face that looks down
// (an overhang, a cave roof) shows the underside tile on all three.
//
// The marker: the smooth mesher writes colour b 1 on every smooth vertex; the greedy mesher's block faces leave it 0.
// The GLSL here and the node twin in world/terrainNodeMaterial.js are generated from the constants below, and the
// weight formula has a JS twin (smoothWeightsOf) that the gates run against the generated GLSL.
import { FACE_ROLE, BLOCK_LAYER_COUNT, faceLayer } from './materialGrammar.js';

/** The exponent on |normal| before the weights are normalised: higher narrows the band where two projections blend. */
export const SMOOTH_SHARPNESS = 4;
/** A vertex whose colour b exceeds this is smooth ground. */
export const SMOOTH_MARK = 0.5;

/**
 * The JS twin of the GLSL weights: the share of the x, y and z projections at a surface normal.
 * @internal the gates' oracle for the generated weight formula.
 */
export function smoothWeightsOf([nx, ny, nz]) {
  const len = Math.hypot(nx, ny, nz) || 1;
  const w = [nx, ny, nz].map((c) => Math.abs(c / len) ** SMOOTH_SHARPNESS);
  const sum = Math.max(w[0] + w[1] + w[2], 1e-4);
  return w.map((c) => c / sum);
}

/**
 * The layers a smooth vertex of `block` shows: its top tile up the y projection, its underside tile on the sides.
 * @internal the gates' oracle for the generated FACE_LAYER lookups.
 */
export function smoothLayersOf(block) {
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
  return {
    vertexDecl: [
      'flat varying float vSmooth;',
      'flat varying float vTopLayer;',
      'flat varying float vSideLayer;',
      'varying vec3 vSmoothNormal;',
    ].join('\n'),
    vertex: [
      'vSmooth = color.b;',
      `vTopLayer = FACE_LAYER[${block} + ${FACE_ROLE.top}];`,
      `vSideLayer = FACE_LAYER[${block} + ${FACE_ROLE.bottom}];`,
      'vSmoothNormal = normal;',
    ].join('\n'),
    fragmentDecl: [
      'flat varying float vSmooth;',
      'flat varying float vTopLayer;',
      'flat varying float vSideLayer;',
      'varying vec3 vSmoothNormal;',
    ].join('\n'),
    gradients: [
      'vec3 smoothDx = dFdx(vWorldPos);',
      'vec3 smoothDy = dFdy(vWorldPos);',
    ].join('\n'),
    // The weights and the y projection's layer, as plain statements the gates run as JavaScript.
    weights: [
      'vec3 smoothN = normalize(vSmoothNormal);',
      `vec3 smoothW = pow(abs(smoothN), vec3(${SMOOTH_SHARPNESS.toFixed(1)}));`,
      'smoothW /= max(smoothW.x + smoothW.y + smoothW.z, 0.0001);',
      'float smoothUp = smoothN.y > 0.0 ? floor(vTopLayer + 0.5) : floor(vSideLayer + 0.5);',
      'float smoothSide = floor(vSideLayer + 0.5);',
    ].join('\n'),
    project: [
      'vec3 smoothX = pow(textureGrad(voxelTextures, vec3(vWorldPos.z, vWorldPos.y, smoothSide), smoothDx.zy, smoothDy.zy).rgb, vec3(2.2));',
      'vec3 smoothY = pow(textureGrad(voxelTextures, vec3(vWorldPos.x, vWorldPos.z, smoothUp), smoothDx.xz, smoothDy.xz).rgb, vec3(2.2));',
      'vec3 smoothZ = pow(textureGrad(voxelTextures, vec3(vWorldPos.x, vWorldPos.y, smoothSide), smoothDx.xy, smoothDy.xy).rgb, vec3(2.2));',
    ].join('\n'),
    mark: `vSmooth > ${SMOOTH_MARK.toFixed(1)}`,
  };
}
