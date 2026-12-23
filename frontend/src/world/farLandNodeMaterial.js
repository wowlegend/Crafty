import { MeshStandardNodeMaterial } from 'three/webgpu';
import {
  Fn, attribute, varying, uniform, texture, positionGeometry, positionPrevious, cameraPosition, cameraViewMatrix, vec2, vec3, vec4,
  float, int, floor, fract, max, min, mix, mod, dot, clamp, pow, select, sign, smoothstep, normalize, reflect,
} from 'three/tsl';
import * as THREE from 'three';
import { LOADED_MASK_SIZE, CHUNK_SIZE } from './loadedChunks.js';
import { FAR_LEVELS, FAR_SEA_Y } from './farLevels.js';
import { RING_CELLS, MORPH_FROM, MORPH_TO } from './farPatches.js';
import { heightAtTexel, readLand, crownsOver, cloths } from './farLandMaps.js';
import { paintLand } from './farGround.js';
import { FAR_WATER_SINK } from './farField.js';
import { TERRAIN_SURFACE } from './terrainSurface.js';
import { landGradeNode, cloudShadeNode } from '../render/landNodes.js';
import { moodRef, sunDirRef, cloudCoverRef, skyFrameRef } from '../render/mood.js';
import { windTime } from '../render/windNode.js';

// The land past the loaded chunks (render/FarLand.jsx draws it): patches of one grid stood on the far maps in the vertex
// shader, painted by world/farGround.js, lit and shadowed like the near ground, with the seas and rivers between. Only the
// WebGPU path imports this module.

/** The crowns' middle over the ground, metres: how far a tree's shadow falls from it. */
const CROWN_HEIGHT = 5;
/** Metres round the eye where render/Ocean.jsx's waves lie over the far water, which keeps under their troughs there. */
const OCEAN_NEAR = [104, 150];

class FarLandMaterial extends MeshStandardNodeMaterial {
  setupOutput(builder, out) {
    return super.setupOutput(builder, vec4(this.overWater(out.rgb), out.a));
  }
}

/** Whether `xz` lies over a loaded chunk, and stays over one 0.4 m further out, so the two grounds overlap by a hand. */
function overLoaded(xz, maskTex, origin) {
  const on = (q) => {
    const c = floor(q.div(CHUNK_SIZE)).sub(origin);
    const inside = c.x.greaterThanEqual(0).and(c.y.greaterThanEqual(0)).and(c.x.lessThan(LOADED_MASK_SIZE)).and(c.y.lessThan(LOADED_MASK_SIZE));
    return inside.and(texture(maskTex, c.add(0.5).div(LOADED_MASK_SIZE)).level(0).r.greaterThan(0.5));
  };
  return on(xz).and(on(xz.add(sign(fract(xz.div(CHUNK_SIZE)).sub(0.5)).mul(0.4))));
}

/**
 * The far land's material. `step` is the grid's stride in cells (world/farPatches.js patchGrid), `forest` a uniform vec2:
 * metres from which the forest's roof takes over from single trees, and by which it has. `cut` ({ tex, origin }, the loaded
 * chunks' mask) is given for the patches that share ground with loaded chunks.
 */
