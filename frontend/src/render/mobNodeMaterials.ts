import { MeshBasicNodeMaterial, MeshStandardNodeMaterial, type Node, type NodeBuilder } from 'three/webgpu';
import { Fn, If, cos, fract, fwidth, bool, sin, materialReference, vec3, vec4, float, pow, dot, clamp, mix, step, normalize, normalView, normalWorld, positionViewDirection, lightTargetDirection, diffuseColor, min, positionGeometry, smoothstep, texture, uniform, vec2 } from 'three/tsl';
import * as THREE from 'three';
import { gone } from './seeThroughNode.ts';
import { GRAIN_SIDE, SPAN, grain } from './grain.ts';
import { BodyLight } from './bodyLight.ts';
import type { Float, Vec3, Vec4 } from '../types/nodes.ts';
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

/** How far a body has burnt away, 0 to 1, and in what colour, on its mesh (burnAway.ts, dragon/fall.ts); under 0, how far it is broken open, and the light in it (lightWithin.ts); over 1, how far its pieces have flown (burst, crowdNodeMaterial.ts). What is left of it, over nought, by a grain that goes with the body. */
const burnt = uniform(0).onObjectUpdate(({ object }) => object?.userData.burnt ?? 0);
const EMBER = new THREE.Color(1.08, 0.13, 0.017);
const ash = uniform(new THREE.Color()).onObjectUpdate(({ object }, self) => { self.value.copy(object?.userData.ash ?? EMBER); });
/** What a body burns by: how far it is, in what colour, and how fine the grain is. */
export interface Burn { k: Float; ash: Vec3; grit: number;
  /** The piece its corner flew with: a triangle whose corners fly apart is one of the gaps. */
  piece?: Float }
