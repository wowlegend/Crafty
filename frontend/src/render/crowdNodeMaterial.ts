// The realistic body's surface for a whole crowd at once (crowd.ts): the same light, edge and flash as MobRealNodeMaterial,
// with every number that differs from one body to the next, and every bone, read from one buffer on the card.
import { StorageBufferAttribute, type NodeBuilder } from 'three/webgpu';
import {
  Fn, If, attribute, cos, dot, float, instanceIndex, int, luminance, materialColor, materialEmissive, mix, normalGeometry, normalLocal, positionGeometry, positionPrevious, select, sin, step, storage, varying, vec3, vec4, vertexColor,
} from 'three/tsl';
import type { Float, Vec3, Vec4 } from '../types/nodes.ts';
import { alive, matter } from './bodyLight.ts';
import { BODY as SHAPE, COMMON, MobRealNodeMaterial, flown, pieceOf, type Burn, type Edge } from './mobNodeMaterials.ts';
import { gone } from './seeThroughNode.ts';
import { hueTurned } from './hueTurn.ts';
import { DYE_SPAN } from './ownLook.ts';

/** Bodies in a crowd, and the bones they may have between them: more than either are drawn one by one. */
export const BODIES = 192, BONES = 7168;
/** How thin one is drawn (standAside.ts) goes with its flash, in this many steps, each of so much. The flash stands one over its step: a card's rounding across a triangle
 *  would else take it to the step below, where a body is all light. */
export const THIN_AT = 16;
/** Four numbers each: where its bones lie and lay a frame ago, its flash, its cloth's dye (ownLook.ts); its edge's colour and strength; its coat's wash and
 *  the edge's width; its glow and how much of the edge is its own colour; what it burns away in, and how far it has (burnAway.ts). */
export const BODY = 5;
/** Where the bones of an even frame lie, and of an odd one: three rows of four numbers each. */
export const BONES_AT = [BODIES * BODY, BODIES * BODY + BONES * 3] as const;

export const crowdNumbers = new StorageBufferAttribute(new Float32Array((BONES_AT[1] + BONES * 3) * 4), 4);
const numbers = storage(crowdNumbers, 'vec4').toReadOnly();
const mine = (k: number) => numbers.element(instanceIndex.mul(BODY).add(k)) as unknown as Vec4;
const handed = varying as (v: Vec4, name: string) => unknown, passed = (k: number, name: string) => handed(mine(k), name) as Vec4;
/** A card takes sixteen of these from a corner and no more: the piece of one that bursts goes where its bones lay, which no pixel asks. */
const piece = Fn(() => {
  const p = float(0).toVar();
  If(mine(4).w.greaterThan(1), () => { p.assign(pieceOf(COMMON.grit)); });
  return p;
})() as Float;
const look = handed(vec4(piece, 0, mine(0).zw), 'vBodyLook') as Vec4, rim = passed(1, 'vBodyRim'), coat = passed(2, 'vBodyCoat'), glow = passed(3, 'vBodyGlow'), burn = passed(4, 'vBodyBurn');

const joint = attribute('skinIndex', 'uvec4') as unknown as Vec4, weight = attribute('skinWeight', 'vec4') as unknown as Vec4;
/** The three rows of the matrix that takes this vertex from its bind to the world, by the bones that lie from `at` on. */
function skin(at: Float) {
  const row = (r: number) => (['x', 'y', 'z', 'w'] as const)
    .map((c) => (numbers.element(int(at).add(int(joint[c]).mul(3)).add(r)) as unknown as Vec4).mul(weight[c]))
    .reduce((a, b) => a.add(b)).toVar() as unknown as Vec4;
  return [row(0), row(1), row(2)] as const;
}
type Rows = ReturnType<typeof skin>;
const placed = (m: Rows, p: Vec4) => vec3(dot(m[0], p), dot(m[1], p), dot(m[2], p));

/** Stands the body in the world: the mesh it is drawn by has no place of its own. */
const STAND = Fn((_: [], builder: NodeBuilder) => {
  const at = mine(0).toVar(), p = vec4(positionGeometry, 1), m = skin(at.x), k = mine(4).w.toVar(), off = vec3(0).toVar();
  If(k.greaterThan(1), () => { off.assign(flown(k.sub(1), COMMON.grit)); });
  normalLocal.assign(placed(m, vec4(normalGeometry, 0)));
  // The temporal filter asks where it stood a frame ago.
  if ((builder as NodeBuilder & { needsPreviousData(): boolean }).needsPreviousData()) positionPrevious.assign(placed(skin(at.y), p).add(off));
  return placed(m, p).add(off);
}) as unknown as () => Vec3;
const own = vec4(materialColor as unknown as Vec4);
const told = mine(0).w, byte = (of: number) => told.div(of).floor().mod(256).div(255 / DYE_SPAN);
const dye = (varying as (v: Vec4, name: string) => unknown)(select(told.lessThan(0), vec4(cos(told), sin(told).negate(), 0, -1), vec4(byte(65536), byte(256), byte(1), step(0.5, told).mul(0.82))), 'vBodyDye') as Vec4;
/** Its own colours, turned where it is a starlit one, and where it is cloth another dye with the same light and dark in it. */
const DYED = Fn((_: [], builder: NodeBuilder) => {
  // three lays the vertices' own colour over this one: what is turned is turned with it, and it is taken out again.
  const plain = own.rgb.mul(coat.xyz), over = vertexColor().rgb.max(0.02) as unknown as Vec3;
  const rgb = select(dye.w.lessThan(-0.5), hueTurned(plain.mul(over), dye.x, dye.y).div(over), plain) as unknown as Vec3;
  return alive(builder) ? mix(rgb, dye.xyz.mul(luminance(rgb)), dye.w.max(0).mul(matter().y)) : rgb;
}) as unknown as () => Vec3;
// Its alpha is where a tuft of fur ends.
const POSITION = STAND(), COLOUR = vec4(DYED(), own.a), LIGHT = (materialEmissive as unknown as Vec4).rgb, EMISSIVE = (select(dye.w.lessThan(-0.5), hueTurned(LIGHT, dye.x, dye.y), LIGHT) as unknown as Vec3).mul(glow.xyz);

export class CrowdNodeMaterial extends MobRealNodeMaterial {
  constructor() {
    super();
    this.name = 'crowd';
    this.positionNode = POSITION;
    this.colorNode = COLOUR;
    this.emissiveNode = EMISSIVE;
  }

  override customProgramCacheKey() { return `${super.customProgramCacheKey()}|crowd`; }

  override edge(): Edge { return { color: rim.xyz, power: coat.w, strength: rim.w, own: glow.w, flash: look.z.mod(THIN_AT).sub(1).max(0) }; }
  override burns(): Burn { return { ...COMMON, k: burn.w, ash: burn.xyz, piece: look.x }; }
  override opens() { return gone({ ...SHAPE, thin: look.z.div(THIN_AT).floor().div(THIN_AT) }); }
}
