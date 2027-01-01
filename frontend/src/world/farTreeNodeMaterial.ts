import { NodeMaterial, type Node, type UniformNode } from 'three/webgpu';
import {
  Fn, attribute, varying, uniform, uniformArray, texture, positionGeometry, positionPrevious, cameraPosition, cameraViewMatrix,
  vec2, vec3, vec4, float, int, floor, fract, max, mix, clamp, select, smoothstep, normalize, cross, sin, cos, atan, asin, step,
} from 'three/tsl';
import * as THREE from 'three';
import { TREE_KIND } from './treeKinds.ts';
import { FAR_SHAPES } from './farTrees.ts';
import { LOADED_MASK_SIZE, CHUNK_SIZE } from './loadedChunks.ts';
import { ATLAS_SIDES, ATLAS_LIFTS, ATLAS_COLUMNS, ATLAS_KINDS, type TreeAtlas } from './farTreeAtlas.ts';
import type { ChunkCut } from './farLandNodeMaterial.ts';
import { crownsOver, landShadowNode, levelFor } from './farLandMaps.ts';
import { capCoat, inBlossom, sunkOwn } from '../render/lawLook.ts';
import { wine } from './farGround.ts';
import { TreeLighting, capLight, type TreeSurface } from '../render/trees/treeNodeMaterial.ts';
import { cloudShadeNode } from '../render/landNodes.js';
import { sunDirRef, skyFrameRef } from '../render/mood.js';
import { treeGives } from '../render/livingLight.ts';
import type { Float, Vec2, Vec3 } from '../types/nodes.ts';

// One far tree: a square that faces the eye, showing the picture of its own shape (world/farTreeAtlas.js) taken from the side
// and height nearest to where the eye stands, under the near trees' own light.

class FarTreeMaterial extends NodeMaterial {
  surface!: TreeSurface; // createFarTreeNodeMaterial, below
  declare emissiveNode: Node | null; // three's own (NodeMaterial.setupLighting), missing from its types

  constructor() {
    super();
    this.name = 'far trees';
    this.userData.openSky = true; // render/skyLightNode.ts
    this.lights = true;
    this.fog = true;
    this.side = THREE.DoubleSide;
  }

  override setupLightingModel() { return new TreeLighting(this.surface); }
}

/**
 * `atlas` is bakeTreeAtlas's answer; `reach` a uniform vec2, the metres to which every tree stands and to which the kept
 * share does; `cut` the loaded chunks' mask, under which the near trees stand instead, as they do nearer than `beyond` metres.
 */
