import { MeshBasicNodeMaterial, MeshStandardNodeMaterial, type Node, type NodeBuilder } from 'three/webgpu';
import { materialReference, vec3, vec4, float, pow, dot, clamp, mix, step, normalize, normalView, positionViewDirection, lightTargetDirection, diffuseColor, min, positionGeometry, texture, uniform, vec2 } from 'three/tsl';
import * as THREE from 'three';
import { gone } from './seeThroughNode.ts';
import { grain, SPAN } from './grain.ts';
import { BodyLight } from './bodyLight.ts';
import type { Float, Vec3 } from '../types/nodes.ts';
import { REAL_RIM, rimUniforms, type RimUniforms } from './characterStyle.ts';

// What every body wears: a physically lit surface, with the two things a fight writes on it, the fresnel edge light and the contact
// flash on the band facing the key light. Their numbers are `userData.rim` (characterStyle.ts rimUniforms), which the feedback
// grammar and the dev bridge write.
//
// three shares one program among materials whose cache keys match, and a node made in setupOutput is not in that key. So the program reads each
// value through a material reference, which three points at the drawn material before each draw: every mob shares the
// one program and flashes on its own. The key carries the rim, so no plain material ever draws with this program, nor this one with a plain
// one's. Both go on after the fog.

/** What any body does before the lens behind the hero: gone within an arm of it, and open round a hero it hides, so that nobody's back is ever the whole picture. Enough is left of a foe there to see it strike. */
export const BODY = { size: 0.62, near: 0.7, ghost: 0.28 };
/** How thin this one is drawn, on its mesh (standAside.ts). */
const thin = uniform(0).onObjectUpdate(({ object }) => object?.userData.thin ?? 0);

/** The edge light and the flash as a shader reads them. */
export interface Edge { color: Vec3; power: Float; strength: Float; own: Float; flash: Float }

/** The realistic body (render/MobRealMaterial.tsx). */
export class MobRealNodeMaterial extends MeshStandardNodeMaterial {
  constructor() {
    super();
    this.userData.rim = rimUniforms(REAL_RIM);
    this.userData.told = [REAL_RIM.strength, REAL_RIM.told];
  }

  override customProgramCacheKey() {
    return `${super.customProgramCacheKey()}|mobRealRim`;
  }

  override setupDiffuseColor(builder: NodeBuilder) { this.opens().discard(); super.setupDiffuseColor(builder); }
  opens() { return gone({ ...BODY, thin }); }

  override setupLightingModel() { return new BodyLight(); }

  /** The sky it mirrors is the scene's own sky light (render/skyLightNode.ts). */
  override setupEnvironment() { return null; }

  override setupOutput(builder: NodeBuilder, outputNode: Node) {
    return withRim(builder, super.setupOutput(builder, outputNode) as Node<'vec4'>, this.edge());
  }

  edge(): Edge { return ownEdge(); }
}

/** How far a great body has burnt away from within, 0 to 1, on its mesh (dragon/fall.ts). What is left of it, over nought, by a grain that goes with the body. */
const burnt = uniform(0).onObjectUpdate(({ object }) => object?.userData.burnt ?? 0);
const left = () => { const p = positionGeometry; return texture(grain(), vec2(p.x.add(p.y.mul(0.37)), p.z.mul(0.8).add(p.y.mul(0.9))).mul(2.9).div(SPAN)).level(0).g.sub(0.14).div(0.72).sub(burnt.mul(1.25).sub(0.12)); };
const unburnt = (open: Node<'bool'>) => open.or(burnt.greaterThan(0).and(left().lessThan(0))) as Node<'bool'>;

/** A body great enough to stand over a hero opens wider, and so does what glows on it. Thrown away where it is drawn, not as a mask: its shadow stays whole. */
export class GreatBodyNodeMaterial extends MobRealNodeMaterial {
  override customProgramCacheKey() { return `${super.customProgramCacheKey()}|great`; }
  override opens() { return unburnt(gone({ thin })); }
  /** The edge of what is left is white hot, and the whole of it glows redder as it goes. */
  override setupOutput(builder: NodeBuilder, outputNode: Node) {
    const out = super.setupOutput(builder, outputNode) as Node<'vec4'>, edge = clamp(left().div(0.16), 0, 1).oneMinus(), on = clamp(burnt.mul(12), 0, 1);
    const hot = mix(vec3(1.3, 0.16, 0.02), vec3(3.4, 1.9, 0.6), edge.mul(edge)).mul(edge.mul(edge).add(burnt.mul(0.35))).mul(on);
    return vec4(out.rgb.mul(burnt.mul(0.8).oneMinus()).add(hot), out.a);
  }
}
/** The body the player wears: the hero's, a beast's, a dragon's. */
export class OwnBodyNodeMaterial extends MobRealNodeMaterial {
  override name = 'hero'; // whom the player waits for: its program is asked for before the houses' (scripts/assets/first-programs.mjs)
  override customProgramCacheKey() { return `${super.customProgramCacheKey()}|own`; }
  override opens() { return gone({ own: true }); }
}
/** What glows on a body of a common size: eyes, embers. */
export class BodyGlowNodeMaterial extends MeshBasicNodeMaterial {
  override customProgramCacheKey() { return `${super.customProgramCacheKey()}|body`; }
  override setupDiffuseColor(builder: NodeBuilder) { gone({ ...BODY, thin }).discard(); super.setupDiffuseColor(builder); }
}
/** What a rank wears on such a body (RankWear.tsx): a crown, a banner on its pole. */
export class BodyWearNodeMaterial extends MeshStandardNodeMaterial {
  override customProgramCacheKey() { return `${super.customProgramCacheKey()}|body`; }
  override setupDiffuseColor(builder: NodeBuilder) { gone(BODY).discard(); super.setupDiffuseColor(builder); }
}
export class GreatGlowNodeMaterial extends MeshBasicNodeMaterial {
  override customProgramCacheKey() { return `${super.customProgramCacheKey()}|seeThrough`; }
  override setupDiffuseColor(builder: NodeBuilder) { unburnt(gone()).discard(); super.setupDiffuseColor(builder); }
}

function ownEdge(): Edge {
  const ref = <T extends 'color' | 'float'>(name: keyof RimUniforms, type: T) => materialReference(`userData.rim.${name}.value`, type) as unknown as Node<T>;
  return { color: ref('uRimColor', 'color') as unknown as Vec3, power: ref('uRimPower', 'float'), strength: ref('uRimStrength', 'float'), own: ref('uRimOwn', 'float'), flash: ref('uFlash', 'float') };
}

function withRim(builder: NodeBuilder, out: Node<'vec4'>, { color, power, strength, own, flash } = ownEdge()) {
  const rimDot = float(1).sub(clamp(dot(normalize(normalView), positionViewDirection), 0, 1));
  const rimOwn = mix(vec3(1), min(vec3(1), diffuseColor.rgb.mul(3).add(0.04)), own);
  const lit = out.rgb.add(color.mul(pow(rimDot, power)).mul(strength).mul(rimOwn));
  // The band facing the key light: the scene's first directional light. With none,
  // the whole surface flashes.
  const { lightsNode } = builder as NodeBuilder & { lightsNode?: { getLights(): THREE.Light[] } };
  const key = lightsNode?.getLights().find((l) => (l as THREE.DirectionalLight).isDirectionalLight);
  const fgLit = key ? step(0, dot(normalView, lightTargetDirection(key))) : float(1);
  return vec4(mix(lit, vec3(1), flash.mul(fgLit)), out.a);
}
