import {
  distance, Fn, attribute, property, varying, uniform, uniformArray, array, texture, uv, vec2, vec3, vec4, float, int, sin, pow, fract, floor,
  dot, max, mix, clamp, select, smoothstep, normalize, abs, positionGeometry, positionLocal, normalLocal,
  renderGroup, modelWorldMatrix, cameraPosition, cameraViewMatrix, materialColor, materialEmissive, dFdx, dFdy, If,
} from 'three/tsl';
import * as THREE from 'three';
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { BIOME_TINT, AO_FLOOR } from './biomeTable.ts';
import { TERRAIN_SURFACE } from './terrainSurface.ts';
import { biomeTintMask } from './terrainTint.ts';
import { terrainTextures } from './terrainTextures.ts';
import { sunDirRef } from '../render/mood.ts';
import { oreGlowTable, GLOW_LAYERS, SUN_UP, SUN_DOWN } from './oreGlow.ts';
import { LEAF_LAYER, SWAY_AMP, SWAY_K, SWAY_W, LEAF_TRANSLUCENCY, BACK_POWER, LEAF_SUN, DAY_LO, DAY_HI } from './leafFeel.ts';
import { BLOCK_NAME } from './blockIds.ts';
import { FACE_ROLE, BLOCK_LAYER_COUNT, TEXTURE_LAYER_COUNT, faceLayerTable, type Photographed } from './materialGrammar.ts';
import { coverMap, COVER_SIZE } from '../render/coverMap.ts';
import { coverReader, landUnderGrass } from '../render/coverNodes.ts';
import { shoreReach, wetByShore } from '../render/waterNodes.ts';
import { lampOnGround } from '../render/lampLight.ts';
import { lampsInWet, rings, veiled, wetness } from '../render/wetStreet.ts';
import { cloudLive } from '../render/cloudShape.ts';
import { SEA_LEVEL } from './oceanProfile.ts';
import { landGradeNode, cloudShadeNode } from '../render/landNodes.ts';
import { skyWeather } from '../render/skyWeather.ts';
import { SMOOTH_CUT, SMOOTH_MARK, SMOOTH_WORN, UNLIT } from './smoothSurface.ts';
import { cloths, farColour, landShadowNode } from './farLandMaps.ts';
import { turfDrift, rockBed } from './farGround.ts';
import { CAVE_DARK, CAVE_GLOW, CAVE_SUN } from './caves/look.ts';
import { BIOMES_ROOM, DARK_STEPS, GLOW_MOST, GLOW_STEPS, HUE_STEPS } from './caves/light.ts';
import { BLOCK_WEARS, layBlock, layGround } from './groundLook.ts';
import type { Float, Vec2, Vec3 } from '../types/nodes.ts';

// The land's material: smooth ground and the plain blocks wear photographed earth, rock, sand
// and snow (world/groundLook.ts); what is made (planks, ore, glass, lanterns) keeps its painted tile from the block
// texture array.
//
// What changes over metres (what the ground is made of, its colours, the hills' shadow) is read in the vertex stage, whose
// vertices stand a metre apart, and carried to the pixels.

const LEAF = float(LEAF_LAYER);

let land: ReturnType<typeof createTerrainNodeMaterial> | null = null;
/** The one every chunk wears. */
export const landMaterial = () => land ??= createTerrainNodeMaterial();

