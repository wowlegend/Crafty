import { MeshLambertNodeMaterial } from 'three/webgpu';
import {
  Fn, attribute, varying, uniform, uniformArray, texture, positionGeometry, positionPrevious, cameraPosition, cameraViewMatrix,
  vec2, vec3, vec4, float, int, floor, fract, max, mix, dot, clamp, select, smoothstep, normalize, cross, sin, cos, atan, asin, pow,
} from 'three/tsl';
import * as THREE from 'three';
import { TREE_KINDS, TREE_KIND } from './treeKinds.js';
import { LOADED_MASK_SIZE, CHUNK_SIZE } from './loadedChunks.js';
import { ATLAS_SIDES, ATLAS_LIFTS, ATLAS_COLUMNS, ATLAS_MARGIN } from './farTreeAtlas.js';
import { crownsOver, landShadowNode, levelFor } from './farLandMaps.js';
import { TREE_SCALE_MIN, TREE_SCALE_SPAN } from '../render/treeField.js';
import { cloudShadeNode } from '../render/landNodes.js';
import { sunDirRef, cloudCoverRef, skyFrameRef } from '../render/mood.js';
import { windTime } from '../render/windNode.js';

// One far tree: a square that faces the eye, showing the picture of its model (world/farTreeAtlas.js) taken from the side and
// height nearest to where the eye stands, lit by the model's own normals. WebGPU path only.

/**
 * `atlas` is bakeTreeAtlas's answer; `reach` a uniform vec2, the metres to which every tree stands and to which the kept
 * share does; `cut` the loaded chunks' mask, under which the near trees stand instead.
 */
