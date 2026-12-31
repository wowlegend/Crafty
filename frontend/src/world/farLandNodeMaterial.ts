import { MeshStandardNodeMaterial, type Node, type UniformNode } from 'three/webgpu';
import {
  Fn, attribute, varying, uniform, texture, positionGeometry, positionPrevious, cameraPosition, cameraViewMatrix, vec3, vec4,
  float, int, floor, fract, max, min, mix, mod, dot, clamp, select, smoothstep, normalize, vec2,
} from 'three/tsl';
import * as THREE from 'three';
import { LOADED_MASK_SIZE, CHUNK_SIZE } from './loadedChunks.ts';
import { FAR_LEVELS, FAR_STEP } from './farLevels.ts';
import { RING_CELLS, MORPH_FROM, MORPH_TO } from './farPatches.ts';
import { coarser, heightAtTexel, holding, readKey, readLand, crownsOver } from './farLandMaps.ts';
import { paintLand } from './farGround.ts';
import { EASY, STEEP } from './relief.ts';
import { TERRAIN_SURFACE } from './terrainSurface.ts';
import { landGradeNode, cloudShadeNode } from '../render/landNodes.js';
import { moodRef, sunDirRef, skyFrameRef } from '../render/mood.js';

// The land past the loaded chunks (render/FarLand.jsx draws it): patches of one grid stood on the far maps in the vertex
// shader, painted by world/farGround.js, lit and shadowed like the near ground, down to the beds of the
// seas and rivers; the water over them is render/WaterSurface.tsx's one sheet.

/** The crowns' middle over the ground, metres: how far a tree's shadow falls from it. */
const CROWN_HEIGHT = 7;

/** How far inside the loaded chunks `xz` lies, metres, up to a chunk's width: 0 outside them. */
function insideLoaded(xz: Node<'vec2'>, maskTex: THREE.Texture, origin: Node<'vec2'>) {
  const at = floor(xz.div(CHUNK_SIZE)).sub(origin), from = fract(xz.div(CHUNK_SIZE)).mul(CHUNK_SIZE);
  const here = (di: number, dj: number) => {
    const c = at.add(vec2(di, dj));
    const inside = c.x.greaterThanEqual(0).and(c.y.greaterThanEqual(0)).and(c.x.lessThan(LOADED_MASK_SIZE)).and(c.y.lessThan(LOADED_MASK_SIZE));
    return inside.and(texture(maskTex, c.add(0.5).div(LOADED_MASK_SIZE)).level(float(0)).r.greaterThan(0.5));
  };
  const past = (di: number, dj: number, m: Node<'float'>) => select(here(di, dj), float(CHUNK_SIZE), m);
  const least = min(min(past(-1, 0, from.x), past(1, 0, from.x.oneMinus().add(CHUNK_SIZE - 1))), min(past(0, -1, from.y), past(0, 1, from.y.oneMinus().add(CHUNK_SIZE - 1))));
  return select(here(0, 0), least, float(0));
}
/** A chunk's smooth surface stops half a cell short of its far sides, and on a cliff the two grounds are metres apart where they meet: the far
 *  ground runs on under the chunks' edge, falling away from SKIRT_FROM metres in, and ends SKIRT_M in. */
const SKIRT_M = 5.5, SKIRT_FROM = 1.92;

/** The loaded chunks' mask as the shaders read it: world/loadedChunks.js buildLoadedMask's bytes and its corner, in chunks. */
export interface ChunkCut { tex: THREE.Texture; origin: THREE.Vector2 }
/**
 * The far land's material. `step` is the grid's stride in cells (world/farPatches.js patchGrid), `forest` a uniform vec2:
 * metres from which the forest's roof takes over from single trees, and by which it has. `cut` is given for the patches that share ground with loaded
 * chunks, whose own grid has every cell.
 */
