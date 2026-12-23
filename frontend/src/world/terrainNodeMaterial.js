import {
  distance, Fn, attribute, varying, uniform, uniformArray, array, texture, uv, vec2, vec3, vec4, float, int, sin, pow, fract, floor,
  dot, max, mix, clamp, select, smoothstep, normalize, abs, positionGeometry, positionLocal, normalLocal,
  renderGroup, modelWorldMatrix, cameraPosition, materialColor, materialEmissive, dFdx, dFdy, If,
} from 'three/tsl';
import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { BIOME_TINT, AO_FLOOR } from './biomeTable.js';
import { TERRAIN_SURFACE } from './terrainSurface.js';
import { biomeTintMask } from './terrainTint.js';
import { terrainTextures } from './terrainMaterial.js';
import { sunDirRef, cloudCoverRef } from '../render/mood.js';
import { oreGlowTable, GLOW_LAYERS, SUN_UP, SUN_DOWN } from './oreGlow.js';
import { LEAF_LAYER, SWAY_AMP, SWAY_K, SWAY_W, LEAF_TRANSLUCENCY, BACK_POWER, LEAF_SUN, DAY_LO, DAY_HI } from './leafFeel.js';
import { FACE_ROLE, BLOCK_LAYER_COUNT, TEXTURE_LAYER_COUNT, faceLayerTable } from './materialGrammar.js';
import { coverMap } from '../render/coverMap.js';
import { coverReader, landUnderGrass } from '../render/coverNodes.js';
import { shoreWetness } from '../render/waterNodes.js';
import { landGradeNode, cloudShadeNode } from '../render/landNodes.js';
import {
  SMOOTH_SHARPNESS, SMOOTH_SKIP, SMOOTH_MARK, SMOOTH_MACRO_SCALE, SMOOTH_MACRO_ANGLE, SMOOTH_MACRO_OFFSET, SMOOTH_MACRO_SHARE,
} from './smoothSurface.js';

// The terrain's land material for three's WebGPURenderer (`?renderer=webgpu`; docs/superpowers/plans/
// 2026-12-01-webgpu-renderer-plan.md, step 2). That renderer does not run onBeforeCompile, so world/terrainMaterial.js's
// GLSL patch is written here again as nodes, term for term and from the same constants: the block texture array at the
// face's layer, the danger-mood grade, the de-tile jitter, vertex AO toward the sky-coloured floor, the biome tint,
// leaf sway and translucency, the ore glow, cloud shadows and the aerial haze. Only the WebGPU path imports this module
// (render/webgpuRenderer.js), so three's node build stays out of the boot bundle.
//
// One difference from the GLSL: the cloud shade dims the sun through receivedShadowNode, which three applies to a
// shadow-casting light, and the sun is the one. The GLSL dimmed every light's direct term, a lantern's included.

const LEAF = float(LEAF_LAYER);