export function createFarTreeNodeMaterial({ atlas, reach, cut }) {
  const keyDir = uniform(new THREE.Vector3(0, 1, 0)).onRenderUpdate((_, self) => self.value.fromArray(skyFrameRef.current.keyDir));
  const keyLight = uniform(new THREE.Color()).onRenderUpdate((_, self) => self.value.copy(skyFrameRef.current.keyColor).multiplyScalar(skyFrameRef.current.keyIntensity));
  const sunDir = uniform(sunDirRef.current).onRenderUpdate(() => sunDirRef.current);
  const cover = uniform(1).onRenderUpdate(() => cloudCoverRef.current);
  const origin = uniform(cut.origin);
  const bounds = uniformArray(atlas.bounds, 'vec2');

  const tree = attribute('farTree', 'vec4');
  const pack = floor(tree.w), seed = fract(tree.w);
  const kind = floor(pack.div(2)), kept = pack.sub(kind.mul(2));
  const bound = bounds.element(int(kind));
  const away = tree.xz.sub(cameraPosition.xz).length().toVar();
  // Past the full ring only the kept share stands, each a little larger for those it stands for; every change of size is
  // a slow one with distance, so nothing pops.
  const thin = smoothstep(reach.x.mul(0.78), reach.x, away);
  const last = float(1).sub(smoothstep(reach.y.mul(0.8), reach.y, away));
  const chunk = floor(tree.xz.div(CHUNK_SIZE)).sub(origin);
  const inside = chunk.x.greaterThanEqual(0).and(chunk.y.greaterThanEqual(0)).and(chunk.x.lessThan(LOADED_MASK_SIZE)).and(chunk.y.lessThan(LOADED_MASK_SIZE));
  const near = inside.and(texture(cut.tex, chunk.add(0.5).div(LOADED_MASK_SIZE)).level(0).r.greaterThan(0.5));
  const size = float(TREE_SCALE_MIN).add(fract(seed.mul(7.919)).mul(TREE_SCALE_SPAN))
    .mul(mix(float(1).sub(thin), thin.mul(0.4).add(1).mul(last), kept)).mul(select(near, float(0), float(1))).toVar();

  const middle = tree.xyz.add(vec3(0, bound.x.mul(size), 0));
  const toEye = normalize(cameraPosition.sub(middle)).toVar();
  const right = normalize(cross(vec3(0, 1, 0), toEye)).toVar();
  const up = cross(toEye, right);
  const half = bound.y.mul(size).mul(ATLAS_MARGIN);
  const corner = positionGeometry.xy; // -1 to 1
  const world = middle.add(right.mul(corner.x).add(up.mul(corner.y)).mul(half));

  // Which picture. A tree changes sides and heights at a point of its own, so a wood never turns all at once.
  const yaw = seed.mul(Math.PI * 2);
  const turns = atan(toEye.x, toEye.z).sub(yaw).div(Math.PI * 2);
  const own = fract(seed.mul(31.7)).mul(0.5).sub(0.25);
  const side = fract(floor(fract(turns.add(2)).mul(ATLAS_SIDES).add(0.5).add(own.mul(0.6))).div(ATLAS_SIDES)).mul(ATLAS_SIDES);
  const lift = asin(clamp(toEye.y, -1, 1)).sub(ATLAS_LIFTS[0]).div(ATLAS_LIFTS[1] - ATLAS_LIFTS[0]);
  const above = select(lift.greaterThan(own.add(0.5)), float(ATLAS_SIDES), float(0));
  const uv = varying(vec2(side.add(above).add(corner.x.mul(0.5)).add(0.5).div(ATLAS_COLUMNS), float(1).sub(kind.add(corner.y.mul(0.5)).add(0.5).div(TREE_KINDS.length))), 'vTreeUv');
  const turn = varying(vec2(sin(yaw), cos(yaw)), 'vTreeTurn').setInterpolation('flat');
  const tone = varying(fract(vec2(seed.mul(57.3), seed.mul(113.9))), 'vTreeTone').setInterpolation('flat');
  const vEye = varying(toEye, 'vTreeEye');
  // Needles, and boughs under snow, let little light through.
  const leafy = varying(select(kind.sub(TREE_KIND.pine).mul(kind.sub(TREE_KIND.snowpine)).equal(0), float(0.25), float(1)), 'vTreeLeafy').setInterpolation('flat');
  // The light a tree gets is its own middle's: the hills', the clouds' and the trees' between it and the key light.
  const level = levelFor(away);
  const over = crownsOver(tree.xz.add(keyDir.xz.div(max(keyDir.y, 0.2)).mul(4)), level);
  const light = varying(landShadowNode(middle).mul(cloudShadeNode(middle, sunDir, windTime, cover)).mul(float(1).sub(over.mul(0.35))), 'vTreeLight');

  const picture = texture(atlas.colour.texture, uv).toVar('treePicture');
  const shape = texture(atlas.shape.texture, uv).toVar('treeShape');
  const m = shape.rgb.mul(2).sub(1);
  const n = normalize(vec3(m.x.mul(turn.y).add(m.z.mul(turn.x)), m.y.add(0.12), m.z.mul(turn.y).sub(m.x.mul(turn.x)))).toVar('treeNormal');

  const material = new MeshLambertNodeMaterial({ side: THREE.DoubleSide });
  material.positionNode = Fn(() => { positionPrevious.assign(world); return world; })();
  const albedo = picture.rgb.mul(picture.rgb).mul(mix(vec3(0.88, 0.96, 1.02), vec3(1.12, 1.03, 0.84), tone.x)).mul(mix(0.88, 1.1, tone.y));
  const depth = mix(0.5, 1.06, smoothstep(0.1, 0.85, shape.a));
  material.colorNode = vec4(albedo.mul(depth), 1);
  material.maskNode = picture.a.greaterThan(0.38);
  material.normalNode = normalize(cameraViewMatrix.mul(vec4(n, 0)).xyz);
  material.receivedShadowNode = Fn(([shadow]) => shadow.mul(light));
  // Leaves between the eye and the light glow with it.
  const through = pow(max(dot(vEye.negate(), keyDir), 0), 3).mul(0.32).add(max(dot(n, keyDir).negate(), 0).mul(0.10)).mul(leafy);
  material.emissiveNode = albedo.mul(vec3(1.1, 1.05, 0.6)).mul(keyLight).mul(through).mul(light).mul(depth);
  material.name = 'far trees (node)';
  return material;
}
