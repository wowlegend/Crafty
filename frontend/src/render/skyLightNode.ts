// THE one ambient light of the game, for the WebGPU renderer: the sky the dome is drawing, as light on everything the
// scene lights (land, trees, creatures, buildings, the hands). It is a hemisphere light whose diffuse half leans to the
// sun's side of the sky, and whose mirror half is the dome's own colours in the direction a surface reflects, so metal,
// wet stone, eyes and ice show the hour and the weather they stand under. Nothing is rendered or filtered for it: the
// sky is a handful of uniforms the dome already has.
import { HemisphereLightNode, LightsNode, NodeUtils, type Light, type Node, type NodeBuilder, type PointLight } from 'three/webgpu';
import { LampsNode, isLamp } from './lampsNode.ts';
import { Fn, renderGroup, uniform, vec3, vec4, float, mix, dot, max, clamp, normalWorld, smoothstep, property, positionView, positionWorld } from 'three/tsl';
import * as THREE from 'three';
import { skyFrameRef } from './mood.js';
import { skyMirrorKeepsUp, skyMirrorNode } from './skyMirror.ts';
import { eyeLight } from '../world/caves/eyeLight.ts';
import type { Float, Vec3 } from '../types/nodes.ts';

/* eslint-disable @typescript-eslint/no-explicit-any -- three's TSL types do not cover a light node's insides */
type N = any;

const _sun = new THREE.Vector3();
/** Toward the brightest of the sky, level, in the world: the sun's side until its last glow has gone, and then the moon's. */
const sunFlat: N = uniform(new THREE.Vector3(1, 0, 0)).onRenderUpdate((_: unknown, self: N) => {
  const f = skyFrameRef.current;
  _sun.fromArray(f.sunDir).setY(0).normalize();
  self.value.fromArray(f.keyDir).setY(0).normalize();
  return self.value.lerp(_sun, THREE.MathUtils.smoothstep(f.sunDir[1], -0.1, -0.04));
});
/** The low sky's glow on the sun's side, as light on a wall that faces it. */
const glow: N = uniform(new THREE.Color()).onRenderUpdate((_: unknown, self: N) => {
  skyMirrorKeepsUp();
  const f = skyFrameRef.current;
  return self.value.copy(f.glowColor).multiplyScalar(f.glowStrength * 1.5 * Math.min(1, Math.max(f.daylight * 2.5, f.afterglow.red)));
});
/** The sun that is still, or already, on what stands high (render/afterglow.ts), and from how many metres up. */
const peak: N = uniform(new THREE.Color(0, 0, 0)).onRenderUpdate((_: unknown, self: N) => self.value.copy(skyFrameRef.current.afterglow.peak));
const peakLine: N = uniform(100).onRenderUpdate(() => skyFrameRef.current.afterglow.line);
/** That light in something it goes into, from all sides, which takes it from lower down: the crest of the frozen wave (waveLook.ts). */
export const peakThrough = (y: Float): Vec3 => peak.mul(smoothstep(peakLine.sub(34), peakLine.add(26), y)).mul(1 / Math.PI) as unknown as Vec3;

// Once a picture for all that is drawn, as three keeps a light's own colour.
const eye: N = uniform(1).setGroup(renderGroup).onRenderUpdate(() => eyeLight.open);
const way: N = uniform(new THREE.Vector4(0, 0, 0, 1)).setGroup(renderGroup).onRenderUpdate((_: unknown, self: N) => self.value.copy(eyeLight.way));
/** THE SHARE OF THE SKY'S LIGHT that comes to a point of the world (world/caves/eyeLight.ts): from inside a cave what is in there with the eye is
 *  dark, and what is seen past its mouth is not. */
export const skyShareNode = (point: Vec3) => clamp(dot(point, way.xyz).add(way.w), eye, 1) as unknown as Float;
/** What the lights ask of a point of the picture. The land is asked nothing (`userData.openSky`): its rock wears a light of its own. */
const comes = Fn((_: unknown, builder: N) => (builder.material?.userData.openSky ? float(1) : skyShareNode(positionWorld as unknown as Vec3)) as N);
/** Has a light of the sky's, the sun or the ambient, come only so far under the ground, and only so much of it as gets `past` what stands before it. Before
 *  it is first drawn. */
export function fallsFromTheSky(light: THREE.Light, past: Float = float(1)) {
  const colour: N = uniform(new THREE.Color()).setGroup(renderGroup).onRenderUpdate((_: unknown, self: N) => self.value.copy(light.color).multiplyScalar(light.intensity));
  (light as N).colorNode = colour.mul((comes as N)()).mul(past);
}

const Hemi = HemisphereLightNode as unknown as new (light: THREE.HemisphereLight) => N;