/** A new terrain node material. Its uniforms are `userData.shader.uniforms`, under the classic material's names. */
export function createTerrainNodeMaterial() {
  const { voxelTextures, oreGlowTex } = terrainTextures();
  const u = {
    mood: uniform(0),
    skyHorizon: uniform(new THREE.Color(0.6, 0.75, 0.9)),
    uAoFloor: uniform(new THREE.Color(AO_FLOOR, AO_FLOOR, AO_FLOOR)),
    uTime: uniform(0),
    uSunDir: uniform(sunDirRef.current.clone()),
    uCloudCover: uniform(cloudCoverRef.current),
  };
  const biomeCount = BIOME_TINT.length / 3;
  const biomeTint = array(Array.from({ length: biomeCount }, (_, i) => vec3(...BIOME_TINT.slice(i * 3, i * 3 + 3))));
  const tintMask = array(Array.from(biomeTintMask(TEXTURE_LAYER_COUNT), (v) => float(v)));
  // A Float32Array, as the classic material's uOreGlow is: the node copies it into its buffer at every render, so a write
  // into it in place reaches the next frame (tests/e2e/ore-glow.spec.js switches the glow off and on that way).
  const oreGlowK = uniformArray(oreGlowTable(TEXTURE_LAYER_COUNT), 'float').setGroup(renderGroup);
  const faceLayer = array(Array.from(faceLayerTable, (v) => float(v)));

  // VERTEX. The mesher writes the block id to colour r and the biome id to g (per column), and marks a smooth vertex in b.
  // Every table is read here and what it says is carried flat, packed four to a slot: a face has one block and one biome, a
  // read here is per vertex and not per pixel, and WebGPU allows 16 slots between the stages, three's own among them.
  const vColor = attribute('color', 'vec3');
  const ao = varying(attribute('aAO', 'float'), 'vAO');
  const faceRole = select(normalLocal.y.greaterThan(0.5), int(FACE_ROLE.top), select(normalLocal.y.lessThan(-0.5), int(FACE_ROLE.bottom), int(FACE_ROLE.side)));
  const blockIndex = clamp(int(vColor.x.add(0.5)), int(0), int(BLOCK_LAYER_COUNT - 1));
  const layerOf = (role) => faceLayer.element(blockIndex.mul(3).add(role));
  const maskOf = (layer) => tintMask.element(int(clamp(layer.add(0.5), 0, TEXTURE_LAYER_COUNT - 1)));
  // SMOOTH GROUND (world/smoothSurface.js): a smooth vertex shows its block's top tile down the y axis and its underside
  // tile along x and z, blended by the normal.
  const layersV = varying(vec4(vColor.x, layerOf(faceRole), layerOf(int(FACE_ROLE.top)), layerOf(int(FACE_ROLE.bottom))), 'vLayers').setInterpolation('flat');
  const tintsV = varying(vec4(maskOf(layerOf(faceRole)), maskOf(layerOf(int(FACE_ROLE.top))), maskOf(layerOf(int(FACE_ROLE.bottom))),
    oreGlowK.element(int(clamp(vColor.x.add(0.5), 0, TEXTURE_LAYER_COUNT - 1)))), 'vTints').setInterpolation('flat');
  const biomeV = varying(vec4(biomeTint.element(int(clamp(vColor.y.add(0.5), 0, biomeCount - 1))), vColor.z), 'vBiomeTint').setInterpolation('flat');
  const blockType = layersV.x;
  const texLayerV = layersV.y;
  const topLayerV = layersV.z;
  const sideLayerV = layersV.w;
  const smoothV = biomeV.w;
  // The world position at rest: the de-tile jitter and the cloud field key on it, so the leaf sway must not move it.
  const worldRest = modelWorldMatrix.mul(vec4(positionGeometry, 1)).xyz;
  const worldPos = varying(worldRest, 'vWorldPos');
  const smoothNormalV = varying(normalLocal, 'vSmoothNormal');

  // LEAF SWAY (world/leafFeel.js): leaves only, phase from the world position so a merged canopy moves as a mass.
  const isLeafV = abs(vColor.x.sub(LEAF)).lessThan(0.5);
  const leafP = worldRest.x.add(worldRest.y).mul(SWAY_K);
  const leafQ = worldRest.z.sub(worldRest.y).mul(SWAY_K);
  const sway = vec3(
    sin(u.uTime.mul(SWAY_W[0]).add(leafP).add(leafQ)).mul(SWAY_AMP),
    0,
    sin(u.uTime.mul(SWAY_W[1]).add(leafP).sub(leafQ)).mul(SWAY_AMP),
  );

  // FRAGMENT. Raw uv, never fract(uv): the array wraps REPEAT, and fract breaks the derivative at every block edge.
  const layerIndex = select(smoothV.greaterThan(SMOOTH_MARK), float(0), floor(blockType.add(0.5)));
  const texLayer = floor(texLayerV.add(0.5));
  const texColor = texture(voxelTextures, uv()).depth(int(texLayer));
  // The array holds sRGB bytes at every level and is read raw, so it is decoded here, upstream of lighting.
  const linearTex = pow(texColor.rgb, vec3(2.2));
  const smoothOn = smoothV.greaterThan(SMOOTH_MARK);

  // One projection (smoothSurface.js smoothMacro): the metre tile mixed with a turned, stretched copy of it, both read
  // with explicit gradients; a gradient turns and stretches with the position but takes no shift.
  const mc = Math.cos(SMOOTH_MACRO_ANGLE);
  const ms = Math.sin(SMOOTH_MACRO_ANGLE);
  const turn = (p) => vec2(p.x.mul(mc).sub(p.y.mul(ms)).mul(SMOOTH_MACRO_SCALE), p.x.mul(ms).add(p.y.mul(mc)).mul(SMOOTH_MACRO_SCALE));
  const linearAt = (at, dx, dy, layer) => pow(texture(voxelTextures, at).depth(int(layer)).grad(dx, dy).rgb, vec3(2.2));
  const smoothProject = (p, dx, dy, layer) => mix(
    linearAt(p, dx, dy, layer),
    linearAt(turn(p).add(vec2(...SMOOTH_MACRO_OFFSET)), turn(dx), turn(dy), layer),
    SMOOTH_MACRO_SHARE,
  );

  const albedo = Fn(() => {
    // Gradients declared at the top of the function, before every branch: a derivative inside a branch that splits a
    // 2x2 quad (a smooth triangle beside a block face, a projection's share crossing SMOOTH_SKIP) reads lanes that did
    // not run. A node is emitted where it is first used, so these are assigned here as statements of their own.
    const smoothDx = vec3(0).toVar('smoothDx');
    const smoothDy = vec3(0).toVar('smoothDy');
    smoothDx.assign(dFdx(worldPos));
    smoothDy.assign(dFdy(worldPos));
    const land = linearTex.toVar();
    const tint = biomeV.xyz;
    If(smoothOn, () => {
      const n = normalize(smoothNormalV);
      const w0 = pow(abs(n), vec3(SMOOTH_SHARPNESS));
      const w1 = max(w0.div(max(w0.x.add(w0.y).add(w0.z), 0.0001)).sub(SMOOTH_SKIP), vec3(0));
      const w = w1.div(max(w1.x.add(w1.y).add(w1.z), 0.0001)).toVar();
      const up = select(n.y.greaterThan(0), floor(topLayerV.add(0.5)), floor(sideLayerV.add(0.5)));
      const side = floor(sideLayerV.add(0.5));
      // Each projection is read only where it has a share (smoothSurface.js SMOOTH_SKIP).
      const px = vec3(0).toVar();
      const py = vec3(0).toVar();
      const pz = vec3(0).toVar();
      If(w.x.greaterThan(0), () => { px.assign(smoothProject(worldPos.zy, smoothDx.zy, smoothDy.zy, side)); });
      If(w.y.greaterThan(0), () => { py.assign(smoothProject(worldPos.xz, smoothDx.xz, smoothDy.xz, up)); });
      If(w.z.greaterThan(0), () => { pz.assign(smoothProject(worldPos.xy, smoothDx.xy, smoothDy.xy, side)); });
      const upTint = select(n.y.greaterThan(0), tintsV.y, tintsV.z);
      const sideTint = tintsV.z;
      const sides = px.mul(w.x).add(pz.mul(w.z)).mul(mix(vec3(1), tint, sideTint));
      const rd = coverReader(coverMap.textures);
      const paint = landUnderGrass(rd.root(worldPos.xz).rgb, rd.tip(worldPos.xz).rgb, rd.shape(worldPos.xz), distance(worldPos.xz, cameraPosition.xz));
      land.assign(sides.add(py.mul(w.y).mul(mix(vec3(1), tint, upTint))));
      land.assign(mix(land, paint.mul(dot(py, vec3(0.3, 0.6, 0.1)).div(0.13).sub(1).mul(select(up.equal(1), float(0.12), float(0))).add(1)), smoothstep(0.55, 0.75, n.y).mul(select(up.equal(3), float(0), float(1)))));
    });
    const smooth = select(smoothOn, float(1), float(0));
    const c = materialColor.mul(land).toVar();
    c.assign(landGradeNode(c, u.mood));
    // De-tile (world/detile.js tileValueOffset's twin): a bounded per-cell value jitter, no normal map; off on smooth
    // ground, where a per-cell step would draw the voxel grid back onto a slope.
    const dh = sin(floor(worldPos.x).mul(12.989).add(floor(worldPos.y).mul(78.233)).add(floor(worldPos.z).mul(37.719))).mul(43758.5453);
    c.mulAssign(fract(dh).sub(0.5).mul(0.16).mul(float(1).sub(smooth)).add(1));
    // Vertex AO toward a floor that is a colour (the sky's hue at a fixed luminance), not grey.
    c.mulAssign(mix(u.uAoFloor, vec3(1), clamp(ao.div(3), 0, 1)));
    // The biome tint, on the tiles the mask names (world/terrainTint.js); smooth ground took its tint per projection above.
    const tintOn = tintsV.x.mul(float(1).sub(smooth));
    c.mulAssign(mix(vec3(1), tint, tintOn));
    // Sand and stone the sea has just been over are darker.
    c.mulAssign(mix(float(1), float(0.62), shoreWetness()));
    return vec4(c, select(smoothOn, float(1), texColor.a));
  });

  const emissive = Fn(() => {
    const e = vec3(materialEmissive).toVar();
    // ORE GLOW (world/oreGlow.js): nuggets glow at night, light the surface gives, unshadowed.
    const glowTexel = texture(oreGlowTex, uv()).depth(int(clamp(layerIndex.sub(GLOW_LAYERS.first), 0, GLOW_LAYERS.count - 1))).rgb;
    const k = select(smoothOn, float(0), tintsV.w);
    const night = float(1).sub(smoothstep(SUN_DOWN, SUN_UP, u.uSunDir.y));
    e.addAssign(pow(glowTexel, vec3(2.2)).mul(k).mul(night).mul(select(k.greaterThan(0), float(1), float(0))));
    // LEAF TRANSLUCENCY (world/leafFeel.js): a back-lit leaf glows with its own colour, warmed, by day.
    const isLeaf = abs(layerIndex.sub(LEAF)).lessThan(0.5);
    const back = pow(max(dot(normalize(worldPos.sub(cameraPosition)), normalize(u.uSunDir)), 0), BACK_POWER);
    const day = smoothstep(DAY_LO, DAY_HI, u.uSunDir.y);
    const glow = linearTex.mul(vec3(...LEAF_SUN)).mul(LEAF_TRANSLUCENCY).mul(back).mul(day);
    e.addAssign(select(isLeaf, glow, vec3(0)));
    return e;
  });

  const material = new MeshStandardNodeMaterial({ ...TERRAIN_SURFACE, side: THREE.FrontSide });
  material.vertexColors = false;
  material.positionNode = positionLocal.add(select(isLeafV, sway, vec3(0)));
  material.colorNode = albedo();
  material.emissiveNode = emissive();
  const shade = cloudShadeNode(worldPos, u.uSunDir, u.uTime, u.uCloudCover);
  material.receivedShadowNode = Fn(([shadow]) => shadow.mul(shade));
  material.userData.shader = { uniforms: { ...u, uOreGlow: { value: oreGlowK.array } } };
  material.name = 'terrain (node)';
  return material;
}
