// The light on the grass that render/sward/sward.ts drew: one triangle over the screen that puts each of its points back where it stands in
// the world, so the sun, its shadows, the sky, the lamps and the fog fall on it as they do on everything else, once a pixel.
import * as THREE from 'three';
import {
  Fn, cameraProjectionMatrixInverse, cameraViewMatrix, cameraWorldMatrix, clamp, dot, exp, float, ivec2, max, mix, normalViewGeometry, normalize, positionGeometry, positionLocal,
  positionPrevious, positionView, positionViewDirection, positionWorld, screenCoordinate, screenUV, select, smoothstep, textureLoad, uniform, vec2, vec3, vec4, overrideNodes, sign, abs, pow,
} from 'three/tsl';
import type { Vec3 } from '../../types/nodes.ts';
import { CoverNodeMaterial, coverVaryings } from '../coverNodes.js';
import { skyFrameRef } from '../mood.ts';
import type { Sward } from './sward.ts';

export class SwardMaterial extends CoverNodeMaterial {
  constructor(sward: Sward) {
    super('sward', () => positionGeometry, (c: Vec3) => c);
    const at = ivec2(screenCoordinate.xy), [paint, lie] = sward.target.textures.map((t) => textureLoad(t, at)), far = textureLoad(sward.target.depthTexture!, at).r;
    const sun = uniform(new THREE.Vector3(0, 1, 0)).onFrameUpdate((_, u) => u.value.fromArray(skyFrameRef.current.keyDir));
    const seen = cameraProjectionMatrixInverse.mul(vec4(screenUV.x.mul(2).sub(1), screenUV.y.mul(-2).add(1), far, 1)), view = seen.xyz.div(seen.w), world = cameraWorldMatrix.mul(vec4(view, 1)).xyz;
    const e = lie.xy.mul(2).sub(1), z = float(1).sub(abs(e.x)).sub(abs(e.y)), t = max(z.negate(), 0), own = normalize(vec3(vec2(e.x.sub(sign(e.x).mul(t)), e.y.sub(sign(e.y).mul(t))), z));
    const away = normalize(world.sub(cameraWorldMatrix.mul(vec4(0, 0, 0, 1)).xyz)), faced = select(dot(own, away).greaterThan(0), own.negate(), own), tall = lie.w.mul(1.6);
    // most blades end well below the longest: how high up among them this is
    const high = clamp(lie.z.mul(1.2 / 0.74), 0, 1);
    const n = normalize(mix(faced, vec3(0, 1, 0), 0.58)), albedo = paint.rgb.mul(paint.rgb), sap = paint.a;
    // over it stand the others: the sun comes down through them, and the sky, and in short turf there is little over anything
    const thick = high.oneMinus().mul(smoothstep(0, 0.22, tall)), sunny = mix(exp(thick.mul(-1.3).div(max(sun.y, 0.3))), float(1), 0.2), open = mix(float(1.45), float(0.6), pow(thick, 0.7)); // in the shade the sky alone draws the blades, so their tips take more of it
    const fx = vec4(sap.mul(high.mul(0.9).add(0.35)), high.mul(high).mul(0.55), open, 0);
    this.vertexNode = vec4(positionGeometry.xy, 0, 1);
    this.depthNode = far;
    this.maskNode = far.lessThan(1);
    this.normalNode = normalize(cameraViewMatrix.mul(vec4(n, 0)).xyz);
    const shaded = this.receivedShadowNode as unknown as (q: Vec3) => Vec3;
    this.receivedShadowNode = Fn(([shadow]: [Vec3]) => shaded(shadow).mul(sunny)) as never;
    this.contextNode = overrideNodes([[positionLocal, () => world], [positionPrevious, () => world], [positionWorld, () => world], [positionView, () => view], [positionViewDirection, () => normalize(view.negate())], [normalViewGeometry, () => this.normalNode],
      [coverVaryings.albedo, () => albedo], [coverVaryings.normal, () => n], [coverVaryings.world, () => world], [coverVaryings.fx, () => fx]] as never, null, 'fragment' as never);
  }
}