/** A new one. Its uniforms are `userData.shader.uniforms`, which Terrain.tsx writes each frame. */
export function createTerrainNodeMaterial() {
  const { voxelTextures, oreGlowTex } = terrainTextures();
  const u = {
    mood: uniform(0),
    skyHorizon: uniform(new THREE.Color(0.6, 0.75, 0.9)),
    uAoFloor: uniform(new THREE.Color(AO_FLOOR, AO_FLOOR, AO_FLOOR)),
    uTime: uniform(0),
    uSunDir: uniform(sunDirRef.current.clone()),
    /** Over these metres from the eye a cliff's cut face goes back into the plain surface (world/relief.ts): Terrain.tsx ends them where the chunks end. */
    uCliffs: uniform(new THREE.Vector2(40, 64)),
  };
  // Under a closed sky the light comes from all of it, and nothing wet shows a sun that is not there. Where a storm ends there is light to show (render/stormBreak.ts).
  const veil = uniform(0).onFrameUpdate(() => skyWeather.deck * (1 - 0.8 * cloudLive.gap));
  const biomeCount = BIOME_TINT.length / 3;
  const biomeTint = array(Array.from({ length: biomeCount }, (_, i: number) => vec3(...BIOME_TINT.slice(i * 3, i * 3 + 3))));
  const tintMask = array(Array.from(biomeTintMask(TEXTURE_LAYER_COUNT), (v) => float(v)));
  // A Float32Array: the node copies it into its buffer at every render, so a write
  // into it in place reaches the next frame.
  const oreGlowK = uniformArray(oreGlowTable(TEXTURE_LAYER_COUNT) as unknown as number[], 'float').setGroup(renderGroup);
  const faceLayer = array(Array.from(faceLayerTable, (v) => float(v)));

  // VERTEX. The mesher writes the block id to colour r and the biome id to g (per column), and marks a smooth vertex in b.
  // Every table is read here and what it says is carried flat, packed four to a slot: a face has one block and one biome, a
  // read here is per vertex and not per pixel, and WebGPU allows 16 slots between the stages, three's own among them.
  // Over the biome's number and the corner's shade ride the lights under the ground (world/caves/light.ts packLight).
  const rawColor = attribute('color', 'vec3'), vColor = vec3(rawColor.x, rawColor.y.mod(BIOMES_ROOM), rawColor.z);
  const faceRole = select(normalLocal.y.greaterThan(0.5), int(FACE_ROLE.top), select(normalLocal.y.lessThan(-0.5), int(FACE_ROLE.bottom), int(FACE_ROLE.side)));
  const blockIndex = int(clamp(vColor.x.add(0.5), 0, BLOCK_LAYER_COUNT - 1));
  // Four in one: a stage passes sixteen varyings at most, and the shadows and the temporal filter take theirs. Colour b marks a
  // smooth vertex (world/smoothSurface.ts).
  const vKind = varying(vec4(vColor, faceLayer.element(blockIndex.mul(3).add(faceRole))), 'vKind').setInterpolation('flat');
  const blockType = vKind.x, biome = vKind.y, smoothV = vKind.z, texLayerV = vKind.w;
  // The world position at rest: the cloud field keys on it, so the leaf sway must not move it.
  const corner = modelWorldMatrix.mul(vec4(positionGeometry, 1)).xyz;
  // A cliff's stone is cut back from the land's surface (world/relief.ts), and its uv is the way back there: the ground is read at the surface, and far off the stone goes back to it.
  const worn = select(abs(rawColor.z.sub(SMOOTH_WORN)).lessThan(0.05), float(1), float(0)), back = vec3(uv().x, 0, uv().y).mul(worn), worldRest = corner.add(back);
  const filled = back.mul(smoothstep(u.uCliffs.x, u.uCliffs.y, distance(worldRest.xz, cameraPosition.xz)));
  const packed = attribute('aAO', 'float'), bits = floor(packed.div(4)), root = floor(bits.div(64)).div(GLOW_STEPS), hue = floor(rawColor.y.div(BIOMES_ROOM));
  const red = hue.mod(HUE_STEPS + 1).div(HUE_STEPS), green = floor(hue.div(HUE_STEPS + 1)).div(HUE_STEPS);
  const vAt = varying(vec4(corner.add(filled), packed.sub(bits.mul(4))), 'vAt');
  const worldPos = vAt.xyz, ao = vAt.w;
  /** What shines on it, and how much of the sky's light comes there. */
  const vCave = varying(vec4(vec3(red, green, max(float(1).sub(red).sub(green), 0)).mul(root).mul(root).mul(GLOW_MOST), float(1).sub(bits.mod(64).div(DARK_STEPS))), 'vCave');

  // THE GROUND AT A VERTEX. The cover map knows what each column's surface is made of, blended; a hole or a cave under it
  // shows the block that is there.
  const rd = coverReader(coverMap.textures);
  const ground = () => {
    const at = worldRest.xz, block = vColor.x;
    const is = (id: number) => select(abs(block.sub(id)).lessThan(0.5), float(1), float(0));
    const own = vec4(is(5), is(4), select(abs(block.sub(3)).lessThan(0.5).or(block.greaterThan(9.5)), float(1), float(0)), is(2).add(is(1)));
    const shape = rd.shape(at), here = shape.x.add(shape.y).greaterThan(0.01);
    const nx = shape.x.mul(2).sub(1), nz = shape.y.mul(2).sub(1);
    const level = max(float(1).sub(nx.mul(nx)).sub(nz.mul(nz)), 0.05).sqrt();
    // Under the natural ground, or a wall cut where the land lay level: dug.
    const deep = rd.height(at).sub(worldRest.y), cut = select(abs(vColor.z.sub(SMOOTH_CUT)).lessThan(0.1), float(1), float(0));
    const under = select(here, max(smoothstep(0.7, 1.7, deep.mul(level)), smoothstep(0.3, 0.5, level.sub(normalLocal.y)).mul(worn.oneMinus())).max(cut.mul(smoothstep(0.15, 0.6, deep))), float(1));
    const mat = mix(texture(coverMap.textures.mat, at.div(COVER_SIZE)).level(0), own, under);
    const tint = biomeTint.element(int(clamp(vColor.y, 0, biomeCount - 1)));
    const root = select(here, rd.root(at).rgb, vec3(0.24, 0.4, 0.1).mul(tint));
    const far = distance(at, cameraPosition.xz);
    const broad = texture(cloths.cloth, at.div(610)).level(0), mid = texture(cloths.cloth, at.div(143).add(broad.r.mul(0.15))).level(0);
    // Short turf between the blades takes some of their light; far off it is the colour of the land past the loaded chunks
    // (world/farGround.ts), drifting in hue as that does, so the one becomes the other with no line between.
    const tip = select(here, rd.tip(at).rgb, root), close = landUnderGrass(mix(root, tip, 0.22), tip, shape, far).mul(1.12);
    const beyond = farColour(at, far), distant = mix(close, beyond.rgb, beyond.a).mul(turfDrift(root, broad, mid));
    const turf = mix(close, distant, smoothstep(18, 54, far));
    return { mat, open: float(1).sub(under.max(cut)), turf: vec4(turf, shape.w.mul(smoothstep(0.02, 0.3, shape.z))), bed: rockBed(worldRest, broad) };
  };
  const g = ground();
  const vMat = varying(g.mat, 'vGroundMat');
  const vTurf = varying(g.turf, 'vGroundTurf');
  const vWild = varying(texture(coverMap.textures.wild, worldRest.xz.div(COVER_SIZE)).level(0), 'vGroundWild');
  const vNormal = varying(vec4(normalLocal, g.bed), 'vGroundNormal');
  const vLand = varying(vec4(g.open, landShadowNode(worldRest), shoreReach(worldRest.xz)), 'vGroundLand');

  // LEAF SWAY (world/leafFeel.ts): leaves only, phase from the world position so a merged canopy moves as a mass.
  const isLeafV = abs(vColor.x.sub(LEAF)).lessThan(0.5);
  const leafP = worldRest.x.add(worldRest.y).mul(SWAY_K);
  const leafQ = worldRest.z.sub(worldRest.y).mul(SWAY_K);
  const sway = vec3(
    sin(u.uTime.mul(SWAY_W[0]).add(leafP).add(leafQ)).mul(SWAY_AMP),
    0,
    sin(u.uTime.mul(SWAY_W[1]).add(leafP).sub(leafQ)).mul(SWAY_AMP),
  );

  // FRAGMENT. Raw uv, never fract(uv): the array wraps REPEAT, and fract breaks the derivative at every block edge.
  const layerIndex = floor(blockType.add(0.5)), texLayer = floor(texLayerV.add(0.5));

  /** What a painted block gives off by itself, at a point where its tile is `linear` and its glow map `nugget`. */
  const shineOf = (linear: Vec3, nugget: Vec3) => {
    // ORE GLOW (world/oreGlow.ts): nuggets glow at night, light the surface gives, unshadowed.
    const k = oreGlowK.element(int(clamp(layerIndex, 0, TEXTURE_LAYER_COUNT - 1))) as Node as Float;
    const night = float(1).sub(smoothstep(SUN_DOWN, SUN_UP, u.uSunDir.y));
    const ore = pow(nugget, vec3(2.2)).mul(k).mul(night).mul(select(k.greaterThan(0).and(smoothV.lessThan(UNLIT / 2)), float(1), float(0)));
    // LEAF TRANSLUCENCY (world/leafFeel.ts): a back-lit leaf glows with its own colour, warmed, by day.
    const isLeaf = abs(layerIndex.sub(LEAF)).lessThan(0.5);
    const back = pow(max(dot(normalize(worldPos.sub(cameraPosition)), normalize(u.uSunDir)), 0), BACK_POWER);
    const day = smoothstep(DAY_LO, DAY_HI, u.uSunDir.y);
    return ore.add(select(isLeaf, linear.mul(vec3(...LEAF_SUN)).mul(LEAF_TRANSLUCENCY).mul(back).mul(day), vec3(0)));
  };

  // What the one walk over the surface finds, for the colour, the normal, the roughness, the occlusion and the light it gives alike.
  const found = { albedo: property('vec3', 'groundAlbedo'), normal: property('vec3', 'groundNormal'), rough: property('float', 'groundRough'), ao: property('float', 'groundAo') }, shine = property('vec3', 'blockShine');
  const wears = array(Array.from({ length: BLOCK_LAYER_COUNT }, (_, id) => vec2(...(BLOCK_WEARS[BLOCK_NAME[id] as Photographed] ?? [-1, -1]))));
  const albedo = Fn(() => {
    // Gradients are taken before every branch: inside one that splits a 2x2 quad they read lanes that did not run.
    // So the painted blocks' two pictures are read here too, one texel of each for all of the smooth ground, whose uv is 0; and what is made of
    // them is worked out where there is a painted block: 98 of 100 pixels of land have none.
    const dx = vec3(0).toVar('groundDx'), dy = vec3(0).toVar('groundDy'), tile = vec4(0).toVar('blockTile'), nugget = vec3(0).toVar('blockNugget');
    dx.assign(dFdx(worldPos)); dy.assign(dFdy(worldPos)); tile.assign(texture(voxelTextures, uv()).depth(int(texLayer)));
    nugget.assign(texture(oreGlowTex, uv()).depth(int(clamp(layerIndex.sub(GLOW_LAYERS.first), 0, GLOW_LAYERS.count - 1))).rgb);
    shine.assign(vec3(0));
    const n = normalize(vNormal.xyz).toVar('groundFacing');
    const far = distance(worldPos, cameraPosition).toVar('groundFar');
    const shade = clamp(ao.div(3), 0, 1).toVar('groundShade');
    const alpha = float(1).toVar();
    const patches = texture(cloths.cloth, worldPos.xz.div(7.3)).toVar('groundPatch');
    const wet = wetByShore(vLand.zw, worldPos.y, patches.a).toVar();
    If(smoothV.greaterThan(SMOOTH_MARK), () => {
      const rain = wetness.mul(smoothstep(0.5, 0.8, n.y)).mul(0.86); // puddles, and not a flood
      layGround({ p: worldPos, n, dx, dy, far, small: patches, mat: vMat, wild: vWild, turf: vTurf, bed: vNormal.w, open: vLand.x, wet: max(rain, wet), cave: smoothstep(0.6, 0.2, vCave.w).toVar(), ledge: select(abs(smoothV.sub(SMOOTH_WORN)).lessThan(0.05), smoothstep(60, 34, far), float(0)) }, { ...found, glow: shine });
      // Only a skin of water over a thing shines: under the sea itself nothing does.
      const sunk = float(SEA_LEVEL).sub(worldPos.y).toVar();
      found.rough.assign(max(found.rough, wet.mul(smoothstep(0.05, 0.5, sunk)).mul(0.95)));
      // Nor is it darker there for being wet: the bed of a warm sea is as pale as its beach.
      found.albedo.mulAssign(mix(vec3(1), vec3(1.72, 1.7, 1.62), wet.mul(smoothstep(0.1, 1.4, sunk))));
      // In the slots and cracks of a cliff lies what no sun has dried.
      found.albedo.mulAssign(mix(u.uAoFloor.mul(1.2).mul(select(abs(smoothV.sub(SMOOTH_WORN)).lessThan(0.05), float(0.42), float(1))), vec3(1), shade));
    }).Else(() => {
      const pair = wears.element(int(clamp(blockType.add(0.5), 0, BLOCK_LAYER_COUNT - 1)));
      const top = n.y.greaterThan(0.5), layer = select(top, pair.x, pair.y).toVar();
      found.normal.assign(n); found.rough.assign(TERRAIN_SURFACE.roughness); found.ao.assign(1);
      If(layer.greaterThan(-0.5), () => {
        const cell = fract(uv()), rim = cell.min(cell.oneMinus());
        layBlock({
          p: worldPos, n, dx, dy, far, layer, turf: vTurf, wild: vWild, turfed: abs(blockType.sub(1)).lessThan(0.5), lip: cell.y,
          crease: smoothstep(0, 0.045, rim.x.min(rim.y)),
        }, found);
      }).Else(() => {
        // The array holds sRGB bytes at every level and is read raw, so it is decoded here, upstream of lighting.
        found.albedo.assign(pow(tile.rgb, vec3(2.2)));
        alpha.assign(tile.a);
        shine.assign(shineOf(found.albedo, nugget));
        // The biome tint, on the tiles the mask names (world/terrainTint.ts).
        const tint = biomeTint.element(int(clamp(biome, 0, biomeCount - 1)));
        found.albedo.mulAssign(mix(vec3(1), tint, tintMask.element(int(clamp(texLayer, 0, TEXTURE_LAYER_COUNT - 1)))));
      });
      // De-tile: a bounded per-cell value jitter.
      const dh = sin(floor(worldPos.x).mul(12.989).add(floor(worldPos.y).mul(78.233)).add(floor(worldPos.z).mul(37.719))).mul(43758.5453);
      const dressed = abs(blockType.sub(3)).lessThan(0.5);
      found.albedo.mulAssign(fract(dh).sub(0.5).mul(select(dressed, float(0.03), float(0.14))).add(1));
      // Vertex AO toward a floor that is a colour (the sky's hue at a fixed luminance), not grey.
      found.albedo.mulAssign(mix(u.uAoFloor, vec3(1), shade));
      const damp = max(wetness.mul(smoothstep(0.5, 0.9, n.y)), wet);
      found.albedo.mulAssign(mix(float(1), float(0.62), damp));
      found.rough.mulAssign(mix(float(1), float(0.45), damp));
    });
    return vec4(landGradeNode(materialColor.mul(found.albedo), u.mood), alpha);
  });

  const emissive = Fn(() => {
    const e = vec3(materialEmissive).toVar();
    e.addAssign(shine);
    // The lanterns' light on the ground they hang over (render/lampLight.ts), with its own grain and stones standing in it.
    e.addAssign(found.albedo.mul(lampOnGround(worldPos)).mul(found.normal.y.max(0).pow(2).mul(1.1)).mul(found.ao));
    // In the rain the lamps of the village lie in the bare ground between its flags, as in the flags (render/wetStreet.ts).
    If(wetness.greaterThan(0.01).and(found.rough.lessThan(0.5)), () => {
      const ring = vec2(0).toVar(), away = distance(worldPos, cameraPosition).toVar();
      If(away.lessThan(22), () => { ring.assign(rings(worldPos.xz as unknown as Vec2).mul(smoothstep(22, 7, away))); }); // past there nobody sees a drop fall
      const still = smoothstep(0.45, 0.12, found.rough).toVar();
      // The land's own share of the sky is what dry earth throws back, and under a deck of cloud (`veiled`) not that: a road in the rain was dull as felt. So the sky is laid in here, whole where water stands.
      const above = mix(float(0.7), float(1), veiled.mul(1.7)).mul(mix(float(0.2), float(1.5), smoothstep(0.13, 0.07, found.rough)));
      e.addAssign(lampsInWet(worldPos, normalize(vec3(found.normal.x.mul(0.16).add(ring.x), 1, found.normal.z.mul(0.16).add(ring.y))), still, above).mul(still).mul(0.8));
    });
    // Under the ground: the glow on the rock, and the little that is seen of it in the dark, from over it.
    const over = found.normal.y.mul(0.35).add(0.65), up = normalize(vNormal.xyz).toVar(), relief = dot(found.normal, normalize(up.add(vec3(0, 0.7, 0).mul(up.y.negate().max(0).oneMinus())))).max(0).pow(2.4).mul(1.35);
    e.addAssign(found.albedo.mul(vCave.xyz.mul(CAVE_GLOW).mul(relief).add(vec3(...CAVE_DARK).mul(vCave.w.oneMinus()).mul(over))).mul(found.ao));
    // And it is wet: along its edges it throws the glow back.
    If(vCave.w.lessThan(0.5), () => {
      const edge = pow(float(1).sub(dot(found.normal, normalize(cameraPosition.sub(worldPos))).max(0)), 3);
      e.addAssign(vCave.xyz.mul(edge).mul(found.rough.oneMinus()).mul(found.ao).mul(0.5));
    });
    return e;
  });

  const material = new MeshStandardNodeMaterial({ ...TERRAIN_SURFACE, side: THREE.FrontSide });
  material.vertexColors = false;
  const swayed = select(isLeafV, sway, vec3(0));
  material.positionNode = positionLocal.add(filled).add(swayed);
  // The sun has an eye of its own. To it a cliff is cut however far it stands: stone that goes back out is never behind its own shadow.
  material.castShadowPositionNode = positionLocal.add(swayed);
  material.colorNode = albedo(); // first of these to run: the rest read what it found
  material.normalNode = normalize(cameraViewMatrix.mul(vec4(found.normal, 0)).xyz);
  material.roughnessNode = max(found.rough, max(veil.mul(0.45), veiled));
  material.userData.openSky = true; // its own number says how much of the sky's light comes to a wall
  material.aoNode = found.ao.mul(vCave.w);
  material.emissiveNode = emissive();
  const shade = cloudShadeNode(worldPos, u.uSunDir);
  material.receivedShadowNode = Fn(([shadow]: [Vec3]) => shadow.mul(shade).mul(vLand.y).mul(smoothstep(...CAVE_SUN, vCave.w))) as unknown as () => Node; // called with the shadow
  material.userData.shader = { uniforms: { ...u, uOreGlow: { value: oreGlowK.array } } };
  material.name = 'terrain';
  return material;
}