export function createFarLandNodeMaterial({ step = 1, forest = uniform(new THREE.Vector2(450, 640)), cut = null } = {}) {
  const live = {
    mood: uniform(0).onRenderUpdate(() => moodRef.current),
    sunDir: uniform(sunDirRef.current).onRenderUpdate(() => sunDirRef.current),
    keyDir: uniform(new THREE.Vector3(0, 1, 0)).onRenderUpdate((_, self) => self.value.fromArray(skyFrameRef.current.keyDir)),
    keyLight: uniform(new THREE.Color()).onRenderUpdate((_, self) => self.value.copy(skyFrameRef.current.keyColor).multiplyScalar(skyFrameRef.current.keyIntensity)),
    cover: uniform(1).onRenderUpdate(() => cloudCoverRef.current),
    horizon: uniform(new THREE.Color()).onRenderUpdate((_, self) => self.value.copy(skyFrameRef.current.skyHorizon)),
    zenith: uniform(new THREE.Color()).onRenderUpdate((_, self) => self.value.copy(skyFrameRef.current.skyMid)),
  };

  // VERTEX. A vertex stands on a texel of its patch's map; as its ring ends it slides to the nearest vertex of the next
  // coarser grid and takes that map's height, so it meets the coarser patch exactly.
  const patch = attribute('farPatch', 'vec4');
  const level = int(patch.w);
  const g = positionGeometry.xz;
  const at = patch.xy.add(g.mul(patch.z));
  const coarse = patch.xy.add(g.sub(mod(g, step * 2)).mul(patch.z));
  const away = at.sub(cameraPosition.xz).length();
  const ring = away.div(patch.z.mul(RING_CELLS));
  const slide = select(level.lessThan(FAR_LEVELS - 1), clamp(ring.sub(MORPH_FROM).div(MORPH_TO - MORPH_FROM), 0, 1), float(0)).toVar();
  const ground = mix(heightAtTexel(at, level), heightAtTexel(coarse, min(level.add(1), FAR_LEVELS - 1)), slide).toVar();
  const stand = mix(at, coarse, slide);
  const sea = mix(float(FAR_SEA_Y - FAR_WATER_SINK), float(FAR_SEA_Y - 0.25), smoothstep(...OCEAN_NEAR, away));
  const world = vec3(stand.x, max(ground.sub(0.06), sea), stand.y);
  const vWorld = varying(world, 'vFarWorld');
  const vGround = varying(ground, 'vFarGround');
  const vLevel = varying(patch.w, 'vFarLevel').setInterpolation('flat');
  const vSlide = varying(slide, 'vFarSlide');

  // FRAGMENT.
  const toEye = cameraPosition.sub(vWorld);
  const far = toEye.length().toVar('farAway');
  const view = toEye.div(far).toVar('farView');
  const lvl = int(vLevel.add(0.5));
  const land = readLand(vWorld.xz, lvl, vSlide);
  const nxz = land.a.xy;
  const n = vec3(nxz.x, float(1).sub(dot(nxz, nxz)).max(0.02).sqrt(), nxz.y).toVar('farNormal');
  const p = vec3(vWorld.x, vGround, vWorld.z);
  const roofed = smoothstep(forest.x, forest.y, far).toVar('roofed');
  const paint = paintLand({
    p, n, g: land.b.rgb, snow: land.c.x, arid: land.a.z, bare: land.a.w, trees: land.c.z, conifer: land.c.w, far, view, roofed,
  });
  // Under single trees the ground is in their shade: the crown between it and the light, and the crown over it.
  const cast = live.keyDir.xz.div(max(live.keyDir.y, 0.12)).mul(CROWN_HEIGHT);
  const under = land.b.a;
  const between = crownsOver(vWorld.xz.add(cast), lvl);
  const treeShade = float(1).sub(max(between, under.mul(0.6)).mul(0.82).mul(float(1).sub(roofed))).toVar('treeShade');
  const wet = float(1).sub(smoothstep(FAR_SEA_Y - 0.12, FAR_SEA_Y + 0.04, vGround)).toVar('farWet');
  const openness = land.c.y;

  // WATER: aqua over the sand of the shallows to deep teal, rippled, with the sky and the key light on it.
  const depth = float(FAR_SEA_Y).sub(vGround);
  const calm = float(1).sub(smoothstep(300, 1500, far).mul(0.75));
  const r1 = texture(cloths.slope, vWorld.xz.div(47).add(vec2(windTime.mul(0.011), windTime.mul(0.007)))).mul(2).sub(1);
  const r2 = texture(cloths.slope, vWorld.zx.div(173).sub(vec2(windTime.mul(0.004), windTime.mul(0.006)))).mul(2).sub(1);
  const ripple = normalize(vec3(r1.r.mul(0.10).add(r2.r.mul(0.08)).mul(calm), 1, r1.g.mul(0.10).add(r2.g.mul(0.08)).mul(calm))).toVar('ripple');
  const shallow = smoothstep(0, 7, depth);
  const waterColour = mix(mix(vec3(0.42, 0.62, 0.45), vec3(0.055, 0.42, 0.42), smoothstep(0, 1.6, depth)), vec3(0.012, 0.13, 0.19), shallow);

  const material = new FarLandMaterial({ roughness: 1, metalness: TERRAIN_SURFACE.metalness });
  material.vertexColors = false;
  material.positionNode = Fn(() => {
    positionPrevious.assign(world); // the ground stands still: its motion on screen is the camera's alone
    return world;
  })();
  const dry = mix(paint.albedo.mul(mix(1, 0.72, under.mul(float(1).sub(roofed)))), paint.roofed.albedo, roofed);
  material.colorNode = vec4(landGradeNode(mix(dry, waterColour, wet), live.mood), 1);
  const lit = mix(mix(paint.normal, paint.roofed.normal, roofed), ripple, wet);
  material.normalNode = normalize(cameraViewMatrix.mul(vec4(lit, 0)).xyz);
  // In shade the only light is the sky's. More of it comes from the side away from the hill, so the shape still turns.
  const fill = normalize(vec3(live.keyDir.x.negate().mul(0.5), 0.9, live.keyDir.z.negate().mul(0.5)));
  material.aoNode = mix(openness.mul(dot(lit, fill).mul(0.75).add(0.42)), float(1), wet);
  const cloud = cloudShadeNode(vWorld, live.sunDir, windTime, live.cover);
  material.receivedShadowNode = Fn(([shadow]) => shadow.mul(cloud).mul(land.key).mul(mix(treeShade, float(1), wet)));
  material.overWater = (rgb) => {
    const back = reflect(view.negate(), ripple);
    const sky = mix(live.horizon, live.zenith, smoothstep(0.02, 0.55, back.y));
    const facing = max(dot(view, ripple), 0);
    const mirror = pow(float(1).sub(facing), 5).mul(0.86).add(0.05);
    const spark = pow(max(dot(back, live.keyDir), 0), mix(220, 60, smoothstep(100, 1200, far))).mul(0.5);
    return mix(rgb, mix(rgb, sky, mirror).add(live.keyLight.mul(spark).mul(land.key)), wet);
  };
  if (cut) material.maskNode = overLoaded(vWorld.xz, cut.tex, uniform(cut.origin)).not();
  material.name = 'far land (node)';
  return material;
}
