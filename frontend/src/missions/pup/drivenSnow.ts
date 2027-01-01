// drivenSnow.ts: a snowstorm round the eye: soft grains drawn out along the wind, thick close by and fine beyond, long veils that run over the ground,
// and the white air that stands before the sky (the land goes into the air by itself, render/air.ts gale). One draw each, its motion worked out on the
// card from a seed and from how far the wind has gone.
import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { abs, attribute, cameraPosition, cross, exp, floor, length, max, mix, normalize, positionGeometry, positionLocal, sin, smoothstep, uniform, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { mesh, pixels, project, quads, see } from '../../render/airNode.ts';
import { groundEasedNode } from '../../render/groundMapNode.ts';
import type { Tier } from '../../render/tierGovernor.ts';
import type { Float, Tint, Vec3 } from '../../types/nodes.ts';

/** The box round the eye that the grains fill and the one of the veils, metres. */
const BOX = 26, WIDE = 48;
const GRAINS: Readonly<Record<Tier, number>> = { high: 5200, med: 3000, low: 2200 }, VEILS: Readonly<Record<Tier, number>> = { high: 54, med: 40, low: 24 };
/** A grain goes at 7 to 13 tenths of the wind's pace, a whole number of them, so the way it has gone can begin again unseen. */
const PACES = 7, FAR = 150, ROUND = 12480;

const seed = attribute('seed', 'vec4'), seed2 = attribute('seed2', 'vec4');
const inside = (v: Vec3, size: number): Vec3 => v.sub(floor(v.div(size)).mul(size)).sub(size / 2) as Vec3;

export class DrivenSnow {
  readonly group = new THREE.Group();
  private readonly gone = uniform(new THREE.Vector3());
  private readonly way = uniform(new THREE.Vector3(1, 0, 0));
  private readonly pace = uniform(9);
  private readonly much = uniform(0);
  private readonly tint = uniform(new THREE.Color()) as unknown as Tint;
  private readonly grains: THREE.Mesh<THREE.InstancedBufferGeometry>;
  private readonly veils: THREE.Mesh<THREE.InstancedBufferGeometry>;
  private readonly air: THREE.Mesh<THREE.SphereGeometry, MeshBasicNodeMaterial>;
  private readonly run = new THREE.Vector3();

  constructor() {
    this.grains = mesh(quads('driven', GRAINS.high), this.grain(), 45);
    this.veils = mesh(quads('veils', VEILS.high), this.veil(), 44);
    // As far off as this the air is all one sees: the thickest near the ground, and a little less overhead.
    const m = new MeshBasicNodeMaterial({ side: THREE.BackSide, transparent: true, depthWrite: false });
    m.colorNode = vec4(1, 1, 1, this.much.mul(smoothstep(1.1, 0.1, normalize(positionLocal).y).mul(0.3).add(0.7)));
    this.air = new THREE.Mesh(new THREE.SphereGeometry(FAR, 24, 12), m);
    this.air.frustumCulled = false; this.air.renderOrder = 40;
    this.group.add(this.air, this.grains, this.veils);
  }

  private grain() {
    const s = floor(seed.w.mul(PACES)).add(7).div(10);
    const at = inside(seed.xyz.mul(BOX).add(this.gone.mul(s)).sub(cameraPosition) as Vec3, BOX).toVar(), far = length(at).toVar();
    const wide = max(seed2.x.mul(seed2.x).mul(0.05).add(0.016), pixels(1.3, far)).toVar(), long = this.pace.mul(0.012).add(0.03).mul(seed2.y.mul(0.8).add(0.6));
    const up = normalize(cross(this.way, at)), there = smoothstep(0.5, 2, far).mul(smoothstep(BOX / 2, BOX * 0.36, far)).mul(this.much);
    const m = see();
    m.vertexNode = project(at.add(cameraPosition).add(this.way.mul(positionGeometry.x).mul(max(long, wide.mul(1.4)))).add(up.mul(positionGeometry.y).mul(wide)) as Vec3);
    // One that comes close is large, and out of focus.
    const a = varying(there.mul(mix(0.22, 0.62, smoothstep(1.5, 7, far)))), q = uv().sub(0.5).mul(2), ends = q.x.mul(q.x).oneMinus().max(0);
    m.colorNode = vec4(this.tint, ends.mul(ends).mul(q.y.mul(q.y).oneMinus().max(0)).mul(a));
    return m;
  }

  private veil() {
    const s = floor(seed.w.mul(PACES)).add(7).div(10).mul(0.5);
    const at = inside(vec3(seed.x, 0, seed.z).mul(WIDE).add(this.gone.mul(s).mul(vec3(1, 0, 1))).sub(vec3(cameraPosition.x, 0, cameraPosition.z)) as Vec3, WIDE).mul(vec3(1, 0, 1)).toVar(), far = length(at).toVar();
    const x = at.x.add(cameraPosition.x), z = at.z.add(cameraPosition.z), along = normalize(vec3(this.way.x, 0, this.way.z));
    const long = seed2.x.mul(9).add(9), tall = seed2.y.mul(2.6).add(1.3), on = positionGeometry.x.mul(long);
    // It lies along the ground, whichever way that goes.
    const px = x.add(along.x.mul(on)), pz = z.add(along.z.mul(on));
    const m = see();
    m.vertexNode = project(vec3(px, groundEasedNode(vec2(px, pz)).add(positionGeometry.y.add(0.42).mul(tall)), pz));
    const a = varying(smoothstep(3, 9, far).mul(smoothstep(WIDE / 2, WIDE * 0.3, far)).mul(this.much)), own = varying(seed2.z.mul(40)), q = uv().sub(0.5).mul(2);
    const torn = sin(q.x.mul(5).add(own)).mul(0.5).add(0.5).mul(sin(q.x.mul(13).add(own.mul(1.7)).add(q.y.mul(2.5))).mul(0.3).add(0.7)) as Float;
    m.colorNode = vec4(this.tint.mul(vec3(0.74, 0.82, 0.93)), exp(abs(q.y.add(0.2)).mul(-2.6)).mul(q.y.mul(q.y).oneMinus()).mul(q.x.mul(q.x).oneMinus()).mul(torn).mul(a).mul(0.62));
    return m;
  }

  /** One frame of `dt` seconds: `much` of it, 0 to 1, driven by the wind `vx, vy, vz` metres a second, of one colour. */
  update(eye: THREE.Vector3, much: number, dt: number, vx: number, vy: number, vz: number, tint: THREE.Color, tier: Tier) {
    this.air.position.copy(eye);
    this.much.value = Math.min(1, much * 1.2);
    this.run.set(vx, vy, vz);
    this.pace.value = this.run.length();
    this.gone.value.addScaledVector(this.run, dt);
    for (const k of ['x', 'y', 'z'] as const) this.gone.value[k] %= ROUND;
    this.way.value.copy(this.run).normalize();
    this.tint.value.copy(tint);
    this.group.visible = this.grains.visible = this.veils.visible = much > 0.01;
    this.grains.geometry.instanceCount = Math.ceil(GRAINS[tier] * Math.min(1, 0.25 + much));
    this.veils.geometry.instanceCount = VEILS[tier];
  }

  dispose() { for (const m of [this.grains, this.veils, this.air]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } }
}