type Spot = Node<'vec2'>;
const look = (by: Spot, grit: number) => texture(grain(), by.mul(grit).div(SPAN)).level(0) as unknown as Vec4;
const SPOT: Spot = vec2(positionGeometry.x.add(positionGeometry.y.mul(0.37)), positionGeometry.z.mul(0.8).add(positionGeometry.y.mul(0.9)));
/** Another lie of the grain: two that run the same way would draw stripes. */
const ACROSS: Spot = vec2(positionGeometry.y.sub(positionGeometry.z.mul(0.6)), positionGeometry.x.mul(1.1).add(positionGeometry.z.mul(0.5)));
/** The bed of cracks a body breaks by: how far from one, and which piece. */
const bed = (grit: number, by: Vec4, bend = 0.3) => look(SPOT.add(vec2(by.g, by.r).mul(bend)), grit * 1.5);
const left = ({ k, grit }: Burn) => look(SPOT, grit).g.sub(0.14).div(0.72).sub(k.mul(1.25).sub(0.12));
/** What flies is greater than what the cracks marked out. */
const CHUNK = 0.5;
/** Of a piece that flies: less and less, from its edges in. */
const kept = ({ k, grit }: Burn) => bed(grit * CHUNK, look(ACROSS, grit * 0.8 * CHUNK), 0.3 / CHUNK).b.sub(k.sub(1).mul(0.5).add(0.03));
/** Which piece of a body that bursts this corner belongs to, 0 to 1: one dot of the grain, since a mean of two pieces is neither. */
export const pieceOf = (grit: number) => {
  const by = look(ACROSS, grit * 0.8 * CHUNK), at = SPOT.add(vec2(by.g, by.r).mul(0.3 / CHUNK)).mul(grit * 1.5 * CHUNK / SPAN);
  return (texture(grain(), at.mul(GRAIN_SIDE).floor().add(0.5).div(GRAIN_SIDE)).level(0) as unknown as Vec4).a;
};
/** How a body bursts, `t` of the way (0 to 1): which way the piece this corner belongs to has gone, metres. */
export const flown = (t: Float, grit: number) => Fn(() => {
  const p = pieceOf(grit).toVar(), a = p.mul(40), s = t.mul(0.75);
  const way = vec3(cos(a), fract(p.mul(17)).mul(1.5).sub(0.25), sin(a)).mul(fract(p.mul(29)).mul(5).add(2.4));
  return way.mul(s.mul(s.mul(-0.7).add(1))).sub(vec3(0, s.mul(s).mul(4.4), 0));
})() as unknown as Vec3;
/** `open`, or burnt through. A body that does not burn never reads the grain. */
const unburnt = (open: Node<'bool'>, of: Burn) => Fn(() => {
  const off = open.toVar(), torn = of.piece ? fwidth(of.piece).greaterThan(1e-6).toVar() : bool(false);
  If(of.k.greaterThan(1), () => { off.assign(off.or(torn).or(kept(of).lessThan(0))); }).ElseIf(of.k.greaterThan(0), () => { off.assign(off.or(left(of).lessThan(0))); });
  return off;
})() as Node<'bool'>;
/** The edge of what is left is white hot, and the whole of it glows redder as it goes. */
const aglow = (out: Node<'vec4'>, of: Burn) => Fn(() => {
  const lit = out.toVar(), { k, ash } = of;
  If(k.greaterThan(1), () => {
    const t = k.sub(1).toVar(), edge = smoothstep(0.34, 0, kept(of)).toVar(), cools = t.oneMinus().toVar();
    lit.assign(vec4(lit.rgb.mul(0.4).add(ash.mul(edge.mul(edge).mul(2).mul(cools.mul(0.8).add(0.2)).add(cools.pow(8).mul(0.35)))), lit.a));
  }).ElseIf(k.greaterThan(0), () => {
    const edge = clamp(left(of).div(0.16), 0, 1).oneMinus().toVar(), hot = mix(ash.mul(1.2), ash.mul(1.6).add(vec3(1.5, 1.5, 0.6)), edge.mul(edge)).mul(edge.mul(edge).add(k.mul(0.35))).mul(clamp(k.mul(12), 0, 1));
    lit.assign(vec4(lit.rgb.mul(k.mul(0.8).oneMinus()).add(hot), lit.a));
  }).ElseIf(k.lessThan(0), () => {
    // More and more of it is cracked, each crack with a charred lip.
    const hurt = k.negate(), by = look(ACROSS, of.grit * 0.8).toVar(), where = smoothstep(hurt.mul(-0.5).add(0.72), hurt.mul(-0.5).add(0.9), by.r);
    const off = bed(of.grit, by).b.toVar(), wide = where.mul(hurt.mul(0.06).add(0.07)).add(0.0001).toVar();
    const crack = smoothstep(0, wide, off).oneMinus().mul(where), lip = smoothstep(wide, wide.mul(4), off).oneMinus().mul(where);
    lit.assign(vec4(lit.rgb.mul(lip.mul(0.75).oneMinus()).add(ash.mul(crack.mul(crack).mul(1.5).add(lip.mul(0.14)))), lit.a));
  });
  return lit;
})() as Node<'vec4'>;
/** One of a common size, and a great one. */
export const COMMON: Burn = { k: burnt, ash: ash as unknown as Vec3, grit: 6 }, GREAT: Burn = { ...COMMON, grit: 2.9 };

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

  override setupDiffuseColor(builder: NodeBuilder) { this.holes().discard(); super.setupDiffuseColor(builder); }
  /** Null for one that never does. */
  burns(): Burn | null { return COMMON; }
  opens() { return gone({ ...BODY, thin }); }

  /** Where there is none of it: opened before the lens, or burnt through. */
  private holes() { const of = this.burns(); return of ? unburnt(this.opens(), of) : this.opens(); }

  override setupLightingModel() { return new BodyLight(); }

  /** The sky it mirrors is the scene's own sky light (render/skyLightNode.ts). */
  override setupEnvironment() { return null; }

  override setupOutput(builder: NodeBuilder, outputNode: Node) {
    const out = withRim(builder, super.setupOutput(builder, outputNode) as Node<'vec4'>, this.edge());
    const of = this.burns();
    return of ? aglow(out, of) : out;
  }

  edge(): Edge { return ownEdge(); }
}

