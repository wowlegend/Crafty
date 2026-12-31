import { MeshLambertNodeMaterial, PhongLightingModel, type Node, type NodeBuilder } from 'three/webgpu';
import {
  Fn, uniform, vec2, vec3, vec4, float, ivec2, int, floor, fract, mix, clamp, dot, pow, max, normalize, smoothstep, texture, textureLoad,
  diffuseColor, normalView, positionViewDirection, positionLocal, positionPrevious, varyingProperty, cameraViewMatrix,
} from 'three/tsl';
import * as THREE from 'three';
import { cloudShadeNode, landGradeNode } from './landNodes.ts';
import { LEAVES, flowering } from '../world/farSward.ts';
import { COVER_SIZE, type CoverMap } from './coverMap.ts';
import type { Float, Vec2, Vec3, Vec4 } from '../types/nodes.ts';
import { moodRef, skyFrameRef, sunDirRef } from './mood.ts';
import { looksBack } from './windNode.ts';
import { lampOnGround } from './lampLight.ts';

// What grass, flowers, leaves and stones share: how they read the ground they stand on, and how light falls on them.

/** Reads the loaded chunks' cover (render/coverMap.ts) at a world (x, z), in the vertex stage. */
export function coverReader(textures: CoverMap['textures']) {
  const at = (xz: Vec2) => xz.div(COVER_SIZE);
  const load = (cell: Vec2) => textureLoad(textures.height, ivec2(int(cell.x).bitAnd(COVER_SIZE - 1), int(cell.y).bitAnd(COVER_SIZE - 1)), int(0)).r;
  return {
    /** The ground's height, blended between column centres as the smooth land is. */
    height: Fn(([xz]: [Vec2]) => {
      const p = xz.sub(0.5);
      const cell = floor(p).toVar();
      const f = fract(p).toVar();
      return mix(mix(load(cell), load(cell.add(vec2(1, 0))), f.x), mix(load(cell.add(vec2(0, 1))), load(cell.add(vec2(1, 1))), f.x), f.y);
    }),
    /** (normal x, normal z, grass height over GRASS_MAX, density), the normal still packed. */
    shape: (xz: Vec2) => texture(textures.shape, at(xz)).level(0),
    tip: (xz: Vec2) => texture(textures.tip, at(xz)).level(0),
    /** The land's own colour: what a blade's foot and a stone's base melt into. THE one place cover takes the ground's colour from. */
    root: (xz: Vec2) => texture(textures.root, at(xz)).level(0),
  };
}
/**
 * THE LAND'S COLOUR where grass may stand on it, `d` metres from the eye: its own where it is bare, shaded by the blades
 * over it close by, and from afar the colour a field of them averages to. The blades' feet and the far edge of the grass
 * take it, and so must the ground's own material, or the grass ends in a line.
 */
export const landUnderGrass = (land: Vec3, tip: Vec3, shape: Vec4, d: Float) => {
  const thick = shape.w.mul(smoothstep(0.02, 0.3, shape.z)), flowers = flowering(land).toVar();
  // Among the flowers one sees their leaves and the turf; from afar only them.
  return mix(mix(land, LEAVES, flowers.mul(0.75)).mul(float(1).sub(thick.mul(0.44))), mix(land, tip, thick.mul(0.42).mul(flowers.oneMinus())), smoothstep(8, 60, d));
};

/** The ground's normal from a packed shape texel. */
export const groundNormal = (shape: Vec4) => {
  const xz = shape.xy.mul(2).sub(1).toVar();
  return vec3(xz.x, max(float(1).sub(dot(xz, xz)), 0.05).sqrt(), xz.y);
};

const live = (value: number, read: () => number) => uniform(value).onFrameUpdate(read);
const sun = uniform(new THREE.Vector3(0, 1, 0)).onFrameUpdate((_, self) => { self.value.copy(sunDirRef.current); });
const mood = live(0, () => moodRef.current);

/** The night's share, 0 by day to 1 once the sun is down and its last red has left the sky (render/afterglow.ts): till then a leaf keeps its colour. */
export const nightShare = float(1).sub(smoothstep(-0.14, -0.01, sun.y));

const dusk = live(0, () => { const { daylight, blood } = skyFrameRef.current; return (1 - Math.min(1, daylight * 9)) * (1 - blood); });
/** What a night does to a red leaf, petal or cap: red goes dark first of all colours, and to wine. The night's grade (toneCurve.ts) takes any red for a
 *  flame and lets it burn, so a red maple stood in a blue wood like a brazier; and one that fell must not lie on the ground like a drop of ink. */
export const redByNight = (c: Vec3) => {
  const red = c.r.div(max(c.g, 0.001)), wine = smoothstep(1.3, 2.2, red).mul(0.45).add(smoothstep(2.2, 5, red).mul(0.55)); // a gold leaf goes half the way
  return mix(vec3(1), vec3(0.36, 1.5, 4), wine.mul(smoothstep(1.2, 2, c.r.div(max(c.b, 0.001)))).mul(dusk));
};

/** The player's eye, set each frame by render/GroundCover.tsx. A shadow is drawn from the sun's camera, so nothing that
 *  fades with distance may measure it from `cameraPosition`: it would fade out of its own shadow. */
export const eye = uniform(new THREE.Vector3());
/** The middle of the hero's body, set there too: the flowers they wade through lean out of their way, whichever eye sees it. */
export const wader = uniform(new THREE.Vector3(0, 1e6, 0));

