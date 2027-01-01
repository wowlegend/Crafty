// iceNode.ts: the ice that frost throws up out of the ground (solids.ts). Flat and pale all over it was cut paper: it is deep blue at the foot and clear at the point, white
// where it cracked inside, bright along its edges, and it mirrors the sky.
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { attribute, cameraWorldMatrix, dot, float, fract, max, min, mix, normalView, normalize, positionGeometry, positionViewDirection, pow, reflect, smoothstep, texture, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { grain, SPAN } from '../../render/grain.ts';
import { skyAlong } from '../../render/waterNodes.ts';
import { hexLinear } from '../../world/farPalette.ts';
import type { Float, Vec3 } from '../../types/nodes.ts';

const c3 = (hex: string) => vec3(...hexLinear(hex));

export function spikeIce() {
  const m = new MeshStandardNodeMaterial({ metalness: 0, transparent: true });
  const own = varying(attribute<'float'>('aOwn', 'float')) as unknown as Float, side = uv().x.mul(6), up = varying(positionGeometry.y) as unknown as Float, n = normalView, v = positionViewDirection;
  const look = (x: Float, y: Float, k: number) => texture(grain(), vec2(x, y).add(own.mul(37)).mul(k).div(SPAN)).level(0).g;
  // What is inside moves behind what is outside as one walks by: a crack lies a hand deep.
  const inX = side.add(v.x.mul(-0.9)) as Float, inY = up.mul(5).add(v.y.mul(-0.9)) as Float;
  const edge = smoothstep(0.1, 0.02, min(fract(side), float(1).sub(fract(side)))).toVar();
  const crack = smoothstep(0.045, 0, look(inX.mul(0.5) as Float, inY.mul(0.35) as Float, 2.2).sub(0.5).abs()).mul(smoothstep(0.35, 0.6, look(inX, inY, 0.9))).toVar();
  const milk = smoothstep(0.45, 0.75, look(inX.mul(0.7) as Float, inY.mul(0.3) as Float, 1.3)).toVar(), snow = smoothstep(0.24, 0.02, up.add(look(side, up.mul(6) as Float, 3).sub(0.5).mul(0.2))).toVar();
  const body = mix(mix(c3('#0E4C8C'), c3('#4FB4E8'), smoothstep(0.05, 0.6, up)), c3('#C9F0FF'), smoothstep(0.55, 1.05, up).mul(0.75).add(milk.mul(0.35)).min(1));
  m.colorNode = vec4(mix(mix(body, c3('#F4FCFF'), crack.mul(0.8).add(edge.mul(0.5)).min(1)), c3('#F2F8FF'), snow), mix(mix(float(0.8), float(0.95), milk.add(crack).add(edge).min(1)), float(1), snow));
  m.roughnessNode = mix(mix(float(0.07), float(0.4), milk), float(0.9), snow);
  const rim = pow(float(1).sub(max(dot(n, v), 0)), 3).toVar(), back = normalize(cameraWorldMatrix.mul(vec4(reflect(v.negate(), n), 0)).xyz) as unknown as Vec3;
  m.emissiveNode = c3('#2A9BE8').mul(rim.mul(0.5).add(crack.mul(0.35)).add(edge.mul(0.3)).add(0.1)).add(skyAlong(back).mul(rim.mul(0.8).add(0.06))).mul(snow.oneMinus());
  m.name = 'powers ice';
  return m;
}