/** A body great enough to stand over a hero opens wider, and so does what glows on it. Thrown away where it is drawn, not as a mask: its shadow stays whole. */
export class GreatBodyNodeMaterial extends MobRealNodeMaterial {
  override customProgramCacheKey() { return `${super.customProgramCacheKey()}|great`; }
  override burns() { return GREAT; }
  override opens() { return gone({ thin }); }
}
/** The body the player wears: the hero's, a beast's, a dragon's. */
export class OwnBodyNodeMaterial extends MobRealNodeMaterial {
  override name = 'hero'; // whom the player waits for: its program is asked for before the houses' (scripts/assets/first-programs.mjs)
  override customProgramCacheKey() { return `${super.customProgramCacheKey()}|own`; }
  override burns() { return null; }
  override opens() { return gone({ own: true }); }
}
/** What glows on a body of a common size: eyes, embers. */
export class BodyGlowNodeMaterial extends MeshBasicNodeMaterial {
  override customProgramCacheKey() { return `${super.customProgramCacheKey()}|body`; }
  override setupDiffuseColor(builder: NodeBuilder) { unburnt(gone({ ...BODY, thin }), COMMON).discard(); super.setupDiffuseColor(builder); }
}
/** What a rank wears on such a body (RankWear.tsx): a crown, a banner on its pole. */
export class BodyWearNodeMaterial extends MeshStandardNodeMaterial {
  override customProgramCacheKey() { return `${super.customProgramCacheKey()}|body`; }
  override setupDiffuseColor(builder: NodeBuilder) { unburnt(gone(BODY), COMMON).discard(); super.setupDiffuseColor(builder); }
}
export class GreatGlowNodeMaterial extends MeshBasicNodeMaterial {
  override customProgramCacheKey() { return `${super.customProgramCacheKey()}|seeThrough`; }
  override setupDiffuseColor(builder: NodeBuilder) { unburnt(gone(), GREAT).discard(); super.setupDiffuseColor(builder); }
}

function ownEdge(): Edge {
  const ref = <T extends 'color' | 'float'>(name: keyof RimUniforms, type: T) => materialReference(`userData.rim.${name}.value`, type) as unknown as Node<T>;
  return { color: ref('uRimColor', 'color') as unknown as Vec3, power: ref('uRimPower', 'float'), strength: ref('uRimStrength', 'float'), own: ref('uRimOwn', 'float'), flash: ref('uFlash', 'float') };
}

function withRim(builder: NodeBuilder, out: Node<'vec4'>, { color, power, strength, own, flash } = ownEdge()) {
  const rimDot = float(1).sub(clamp(dot(normalize(normalView), positionViewDirection), 0, 1));
  const rimOwn = mix(vec3(1), min(vec3(1), diffuseColor.rgb.mul(3).add(0.04)), own);
  // At rest it is the sky's, and the sky is not under a chin.
  const above = mix(float(1), smoothstep(-0.6, 0.15, normalWorld.y), own);
  const lit = out.rgb.add(color.mul(pow(rimDot, power)).mul(strength).mul(rimOwn).mul(above));
  // The band facing the key light: the scene's first directional light. With none,
  // the whole surface flashes.
  const { lightsNode } = builder as NodeBuilder & { lightsNode?: { getLights(): THREE.Light[] } };
  const key = lightsNode?.getLights().find((l) => (l as THREE.DirectionalLight).isDirectionalLight);
  const fgLit = key ? step(0, dot(normalView, lightTargetDirection(key))) : float(1);
  return vec4(mix(lit, vec3(1), flash.mul(fgLit)), out.a);
}
