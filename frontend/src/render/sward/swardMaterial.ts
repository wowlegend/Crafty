// The light on the grass that render/sward/sward.ts drew: one triangle over the screen that puts each of its points back where it stands in
// the world, so the sun, its shadows, the sky, the lamps and the fog fall on it as they do on everything else, once a pixel.
import * as THREE from 'three';
import {
  Fn, cameraProjectionMatrixInverse, cameraViewMatrix, cameraWorldMatrix, clamp, dot, exp, float, ivec2, max, mix, normalViewGeometry, normalize, positionGeometry, positionLocal,
  positionPrevious, positionView, positionViewDirection, positionWorld, screenCoordinate, screenUV, select, smoothstep, textureLoad, textureSize, uniform, vec2, vec3, vec4, overrideNodes, sign, abs, pow,
} from 'three/tsl';
import type { Vec3 } from '../../types/nodes.ts';
import { CoverNodeMaterial, coverVaryings, nightShare, redByNight } from '../coverNodes.ts';
import { skyFrameRef } from '../mood.ts';
import type { Sward } from './sward.ts';
import { FASTEST, PETAL } from './swardShaders.ts';
import { lampOnGround } from '../lampLight.ts';
import { PETAL_LIGHT, grassByNight, petalHue, petalNight } from '../petalLight.ts';
import { lawLook, SEAGRASS } from '../lawLook.ts';
import { breathes, crownHue, landHue, living, livingAt, wakes } from '../livingLight.ts';

