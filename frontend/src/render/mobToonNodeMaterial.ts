import { MeshBasicNodeMaterial, MeshStandardNodeMaterial, MeshToonNodeMaterial, type Node, type NodeBuilder } from 'three/webgpu';
import { materialReference, vec3, vec4, float, pow, dot, clamp, mix, step, normalize, normalView, positionViewDirection, lightTargetDirection, diffuseColor, min } from 'three/tsl';
import * as THREE from 'three';
import { gone } from './seeThroughNode.ts';
import type { Float, Vec3 } from '../types/nodes.ts';
import { getToonGradient, REAL_RIM, RIM, type RimUniforms } from './characterStyle.ts';

// The mob toon material for three's WebGPURenderer (`?renderer=webgpu`; docs/superpowers/plans/
// 2026-12-01-webgpu-renderer-plan.md, step 2). That renderer does not run onBeforeCompile, so characterStyle.ts
// installRim's GLSL patch is written here again as nodes: the fresnel rim and the contact flash on the band facing the
// key light. Only the WebGPU path imports this module (render/webgpuRenderer.js), so three's node build stays out of
// the boot bundle.

/** What any body does before the lens behind the hero: gone within an arm of it, and open round a hero it hides, so that nobody's back is ever the whole picture. Enough is left of a foe there to see it strike. */
const BODY = { size: 0.62, near: 0.7, ghost: 0.28 };

/**
 * A toon node material with the shared two-band gradient and installRim's rim and flash. Its uniforms are
 * `userData.rim`, under installRim's names and in its shape, whose `.value` MobToonMaterial, the feedback grammar and
 * the dev bridge write and read as they do the classic ones.
 *
 * three shares one program among materials whose cache keys match, and a node made in setupOutput is not in that key.
 * So the program reads each value through a material reference, which three points at the drawn material before each
 * draw, as it does a toon's colour: every mob shares the one program and flashes on its own. The key carries the rim,
 * so no plain toon ever draws with this program, nor this material with a plain toon's.
 *
 * The GLSL added both after fog, at the very end of the program, so they go in after setupOutput's fog here; the
 * renderer's tone mapping comes after them in this pipeline (it runs once on the frame), where the GLSL's came before.
 */
export class MobToonNodeMaterial extends MeshToonNodeMaterial {
  constructor() {
    super();
    this.gradientMap = getToonGradient();
    this.userData.rim = rimUniforms(RIM);
  }

  override customProgramCacheKey() {
    return `${super.customProgramCacheKey()}|mobToonRim`;
  }

  override setupDiffuseColor(builder: NodeBuilder) { gone(BODY).discard(); super.setupDiffuseColor(builder); }

  override setupOutput(builder: NodeBuilder, outputNode: Node) {
    return withRim(builder, super.setupOutput(builder, outputNode) as Node<'vec4'>);
  }
}

/** The edge light and the flash as a shader reads them. */
export interface Edge { color: Vec3; power: Float; strength: Float; own: Float; flash: Float }

/** The realistic body's twin (render/MobRealMaterial.tsx): the same rim and flash on a physically lit surface. */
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
  opens() { return gone(BODY); }

  /** The sky it mirrors is the scene's own sky light (render/skyLightNode.ts), not the painted one the WebGL material wears. */
  override setupEnvironment() { return null; }

  override setupOutput(builder: NodeBuilder, outputNode: Node) {
    return withRim(builder, super.setupOutput(builder, outputNode) as Node<'vec4'>, this.edge());
  }

  edge(): Edge { return ownEdge(); }
}

/** A body great enough to stand over a hero opens wider, and so does what glows on it. Thrown away where it is drawn, not as a mask: its shadow stays whole. */
export class GreatBodyNodeMaterial extends MobRealNodeMaterial {
  override customProgramCacheKey() { return `${super.customProgramCacheKey()}|great`; }
  override opens() { return gone(); }
}
/** The body the player wears: the hero's, a beast's, a dragon's. */
export class OwnBodyNodeMaterial extends MobRealNodeMaterial {
  override customProgramCacheKey() { return `${super.customProgramCacheKey()}|own`; }
  override opens() { return gone({ own: true }); }
}
/** What glows on a body of a common size: eyes, embers. */
export class BodyGlowNodeMaterial extends MeshBasicNodeMaterial {
  override customProgramCacheKey() { return `${super.customProgramCacheKey()}|body`; }
  override setupDiffuseColor(builder: NodeBuilder) { gone(BODY).discard(); super.setupDiffuseColor(builder); }
}
export class GreatGlowNodeMaterial extends MeshBasicNodeMaterial {
  override customProgramCacheKey() { return `${super.customProgramCacheKey()}|seeThrough`; }
  override setupDiffuseColor(builder: NodeBuilder) { gone().discard(); super.setupDiffuseColor(builder); }
}

function rimUniforms({ color, power, strength }: { color: string; power: number; strength: number }): RimUniforms {
  return {
    uRimColor: { value: new THREE.Color(color) },
    uRimPower: { value: power },
    uRimStrength: { value: strength },
    uRimOwn: { value: 0 },
    uFlash: { value: 0 },
  };
}

function ownEdge(): Edge {
  const ref = <T extends 'color' | 'float'>(name: keyof RimUniforms, type: T) => materialReference(`userData.rim.${name}.value`, type) as unknown as Node<T>;
  return { color: ref('uRimColor', 'color') as unknown as Vec3, power: ref('uRimPower', 'float'), strength: ref('uRimStrength', 'float'), own: ref('uRimOwn', 'float'), flash: ref('uFlash', 'float') };
}

function withRim(builder: NodeBuilder, out: Node<'vec4'>, { color, power, strength, own, flash } = ownEdge()) {
  const rimDot = float(1).sub(clamp(dot(normalize(normalView), positionViewDirection), 0, 1));
  const rimOwn = mix(vec3(1), min(vec3(1), diffuseColor.rgb.mul(3).add(0.04)), own);
  const lit = out.rgb.add(color.mul(pow(rimDot, power)).mul(strength).mul(rimOwn));
  // The band facing the key light: the scene's first directional light, as the GLSL's directionalLights[0]. With none,
  // the whole surface flashes, as the GLSL's NUM_DIR_LIGHTS == 0 branch did.
  const { lightsNode } = builder as NodeBuilder & { lightsNode?: { getLights(): THREE.Light[] } };
  const key = lightsNode?.getLights().find((l) => (l as THREE.DirectionalLight).isDirectionalLight);
  const fgLit = key ? step(0, dot(normalView, lightTargetDirection(key))) : float(1);
  return vec4(mix(lit, vec3(1), flash.mul(fgLit)), out.a);
}