export function createFarTreeNodeMaterial({ atlas, reach, cut, beyond }: { atlas: Omit<TreeAtlas, 'tones'>; reach: UniformNode<'vec2'>; cut: ChunkCut; beyond: UniformNode<'float'> }) {
  const keyDir = uniform(new THREE.Vector3(0, 1, 0)).onRenderUpdate((_, self) => self.value.fromArray(skyFrameRef.current.keyDir));
  const key = uniform(new THREE.Color()).onRenderUpdate((_, self) => self.value.copy(skyFrameRef.current.keyColor).multiplyScalar(skyFrameRef.current.keyIntensity)) as unknown as Node<'vec3'>; // three's types multiply a colour by nothing but a float
  const sunDir = uniform(sunDirRef.current).onRenderUpdate(() => sunDirRef.current);
  const origin = uniform(cut.origin);
  const bounds = uniformArray(atlas.bounds, 'vec2');

  const at = attribute('farTree', 'vec4'), look = attribute('farTreeLook', 'vec4');
  const pack = floor(look.w), seed = fract(look.w);
  const picture = floor(pack.div(2)), kept = pack.sub(picture.mul(2));
  const kind = floor(picture.div(FAR_SHAPES)), shapeNo = picture.sub(kind.mul(FAR_SHAPES));
  const bound = bounds.element(int(picture)) as Node as Node<'vec2'>;
  const away = at.xz.sub(cameraPosition.xz).length().toVar();
  // Past the full ring only the kept share stands, each a little larger for those it stands for; every change of size is
  // a slow one with distance, so nothing pops.
  const thin = smoothstep(reach.x.mul(0.78), reach.x, away);
  const last = float(1).sub(smoothstep(reach.y.mul(0.8), reach.y, away));
  const chunk = floor(at.xz.div(CHUNK_SIZE)).sub(origin);
  const inside = chunk.x.greaterThanEqual(0).and(chunk.y.greaterThanEqual(0)).and(chunk.x.lessThan(LOADED_MASK_SIZE)).and(chunk.y.lessThan(LOADED_MASK_SIZE));
  const near = inside.and(texture(cut.tex, chunk.add(0.5).div(LOADED_MASK_SIZE)).level(float(0)).r.greaterThan(0.5)).or(away.lessThan(beyond));
  const size = at.w.mul(mix(float(1).sub(thin), thin.mul(0.35).add(1).mul(last), kept)).mul(select(near, float(0), float(1))).toVar();

  const middle = at.xyz.add(vec3(0, bound.x.mul(size), 0));
  const toEye = normalize(cameraPosition.sub(middle)).toVar();
  const right = normalize(cross(vec3(0, 1, 0), toEye)).toVar();
  const up = cross(toEye, right);
  const corner = positionGeometry.xy; // -1 to 1
  const world = middle.add(right.mul(corner.x).add(up.mul(corner.y)).mul(bound.y.mul(size)));

  // Which picture. A tree changes sides and heights at a point of its own, so a wood never turns all at once.
  const yaw = look.x;
  const turns = atan(toEye.x, toEye.z).sub(yaw).div(Math.PI * 2);
  const own = seed.mul(0.5).sub(0.25);
  const side = floor(fract(turns.add(2)).mul(ATLAS_SIDES).add(0.5).add(own.mul(0.6)));
  const seen = select(side.greaterThanEqual(ATLAS_SIDES), side.sub(ATLAS_SIDES), select(side.lessThan(0), side.add(ATLAS_SIDES), side));
  const lift = asin(clamp(toEye.y, -1, 1)).sub(ATLAS_LIFTS[0]).div(ATLAS_LIFTS[1] - ATLAS_LIFTS[0]);
  const above = select(lift.greaterThan(own.add(0.5)), float(ATLAS_SIDES), float(0));
  const column = seen.add(above).add(shapeNo.mul(ATLAS_SIDES * ATLAS_LIFTS.length));
  const uv = varying(vec2(column.add(corner.x.mul(0.5)).add(0.5).div(ATLAS_COLUMNS), float(1).sub(kind.add(corner.y.mul(0.5)).add(0.5).div(ATLAS_KINDS.length))), 'vTreeUv');
  const turn = varying(vec2(sin(yaw), cos(yaw)), 'vTreeTurn').setInterpolation('flat');
  const own2 = varying(look.yz, 'vTreeOwn').setInterpolation('flat');
  // Needles, and boughs under snow, let little light through; a dead tree none.
  const dead = step(0.5, kind.sub(TREE_KIND.snag).abs()).oneMinus();
  const leafy = float(1).sub(step(0.5, kind.sub(TREE_KIND.pine).mul(kind.sub(TREE_KIND.snowpine)).abs()).oneMinus().mul(0.75)).sub(dead);
  const isCap = step(1, kind.sub(TREE_KIND.bigcap).mul(kind.sub(TREE_KIND.stool)).abs()).oneMinus(); // flesh lets none through
  const through = varying(leafy.mul(0.7).mul(isCap.oneMinus()), 'vTreeThrough').setInterpolation('flat');
  const hue = varying(mix(wine, vec3(1), dead), 'vTreeHue').setInterpolation('flat');
  // The light a tree gets is its own middle's: the hills', the clouds' and the trees' between it and the key light.
  const between = crownsOver(at.xz.add(keyDir.xz.div(max(keyDir.y, 0.2)).mul(5)), levelFor(away));
  const light = varying(landShadowNode(middle).mul(cloudShadeNode(middle, sunDir)).mul(float(1).sub(between.mul(0.3))), 'vTreeLight');

  const paint = atlas.colour.picture.sample(uv).toVar('treePaint');
  const shape = atlas.shape.picture.sample(uv).toVar('treeShape');
  const m = shape.rgb.mul(2).sub(1);
  const n = normalize(vec3(m.x.mul(turn.y).add(m.z.mul(turn.x)), m.y, m.z.mul(turn.y).sub(m.x.mul(turn.x)))).toVar('treeNormal');

  const material = new FarTreeMaterial();
  material.positionNode = Fn(() => { positionPrevious.assign(world); return world; })();
  material.colorNode = vec4(inBlossom((capCoat(paint.rgb.mul(paint.rgb) as unknown as Vec3, own2.x as unknown as Float) as unknown as Node<'vec3'>).mul(vec3(1).add(vec3(0.2, 0.02, -0.2).mul(own2.x))), sunkOwn(own2.x, own2.y)).mul(own2.y).mul(hue), 1);
  // By night the mushrooms' gills, which look down, shine across the water, and through the cap above them as through a lamp's shade.
  const caps = varying(isCap, 'vTreeCap').setInterpolation('flat');
  material.emissiveNode = capLight(paint.rgb.mul(paint.rgb), sunDir as unknown as Node<'vec3'>).mul(smoothstep(0.3, -0.4, n.y).mul(0.55).add(0.45)).mul(caps).mul(0.6)
    .add(treeGives(at.xz as unknown as Vec2).mul(smoothstep(-0.2, 0.9, n.y).mul(0.8).add(0.2)).mul(shape.a).mul(paint.g.add(paint.r).add(0.3)).mul(dead.oneMinus()).mul(0.62)); // in the night without end every crown shines
  // A crown's fringe is thinner than a coarse mip can hold: the cut eases as the picture shrinks, so a wood keeps its mass.
  material.maskNode = paint.a.greaterThan(varying(mix(0.42, 0.26, smoothstep(80, 500, away)), 'vTreeCut'));
  material.normalNode = normalize(cameraViewMatrix.mul(vec4(n, 0)).xyz);
  material.receivedShadowNode = Fn(([shadow]: [Node<'float'>]) => shadow.mul(light)) as unknown as () => Node; // its types leave out the shadow it is handed
  material.surface = { leaf: float(1), through, ao: shape.a, key: key.mul(light) };
  return material;
}