export class SwardMaterial extends CoverNodeMaterial {
  constructor(sward: Sward) {
    super('sward', () => positionGeometry, (c: Vec3) => c);
    const at = ivec2(screenCoordinate.xy), [paint, lie, went] = sward.target.textures.map((t) => textureLoad(t, at)), far = textureLoad(sward.target.depthTexture!, at).r;
    const sun = uniform(new THREE.Vector3(0, 1, 0)).onFrameUpdate((_, u) => u.value.fromArray(skyFrameRef.current.keyDir));
    // a sunlit crown is full of light that has already been through a leaf or two
    const key = uniform(0).onFrameUpdate((_, u) => { const { keyColor: c, keyIntensity: k } = skyFrameRef.current; u.value = (c.r * 0.3 + c.g * 0.6 + c.b * 0.1) * k; });
    const seen = cameraProjectionMatrixInverse.mul(vec4(screenUV.x.mul(2).sub(1), screenUV.y.mul(-2).add(1), far, 1)), view = seen.xyz.div(seen.w), world = cameraWorldMatrix.mul(vec4(view, 1)).xyz;
    const e = lie.xy.mul(2).sub(1), z = float(1).sub(abs(e.x)).sub(abs(e.y)), t = max(z.negate(), 0), own = normalize(vec3(vec2(e.x.sub(sign(e.x).mul(t)), e.y.sub(sign(e.y).mul(t))), z));
    const away = normalize(world.sub(cameraWorldMatrix.mul(vec4(0, 0, 0, 1)).xyz)), leaf = lie.w.greaterThan(0.95), faced = select(leaf.not().and(dot(own, away).greaterThan(0)), own.negate(), own), tall = select(leaf, float(0), lie.w.mul(1.6)); // a tree's leaf says 1 there
    // most blades end well below the longest: how high up among them this is
    const high = clamp(lie.z.mul(1.2 / 0.74), 0, 1);
    const n = select(leaf, faced, normalize(mix(faced, vec3(0, 1, 0), mix(float(0.95), float(0.58), smoothstep(8, 40, view.z.negate()).oneMinus())))), day = paint.rgb.mul(paint.rgb);
    // a flower's petals say in the same place how far their own light is up (swardShaders.ts PETAL)
    const flower = leaf.not().and(paint.a.lessThan(PETAL + 0.07)), sap = select(flower, float(0.18), paint.a);
    // by the moon the eye sees little colour: a yellow tuft stands out by day and not at night
    const petals = select(flower, smoothstep(0.02, 0.2, max(day.r, day.b).sub(day.g)), float(0)); // and none of the stalk between them
    const plain = mix(day, select(petals.greaterThan(0), petalHue(day), vec3(0.62, 1, 0.66).mul(dot(day, vec3(0.3, 0.6, 0.1)))), nightShare.mul(max(petals, 0.4))).mul(select(leaf, redByNight(day), vec3(mix(grassByNight, float(1), petals)))); // a leaf's own shader has seen to the rest
    // in the night without end every blade shines at its tip, and every leaf (livingLight.ts)
    const own2 = livingAt(() => {
      const breath = breathes(world.xz), top = clamp(lie.z, 0, 1);
      return vec4(select(leaf, crownHue(world.xz), landHue(world.xz)), select(leaf, breath.mul(top.pow(2).mul(0.7).add(top.pow(8).mul(0.9)).add(0.12)), breath.add(wakes(world.xz)).mul(high.pow(3).mul(0.5).add(high.pow(9).mul(1.5))).mul(select(flower, float(0.05), float(1))))); // a flower has a light of its own
    }).toVar('living'), up = own2.w.mul(select(leaf, float(1), mix(float(1), float(0.4), lawLook.deep)));
    // and under the great wind it is ripe
    const ripe = mix(plain, mix(vec3(0.86, 0.5, 0.13), vec3(1, 0.7, 0.27), high.pow(3)).mul(dot(plain, vec3(0.3, 0.6, 0.1)).mul(2.6).add(0.03)), lawLook.gold.mul(select(leaf, float(0), float(0.9).sub(petals)))).mul(mix(vec3(1), mix(SEAGRASS, vec3(2.6, 1.5, 1.7), petals), lawLook.deep.mul(select(leaf, float(0), float(1))))); // in the sea it is seagrass, and its flowers keep the red that water takes
    const albedo = mix(ripe, own2.rgb.mul(0.2), living.mul(select(leaf, float(0.8), high.mul(high).mul(0.9).mul(petals.oneMinus()))));
    // Close by a flower's light is at its tips and its foot is dark: laid on all the way down, a clump of them was cut from pink paper. From afar it is the river that shines.
    const h2 = high.mul(high).toVar(), shine = up.mul(7.5).add(petals.mul(paint.a.div(PETAL)).mul(petalNight).mul(PETAL_LIGHT).mul(mix(h2.mul(1.1).add(0.3), h2.mul(h2).mul(h2).mul(0.6).add(0.02), smoothstep(34, 6, view.z.negate()))));
    // over it stand the others: the sun comes down through them, and the sky, and in short turf there is little over anything
    // Afar it is one lawn with the ground it stands on, which has no such shade.
    const near = smoothstep(8, 40, view.z.negate()).oneMinus(), thick = high.oneMinus().mul(smoothstep(0.05, 0.5, tall)).mul(near), sunny = mix(exp(thick.mul(-1.2).div(max(sun.y, 0.3))), float(1), 0.28), open = mix(mix(float(1.25), float(1.45), near), float(0.72), pow(thick, 0.7)); // in the shade the sky alone draws the blades, so their tips take more of it
    const sees = clamp(lie.z, 0, 1); // a leaf: how much sky it sees through the crown
    const lets = mix(float(1), uniform(1).onFrameUpdate((_, u) => { u.value = sward.set.open; }), near); // nor is there any afar, where it meets the painted lawn
    const fx = select(leaf, vec4(sap.mul(1.5), sees.mul(0.5), mix(float(0.62), float(1.3), sees).mul(lets.mul(lets)), key.mul(sees.mul(0.7).add(0.3)).mul(0.06).add(shine.mul(living))), vec4(sap.mul(high.mul(0.9).add(0.35)), high.mul(high).mul(0.55), open.mul(lets), shine));
    // where this point of the blade was a picture ago: the filter over time looks for it there, and a meadow in the wind stays as sharp as one that stands still
    const e2 = went.xy.mul(255).sub(128).div(127), step = e2.mul(abs(e2)).mul(FASTEST * 2).div(vec2(textureSize(went)) as never).mul(view.z.negate());
    const was = world.sub(cameraWorldMatrix.mul(vec4(step.x.mul(cameraProjectionMatrixInverse.element(0).x), step.y.mul(cameraProjectionMatrixInverse.element(1).y), 0, 0)).xyz);
    this.vertexNode = vec4(positionGeometry.xy, 0, 1);
    this.depthNode = far;
    this.maskNode = far.lessThan(1);
    this.normalNode = normalize(cameraViewMatrix.mul(vec4(n, 0)).xyz);
    this.emissiveNode = coverVaryings.albedo.mul(coverVaryings.fx.w).add(day.mul(lampOnGround(world)).mul(select(leaf, sees, high.mul(2.6).add(0.9)))); // by a lantern it has its own green back
    const shaded = this.receivedShadowNode as unknown as (q: Vec3) => Vec3;
    this.receivedShadowPositionNode = world.add(sun.mul(select(leaf, float(0.75), float(0)))); // a crown's front never speckles itself
    this.receivedShadowNode = Fn(([shadow]: [Vec3]) => shaded(shadow).mul(sunny)) as never;
    this.contextNode = overrideNodes([[positionLocal, () => world], [positionPrevious, () => was], [positionWorld, () => world], [positionView, () => view], [positionViewDirection, () => normalize(view.negate())], [normalViewGeometry, () => this.normalNode],
      [coverVaryings.albedo, () => albedo], [coverVaryings.normal, () => n], [coverVaryings.world, () => world], [coverVaryings.fx, () => fx]] as never, null, 'fragment' as never);
  }
}
