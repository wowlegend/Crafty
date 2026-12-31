// capSpores.ts: what sinks from the gills of the great mushrooms by night: small lights, each on a slow way down round the stem, dark at both ends of it.
// One draw for the few mushrooms next to the player (render/CapLight.tsx), its motion worked out on the card from a seed and the time.
import * as THREE from 'three';
import { attribute, cameraViewMatrix, cos, distance, exp, floor, fract, int, length, max, mix, positionGeometry, sin, smoothstep, uniformArray, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { mesh, pixels, project, quads, see } from './airNode.ts';
import { windTime } from './windNode.ts';
import type { Tier } from './tierGovernor.ts';
import type { Float, Vec3 } from '../types/nodes.ts';

/** How many mushrooms shed at once, and how many lights they have between them. */
export const SHED = 4;
const MOTES: Readonly<Record<Tier, number>> = { high: 340, med: 220, low: 130 };
/** Seconds that the quickest takes from the gills to the ground. */
const WAY_S = 13;

export class CapSpores {
  /** Two to a mushroom: the foot of its stem and the height of its gills over that; how wide it is, how much it sheds, and 1 where it is violet. */
  private readonly told = Array.from({ length: SHED * 2 }, () => new THREE.Vector4());
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry>;

  constructor() {
    const seed = attribute('seed', 'vec4'), seed2 = attribute('seed2', 'vec4'), told = uniformArray(this.told, 'vec4');
    const which = int(floor(seed.w.mul(SHED)).min(SHED - 1)).mul(2), at = told.element(which) as unknown as ReturnType<typeof vec4>, look = told.element(which.add(1)) as unknown as ReturnType<typeof vec4>;
    const down = fract(seed.x.add(windTime.div(seed2.x.mul(WAY_S).add(WAY_S)))).toVar(), turn = seed.y.mul(6.283).add(windTime.mul(seed2.y.sub(0.5)).mul(0.12)).add(down.mul(1.4));
    // Out from the stem as it sinks, and to and fro.
    const out = seed.z.sqrt().mul(look.x).mul(down.mul(0.35).add(0.85)), sway = vec2(sin(windTime.mul(0.5).add(seed.y.mul(40))), cos(windTime.mul(0.37).add(seed.x.mul(40)))).mul(0.3);
    const place = vec3(at.x.add(cos(turn).mul(out)).add(sway.x), at.y.add(at.w.mul(down.oneMinus())).add(0.25), at.z.add(sin(turn).mul(out)).add(sway.y)) as Vec3, eye = cameraViewMatrix.mul(vec4(place, 1)).xyz, far = length(eye);
    const size = max(seed2.z.mul(0.07).add(0.05), pixels(2.2, far as unknown as Float)), light = smoothstep(0, 0.12, down).mul(smoothstep(1, 0.7, down)).mul(sin(windTime.mul(1.3).add(seed.w.mul(300))).mul(0.3).add(0.7)).mul(look.y).mul(smoothstep(0.5, 1.6, far));
    const m = see({ blending: THREE.AdditiveBlending });
    const right = vec3(cameraViewMatrix.element(0).x, cameraViewMatrix.element(1).x, cameraViewMatrix.element(2).x), up = vec3(cameraViewMatrix.element(0).y, cameraViewMatrix.element(1).y, cameraViewMatrix.element(2).y);
    m.vertexNode = project(place.add(right.mul(positionGeometry.x.mul(size))).add(up.mul(positionGeometry.y.mul(size))) as Vec3);
    const d = distance(uv(), vec2(0.5)).mul(2), own = varying(vec4(mix(vec3(0.06, 0.95, 1.1), vec3(0.8, 0.36, 1.5), look.z), light));
    m.colorNode = vec4(mix(own.rgb, vec3(1), smoothstep(0.4, 0, d).mul(0.5)).mul(1.8), exp(d.mul(d).mul(-5)).mul(smoothstep(1, 0.7, d)).mul(own.a));
    this.mesh = mesh(quads('spores', MOTES.high), m, 3);
  }

  /** The `i`th mushroom that sheds, `much` of it, 0 to 1. */
  set(i: number, x: number, y: number, z: number, gills: number, wide: number, much: number, violet: boolean) {
    this.told[i * 2]!.set(x, y, z, gills);
    this.told[i * 2 + 1]!.set(wide, much, violet ? 1 : 0, 0);
  }

  /** Whether any is to be seen. */
  show(any: boolean, tier: Tier) {
    this.mesh.visible = any;
    this.mesh.geometry.instanceCount = MOTES[tier];
  }

  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
