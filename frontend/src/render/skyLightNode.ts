// THE one ambient light of the game, for the WebGPU renderer: the sky the dome is drawing, as light on everything the
// scene lights (land, trees, creatures, buildings, the hands). It is a hemisphere light whose diffuse half leans to the
// sun's side of the sky, and whose mirror half is the dome's own colours in the direction a surface reflects, so metal,
// wet stone, eyes and ice show the hour and the weather they stand under. Nothing is rendered or filtered for it: the
// sky is a handful of uniforms the dome already has.
import { HemisphereLightNode, LightsNode, NodeUtils, type Light, type Node, type NodeBuilder, type PointLight } from 'three/webgpu';
import { LampsNode, isLamp } from './lampsNode.ts';
import { uniform, vec3, vec4, float, mix, dot, max, normalize, normalWorld, smoothstep, property, positionView } from 'three/tsl';
import * as THREE from 'three';
import { skyFrameRef } from './mood.js';
import { skyGradientNode as gradient } from './skyDomeNodeMaterial.js';

/* eslint-disable @typescript-eslint/no-explicit-any -- three's TSL types do not cover a light node's insides */
type N = any;
const skyGradientNode = gradient as N;

const _sun = new THREE.Vector3();
/** Toward the light that rules the sky, level, in the world. */
const sunFlat: N = uniform(new THREE.Vector3(1, 0, 0)).onRenderUpdate((_: unknown, self: N) => {
  _sun.fromArray(skyFrameRef.current.keyDir);
  _sun.y = 0;
  return self.value.copy(_sun.normalize());
});
/** The low sky's glow on the sun's side, as light on a wall that faces it. */
const glow: N = uniform(new THREE.Color()).onRenderUpdate((_: unknown, self: N) => {
  const f = skyFrameRef.current;
  return self.value.copy(f.glowColor).multiplyScalar(f.glowStrength * 1.5 * Math.min(1, f.daylight * 2.5));
});

const Hemi = HemisphereLightNode as unknown as new (light: THREE.HemisphereLight) => N;

class SkyLightNode extends Hemi {
  static get type() { return 'SkyLightNode'; }

  constructor(light: THREE.HemisphereLight) {
    super(light);
    // The hands are lit in the eye's own space: `light.userData.toWorld` turns their directions back to the world's.
    this.toWorld = light.userData.toWorld ? uniform(light.userData.toWorld) : null;
  }

  setup(builder: N) {
    const sky = this.colorNode, ground = this.groundColorNode;
    const world = (v: N) => (this.toWorld ? this.toWorld.mul(vec4(v, 0)).xyz : v);
    const n = world(normalWorld).toVar();
    const side = dot(n, sunFlat);
    // The sky is brightest low down, so a wall sees more of it than a plain hemisphere gives; and the sun's half of the
    // sky is brighter than the half behind.
    const irradiance = mix(ground, sky, smoothstep(-1, 0.75, n.y)).mul(side.mul(0.24).add(1)).add(glow.mul(max(side, 0)));
    builder.context.irradiance.addAssign(irradiance);
    builder.context.lightingModel.indirectRadiance((direction: N, roughness: N) => {
      const d = world(direction);
      const blur = roughness.mul(roughness);
      // A rough surface gathers the sky from a wide cone: its horizon is soft and its colours run together.
      const edge = blur.mul(0.9).add(0.02);
      const above = smoothstep(edge.negate(), edge, d.y);
      const drawn = skyGradientNode(normalize(vec3(d.x, max(d.y, 0.02).add(blur.mul(0.3)), d.z)));
      const upper = mix(drawn, sky.mul(1 / Math.PI), blur.mul(0.65));
      return mix(ground.mul(1 / Math.PI), upper, above);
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
        indirectShare.assign(sky.div(max(all, 1e-4)).mul(float(1).sub(smoothstep(50, 170, positionView.z.negate()))));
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
