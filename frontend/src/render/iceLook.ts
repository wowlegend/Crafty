// The look of a frozen waterfall (world/icefalls.ts): blue where it is deep, milk where air froze into it in long threads, snow on whatever faces up. The sun comes
// through it from behind, it mirrors the sky at its edges, and by night it holds the northern lights that stand over it, going up it slowly.
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, dot, float, length, max, mix, normalize, positionLocal, positionWorld, pow, reflect, sin, smoothstep, texture, varying, vec2, vec3, vec4, modelWorldMatrix } from 'three/tsl';
import { cloths } from '../world/farLandMaps.ts';
import { hexLinear } from '../world/farPalette.ts';
import { aurora, auroraNow } from './aurora.ts';
import { skyAlong, water } from './waterNodes.ts';
import { windTime } from './windNode.ts';
import type { Float, Vec3, Vec4 } from '../types/nodes.ts';

const c3 = (hex: string) => vec3(...hexLinear(hex));

export function iceMaterial() {
  const m = new MeshStandardNodeMaterial({ metalness: 0 }), ice = varying(attribute<'vec4'>('ice', 'vec4')) as unknown as Vec4, across = ice.x, down = ice.y, thin = ice.z, crown = ice.w, faces = normalize(varying(attribute<'vec3'>('normal', 'vec3'))) as unknown as Vec3;
  const broad = texture(cloths.cloth, vec2(across.div(7.3), down.div(41))), fine = texture(cloths.cloth, vec2(across.div(2.1).add(broad.r.mul(0.1)), down.div(13))).toVar(), grain = texture(cloths.cloth, vec2(across.div(0.83), down.div(3.1))).toVar();
  const lies = smoothstep(0.42, 0.6, faces.y.add(broad.b.sub(0.5).mul(0.5)).add(grain.r.sub(0.5).mul(0.25))).mul(smoothstep(0.75, 0.4, thin)).toVar(), clear = lies.oneMinus();
  const n = normalize(faces.add(vec3(fine.r.sub(0.5), grain.b.sub(0.5).mul(0.5), fine.b.sub(0.5)).mul(mix(float(0.75), float(0.25), lies)))).toVar();
  const milk = smoothstep(0.46, 0.66, fine.a.mul(0.55).add(broad.r.mul(0.45)).add(crown.sub(0.5).mul(0.12))).toVar(), deep = smoothstep(0.75, 0.05, crown.add(broad.a.sub(0.5).mul(0.6))).toVar();
  const body = mix(mix(c3('#97CEE2'), c3('#2A6C96'), deep), c3('#EEF7FA'), milk.mul(deep.mul(0.55).oneMinus()).mul(0.85));
  m.colorNode = mix(body, c3('#EDF3FA'), lies);
  m.normalNode = normalize(cameraViewMatrix.mul(vec4(n, 0)).xyz);
  m.roughnessNode = mix(mix(float(0.16), float(0.42), milk), float(0.95), lies);
  m.aoNode = mix(float(0.45), float(1), smoothstep(0, 0.7, crown)).mul(thin.mul(0.2).add(0.8)).max(lies);
  const look = normalize(positionWorld.sub(cameraPosition)).toVar(), behind = pow(max(dot(look, water.keyDir), 0), 3), edge = pow(float(1).sub(max(dot(n, look.negate()), 0)), 5).mul(0.75).add(0.035);
  const through = mix(c3('#4FC3E6'), c3('#BFEAF5'), milk.mul(0.6)).mul((water.sunLight as unknown as Vec3).mul(behind.mul(0.8).add(0.045)).mul(thin.mul(0.6).add(deep.mul(0.35)).add(0.35)).add((water.skyLight as unknown as Vec3).mul(0.14)));
  // The lights go up it in slow bands, green under violet as they stand in the sky, deepest in its grooves.
  const wave = sin(down.mul(0.31).add(windTime.mul(0.55)).add(broad.r.mul(9))).mul(0.5).add(0.5) as Float, held = mix(c3('#19F2A6'), c3('#7E58FF'), smoothstep(0.35, 0.75, broad.b.add(sin(down.mul(0.09).add(windTime.mul(0.21))).mul(0.25))));
  const lights = held.mul(wave.mul(wave).mul(0.55).add(0.12)).mul(fine.a.mul(0.9).add(0.35)).mul(deep.mul(0.6).add(0.5)).mul(auroraNow).mul(1.1);
  const back = reflect(look, n).toVar() as Vec3, sky = skyAlong(back).add(aurora.node(back).mul(auroraNow)).mul(edge);
  m.emissiveNode = through.add(sky).add(lights).mul(clear);
  // The far land is coarser than the rock it froze on: from afar it is drawn a little nearer than it is.
  const v = cameraViewMatrix.mul(modelWorldMatrix.mul(vec4(positionLocal, 1))).xyz, far = length(v).max(1);
  m.vertexNode = cameraProjectionMatrix.mul(vec4(v.mul(float(1).sub(smoothstep(48, 90, far).mul(float(0.015).add(float(0.9).div(far))))), 1));
  m.name = 'ice';
  return m;
}
