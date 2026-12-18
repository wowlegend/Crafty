import { Fn, uniform, texture, vertexColor, materialColor, positionWorld, vec2, vec3, vec4, floor, float, distance, dot, mix, abs, smoothstep } from 'three/tsl';
import * as THREE from 'three';
import { TERRAIN_SURFACE } from './terrainSurface.js';
import { LOADED_MASK_SIZE, CHUNK_SIZE } from './loadedChunks.js';
import { moodRef, sunDirRef, cloudCoverRef } from '../render/mood.js';
import { landGradeNode, cloudShadeNode, HazedStandardNodeMaterial } from '../render/landNodes.js';
import { FAR_WATER_Y, FAR_WATER_BAND } from './farWater.js';
import { NIGHT_DESAT, NIGHT_SUN_Y } from '../render/oceanLook.js';

// The far horizon's material for three's WebGPURenderer (`?renderer=webgpu`; docs/superpowers/plans/
// 2026-12-01-webgpu-renderer-plan.md, step 2). That renderer does not run onBeforeCompile, so world/FarField.jsx's GLSL
// patch is written here again as nodes, from the same constants: the hole punched over every loaded chunk, the
// danger-mood grade, the far sea's night (world/farWater.js), the cloud shade and the aerial haze, on vertex colours
// with the ring's smooth normals. Only the WebGPU path imports
// this module (render/webgpuRenderer.js), so three's node build stays out of the boot bundle. As on the terrain, the
// cloud shade dims the sun, the one shadow-casting light, through receivedShadowNode.

/**
 * world/loadedChunks.js loadedMaskGlsl's twin: true where `worldPos` lies over a chunk the mask marks loaded, read from
 * `maskTex` (R8, `size` x `size` chunks) whose corner chunk is `origin` (a vec2 uniform).
 */
export function overLoadedChunkNode(worldPos, maskTex, origin, size = LOADED_MASK_SIZE) {
  const lmx = floor(worldPos.x.div(CHUNK_SIZE)).sub(origin.x);
  const lmz = floor(worldPos.z.div(CHUNK_SIZE)).sub(origin.y);
  const inside = lmx.greaterThanEqual(0).and(lmz.greaterThanEqual(0)).and(lmx.lessThan(size)).and(lmz.lessThan(size));
  const loaded = texture(maskTex, vec2(lmx.add(0.5), lmz.add(0.5)).div(size)).r.greaterThan(0.5);
  return inside.and(loaded);
}

/** world/farWater.js farWaterNight as a node: how far a fragment at `worldY` goes toward its luminance, sun's y `sunY`. */
export function farWaterNightNode(worldY, sunY) {
  const night = float(1).sub(smoothstep(NIGHT_SUN_Y[1], NIGHT_SUN_Y[0], sunY));
  return night.mul(NIGHT_DESAT).mul(float(1).sub(smoothstep(0, FAR_WATER_BAND, abs(worldY.sub(FAR_WATER_Y)))));
}

/**
 * The far field's node material, the twin of FarField.jsx's makeFarMaterial and called the same way. `maskOrigin` is
 * the Vector2 FarField moves in place. Its uniforms are `userData.shader.uniforms`, under the classic material's names,
 * so FarField's per-frame writes reach them.
 */
export function createFarFieldNodeMaterial(maskTex, maskOrigin, hole = null) {
  const u = {
    skyHorizon: uniform(new THREE.Color(0.6, 0.75, 0.9)),
    mood: uniform(moodRef.current),
    uTime: uniform(0),
    uSunDir: uniform(sunDirRef.current.clone()),
    uCloudCover: uniform(cloudCoverRef.current),
    uMaskOrigin: uniform(maskOrigin),
  };
  const material = new HazedStandardNodeMaterial({ roughness: 1, metalness: TERRAIN_SURFACE.metalness }, u.skyHorizon);
  // The grade reads the vertex colour times the material colour, as the GLSL's color_fragment does before it grades;
  // three's own vertex-colour multiply would come after the colour node, so it stays off.
  material.vertexColors = false;
  material.colorNode = Fn(() => {
    const graded = landGradeNode(materialColor.rgb.mul(vertexColor().rgb), u.mood);
    const luma = vec3(dot(graded, vec3(0.2126, 0.7152, 0.0722)));
    return vec4(mix(graded, luma, farWaterNightNode(positionWorld.y, u.uSunDir.y)), float(1));
  })();
  // The horizon ring's hole is the near ring's disk (FarField.jsx makeFarMaterial's `hole`), not the loaded chunks.
  if (hole) u.uHole = uniform(hole);
  material.maskNode = hole
    ? distance(positionWorld.xz, u.uHole.xy).greaterThanEqual(u.uHole.z)
    : overLoadedChunkNode(positionWorld, maskTex, u.uMaskOrigin).not();
  const shade = cloudShadeNode(positionWorld, u.uSunDir, u.uTime, u.uCloudCover);
  material.receivedShadowNode = Fn(([shadow]) => shadow.mul(shade));
  material.userData.shader = { uniforms: u };
  material.name = 'far field (node)';
  return material;
}