/** What a cover material's vertex stage hands its light, per fragment. */
export const coverVaryings = {
  albedo: varyingProperty('vec3', 'vCoverAlbedo'),
  normal: varyingProperty('vec3', 'vCoverNormal'),
  world: varyingProperty('vec3', 'vCoverWorld'),
  // How much sun comes through from behind, how much the surface glints, how open it is to the sky, and its own light.
  fx: varyingProperty('vec4', 'vCoverFx'),
};

/**
 * Light on leaves and grass: the sun wraps a little past the edge of a thin thing, shines through it from behind in a
 * warmer, yellower green, and glints off it at a low angle. Every term is of the light three hands over, its shadow
 * and the clouds' already in it, so nothing glows in the shade.
 */
class CoverLighting extends PhongLightingModel {
  private sheen: number;
  constructor(sheen: number) { super(false); this.sheen = sheen; }

  /** Skylight on a leaf is a deeper, bluer green than the sun's: a pale tip would go chalky in the shade. Straw and a red leaf keep their warmth there. */
  override indirect(builder: NodeBuilder) {
    super.indirect(builder);
    const { reflectedLight } = builder.context as { reflectedLight: { indirectDiffuse: Vec3 } };
    const { albedo, fx } = coverVaryings, warm = smoothstep(0.95, 1.2, albedo.r.div(max(albedo.g, 0.001)));
    reflectedLight.indirectDiffuse.mulAssign(mix(vec3(1), mix(vec3(0.72, 0.98, 0.86), vec3(1.08, 0.94, 0.72), warm), fx.x));
  }

  override direct(light: Parameters<PhongLightingModel['direct']>[0]) {
    const { lightDirection, lightColor, reflectedLight } = light as unknown as { lightDirection: Vec3; lightColor: Vec3; reflectedLight: { directDiffuse: Vec3; directSpecular: Vec3 } };
    const { fx } = coverVaryings;
    const facing = dot(normalView, lightDirection);
    const wrap = fx.x.mul(0.35);
    const front = clamp(facing.add(wrap).div(wrap.add(1)), 0, 1);
    const albedo = diffuseColor.rgb.div(Math.PI);
    reflectedLight.directDiffuse.addAssign(lightColor.mul(albedo).mul(front));
    const against = pow(clamp(dot(positionViewDirection.negate(), lightDirection), 0, 1), 3);
    const through = fx.x.mul(against.mul(1.5).add(0.16));
    reflectedLight.directDiffuse.addAssign(lightColor.mul(albedo).mul(vec3(1.08, 1.1, 0.62)).mul(through));
    const half = normalize(lightDirection.add(positionViewDirection));
    // A coat's sheen: broad, and of its own colour.
    if (this.sheen) reflectedLight.directDiffuse.addAssign(lightColor.mul(albedo.mul(this.sheen).add(0.02)).mul(pow(clamp(dot(normalView, half), 0, 1), 7)));
    const glint = pow(clamp(dot(normalView, half), 0, 1), 22).mul(max(fx.y, 0)).mul(float(1).sub(nightShare.mul(0.75)));
    reflectedLight.directSpecular.addAssign(lightColor.mul(glint).mul(0.12));
  }
}

/** A lit material whose vertex stage places everything itself, from `place()`, and writes `coverVaryings`. */
export class CoverNodeMaterial extends MeshLambertNodeMaterial {
  private follows: boolean;
  /** `follows`: `place` itself says where the plant was a frame ago. `paint(albedo)`, when given, works the colour over in the fragment stage. */
  constructor(name: string, place: () => Vec3, paint: (c: Vec3) => Vec3 = (c) => c, follows = false) {
    super({ side: THREE.DoubleSide });
    this.name = name;
    this.userData.openSky = true; // render/skyLightNode.ts
    this.follows = follows;
    const { albedo, normal, world, fx } = coverVaryings;
    this.positionNode = place();
    this.colorNode = vec4(landGradeNode(paint(albedo), mood), 1);
    this.normalNode = normalize(cameraViewMatrix.mul(vec4(normalize(normal), 0)).xyz);
    this.aoNode = fx.z;
    this.emissiveNode = albedo.mul(lampOnGround(world).mul(fx.z).mul(1.8).add(fx.w));
    const shade = cloudShadeNode(world, sun);
    this.receivedShadowNode = Fn(([shadow]: [Vec3]) => shadow.mul(shade)) as unknown as () => Node; // called with the shadow
  }

  /** How much of a well kept coat's sheen it has. */
  sheen = 0;
  override setupLightingModel() { return new CoverLighting(this.sheen); }

  override setupPosition(builder: NodeBuilder) {
    const p = super.setupPosition(builder);
    // The temporal filter needs to know that the plant stood here a frame ago, not at its model's origin.
    if (!this.follows && looksBack(builder)) positionPrevious.assign(positionLocal);
    return p;
  }

  override setupOutput(builder: NodeBuilder, outputNode: Node<'vec4'>) {
    const out = super.setupOutput(builder, outputNode) as Vec4;
    // An opaque surface's alpha is read by nothing but the ambient pass's composite (render/nodePostFx.tsx): the share of
    // the screen's occlusion it takes. A blade a pixel wide is a wall to that pass, and a field of them turns to soot; it
    // carries its own shade from root to tip instead.
    return vec4(out.rgb, float(1).sub(clamp(coverVaryings.fx.x.mul(1.3), 0, 0.85)));
  }
}