class SkyLightNode extends Hemi {
  static get type() { return 'SkyLightNode'; }

  constructor(light: THREE.HemisphereLight) {
    super(light);
    // The hands are lit in the eye's own space, and by what light comes to the eye: `light.userData.toWorld` turns their directions back to the world's.
    this.toWorld = light.userData.toWorld ? uniform(light.userData.toWorld) : null;
  }

  setup(builder: N) {
    const sky = this.colorNode, ground = this.groundColorNode;
    const world = (v: N) => (this.toWorld ? this.toWorld.mul(vec4(v, 0)).xyz : v);
    const n = world(normalWorld).toVar(), share: N = this.toWorld ? eye : (comes as N)();
    const side = dot(n, sunFlat);
    // The sky is brightest low down, so a wall sees more of it than a plain hemisphere gives; and the sun's half of the
    // sky is brighter than the half behind.
    const irradiance = mix(ground, sky, smoothstep(-1, 0.75, n.y)).mul(side.mul(0.24).add(1)).add(glow.mul(max(side, 0)));
    builder.context.irradiance.addAssign(irradiance.mul(share));
    if (!this.toWorld) builder.context.irradiance.addAssign(peak.mul(max(side.mul(0.7).add(0.3), 0)).mul(smoothstep(peakLine, peakLine.add(70), positionWorld.y)).mul(share)); // and none of it in a cave up there
    builder.context.lightingModel.indirectRadiance((direction: N, roughness: N) => {
      const d = world(direction);
      const blur = roughness.mul(roughness);
      // A rough surface gathers the sky from a wide cone: its horizon is soft and its colours run together.
      const edge = blur.mul(0.9).add(0.02);
      const above = smoothstep(edge.negate(), edge, d.y);
      const drawn: N = skyMirrorNode(vec3(d.x, max(d.y, 0.02).add(blur.mul(0.3)), d.z) as never);
      const upper = mix(drawn, sky.mul(1 / Math.PI), blur.mul(0.65));
      return mix(ground.mul(1 / Math.PI), upper, above).mul(share);
    }, builder);
  }
}

export function installSkyLight(light: THREE.HemisphereLight) {
  (light as any)._lightNode = SkyLightNode;
}

/** How much of a pixel's light came from the sky and not straight from a lamp or the sun: what the ambient pass may
 *  darken (render/nodePostFx.jsx). 0 for anything unlit. It goes with distance, where the pass has nothing to say. */
export const indirectShare: N = property('float', 'IndirectShare');

const luma = vec3(0.2126, 0.7152, 0.0722);

class ShareLightsNode extends LightsNode {
  static get type() { return 'ShareLightsNode'; }
  /** Its point lights, read in a loop; the others are each written into the shader, as three has them. */
  private lamps = new LampsNode();
  private others: Light[] = [];

  override setLights(lights: Light[]) {
    const { others, lamps } = this;
    others.length = lamps.lamps.length = 0;
    for (const light of lights) if (isLamp(light)) lamps.lamps.push(light as PointLight); else others.push(light);
    lamps.any ||= lamps.lamps.length > 0;
    return super.setLights(lights);
  }
  override getBuiltinLights() { return this.others; }
  override get hasLights() { return this.others.length > 0 || this.lamps.any; }
  override customCacheKey() { return NodeUtils.hashArray([super.customCacheKey(), this.lamps.any ? 1 : 0]); }
  override setupLightsNode(builder: NodeBuilder) {
    const nodes = super.setupLightsNode(builder) as unknown as Node[];
    if (this.lamps.any) nodes.push(this.lamps);
    return nodes as never;
  }

  override setup(builder: NodeBuilder) {
    const model = (builder.context as any).lightingModel;
    if (model && !model.sharesLight) {
      model.sharesLight = true;
      const finish = model.finish.bind(model);
      model.finish = (b: any) => {
        const { directDiffuse, directSpecular, indirectDiffuse, indirectSpecular } = b.context.reflectedLight;
        const sky: N = dot(indirectDiffuse.add(indirectSpecular), luma);
        const all: N = dot(directDiffuse.add(directSpecular), luma).add(sky);
        indirectShare.assign(sky.div(max(all, 1e-4)).mul(float(1).sub(smoothstep(50, 170, positionView.z.negate()))).mul(model.shades ?? 1));
        finish(b);
      };
    }
    return super.setup(builder);
  }
}

/** Have `renderer` light every scene through lights that also say how much of the light was the sky's. */
export function shareSkyLight(renderer: { lighting: { createNode: (lights?: any[]) => any } }) {
  renderer.lighting.createNode = (lights = []) => new ShareLightsNode().setLights(lights);
}