export function createFarLandNodeMaterial({ step = 1, forest = uniform(new THREE.Vector2(450, 640)), cut = null }: { step?: number; forest?: UniformNode<'vec2'>; cut?: ChunkCut | null } = {}) {
  const live = {
    mood: uniform(0).onRenderUpdate(() => moodRef.current),
    sunDir: uniform(sunDirRef.current).onRenderUpdate(() => sunDirRef.current),
    keyDir: uniform(new THREE.Vector3(0, 1, 0)).onRenderUpdate((_, self) => self.value.fromArray(skyFrameRef.current.keyDir)),
  };

  // VERTEX. A vertex stands on a texel of its patch's map; as its ring ends it slides to the nearest vertex of the next
  // coarser grid and takes that map's height, so it meets the coarser patch exactly.
  const patch = attribute('farPatch', 'vec4');
  const own = int(patch.w);
  const g = positionGeometry.xz;
  const at = patch.xy.add(g.mul(patch.z));
  const ring = at.sub(cameraPosition.xz).length().div(patch.z.mul(RING_CELLS));
  const level = holding(at, own).toVar();
  const slide = select(own.lessThan(FAR_LEVELS - 1), clamp(ring.sub(MORPH_FROM).div(MORPH_TO - MORPH_FROM), 0, 1), float(0)).toVar();
  /** Where the vertex at `v` stands: x, height, z. */
  const placed = (v: Node<'vec2'>) => {
    const here = patch.xy.add(v.mul(patch.z)), coarse = patch.xy.add(v.sub(mod(v, step * 2)).mul(patch.z)), flat = mix(here, coarse, slide);
    return vec3(flat.x, mix(heightAtTexel(here, holding(here, own), own), heightAtTexel(coarse, holding(coarse, coarser(own)), coarser(own)), slide), flat.y);
  };
  // The patches at the chunks' edge have every cell of the map, or a cliff's gullies stand metres behind the chunk that ends in them. Where the
  // others have every second one, a vertex between two of theirs stands on their line, so no crack opens.
  const seam = select(g.y.equal(0).or(g.y.equal(FAR_STEP)), vec2(mod(g.x, step), 0), select(g.x.equal(0).or(g.x.equal(FAR_STEP)), vec2(0, mod(g.y, step)), vec2(0)));
  const spot = (cut && step > 1 ? placed(g.sub(seam)).add(placed(g.add(seam))).mul(0.5) : placed(g)).toVar();
  const stand = spot.xz, ground = spot.y;
  const skirt = cut ? insideLoaded(stand, cut.tex, uniform(cut.origin)).sub(SKIRT_FROM).max(0).mul(3) : float(0);
  const world = vec3(stand.x, ground.sub(0.06).sub(skirt), stand.y);
  const vWorld = varying(world, 'vFarWorld');
  const vLevel = varying(float(level), 'vFarLevel').setInterpolation('flat');
  const vSlide = varying(slide, 'vFarSlide');
  const vKey = varying(readKey(stand, level, slide), 'vFarKey');

  // FRAGMENT.
  const toEye = cameraPosition.sub(vWorld);
  const far = toEye.length().toVar('farAway');
  const view = toEye.div(far).toVar('farView');
  const lvl = int(vLevel.add(0.5));
  const land = readLand(vWorld.xz, lvl, vSlide);
  const nxz = land.a.xy;
  const n = vec3(nxz.x, float(1).sub(dot(nxz, nxz)).max(0.02).sqrt(), nxz.y).toVar('farNormal');
  const roofed = smoothstep(forest.x, forest.y, far).toVar('roofed');
  const paint = paintLand({
    p: vWorld, n, g: land.b.rgb, snow: land.c.x, arid: land.a.z, bare: land.a.w, trees: land.c.z, conifer: land.c.w, far, view, roofed,
  });
  // Under single trees the ground is in their shade: the crown between it and the light, and the crown over it.
  const cast = live.keyDir.xz.div(max(live.keyDir.y, 0.12)).mul(CROWN_HEIGHT);
  const under = land.b.a;
  const between = crownsOver(vWorld.xz.add(cast), lvl);
  const treeShade = float(1).sub(max(between, under.mul(0.6)).mul(0.82).mul(float(1).sub(roofed))).toVar('treeShade');
  const openness = land.c.y;

  const material = new MeshStandardNodeMaterial({ roughness: 1, metalness: TERRAIN_SURFACE.metalness });
  material.vertexColors = false;
  material.positionNode = Fn(() => {
    positionPrevious.assign(world); // the ground stands still: its motion on screen is the camera's alone
    return world;
  })();
  const dry = mix(paint.albedo.mul(mix(1, 0.72, under.mul(float(1).sub(roofed)))), paint.roofed.albedo, roofed);
  material.colorNode = vec4(landGradeNode(dry, live.mood), 1);
  material.emissiveNode = paint.glow.mul(under.mul(0.7).oneMinus()).mul(roofed.mul(paint.roofed.wood).oneMinus()).add(paint.roofed.glow.mul(roofed)); // flowers shine by night
  const lit = mix(paint.normal, paint.roofed.normal, roofed);
  material.normalNode = normalize(cameraViewMatrix.mul(vec4(lit, 0)).xyz);
  // In shade the only light is the sky's. More of it comes from the side away from the hill, so the shape still turns.
  const fill = normalize(vec3(live.keyDir.x.negate().mul(0.5), 0.9, live.keyDir.z.negate().mul(0.5)));
  // Up to where the land is loaded a cliff has the light that the near one has (world/terrainNodeMaterial.ts), or in its own shade it stood black behind a grey one.
  // Dry land has it at every slope: sand in a canyon's shade was mud.
  const cliff = max(smoothstep(EASY, STEEP, n.y), smoothstep(0.35, 0.7, land.a.z)).mul(smoothstep(760, 380, far));
  material.aoNode = mix(openness.mul(dot(lit, fill).mul(0.75).add(0.42)), max(openness, 0.8), cliff);
  const cloud = cloudShadeNode(vWorld, live.sunDir);
  material.receivedShadowNode = Fn(([shadow]: [Node<'float'>]) => shadow.mul(cloud).mul(vKey).mul(treeShade)) as unknown as () => Node; // its types leave out the shadow it is handed
  if (cut) material.maskNode = insideLoaded(vWorld.xz, cut.tex, uniform(cut.origin)).lessThan(SKIRT_M);
  material.name = 'far land';
  material.userData.openSky = true; // render/skyLightNode.ts
  return material;
}
