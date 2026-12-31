// petals.ts: the rivers of flowers (world/blooms.ts) answer whoever goes through them. Petals fly up from running feet and go along a while, a
// blow on the ground throws a ring of them out with its shock, and a blade that mows flowers fills the air with them. By night each one shines.
//
// A petal is written once, when it is born: where, how fast and when. The card works out its whole flight from that.
import * as THREE from 'three';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import { Fn, attribute, cameraPosition, cos, cross, distance, dot, exp, float, fract, max, mix, normalize, positionGeometry, positionPrevious, sin, smoothstep, uniform, varying, vec3 } from 'three/tsl';
import { coverMap } from '../render/coverMap.ts';
import { skyFrameRef } from '../render/mood.ts';
import { PETAL_LIGHT, petalHue, petalNight } from '../render/petalLight.ts';
import { WIND_DIR, wind } from '../render/wind.ts';
import type { Vec3 } from '../types/nodes.ts';
import { bloomOver, newBloom } from '../world/blooms.ts';
import { climateNoise } from '../world/climate.ts';

const MOST = 640, LIFE_S = 3.8;
/** How soon the air stops a petal, how fast it sinks, and how much of the wind it takes. */
const DRAG = 1.7, SINKS = 0.62;
/** Fewer flowers than this is no river, and no shower of petals. */
const THIN = 0.12;
const PALE = new THREE.Color(1, 0.94, 1);

/** One petal, a metre long, cupped along its middle and bent back a little: narrow where it grew, round and notched at its end. */
function petal() {
  const side = [[0, -0.5], [0.15, -0.38], [0.27, -0.12], [0.3, 0.12], [0.24, 0.36], [0.11, 0.5], [0, 0.43]], round = [...side, ...side.slice(1, -1).reverse().map(([x, z]) => [-x!, z!])] as [number, number][];
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, -0.04, 0.05, ...round.flatMap(([x, z]) => [x, Math.abs(x) * 0.42 - z * z * 0.22, z])], 3));
  g.setIndex(round.flatMap((_, i) => [0, ((i + 1) % round.length) + 1, i + 1]));
  return g;
}

export class Petals {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, MeshBasicNodeMaterial>;
  /** Where each was born and when; how it was thrown, and its own number; its colour. */
  private readonly born = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  private readonly thrown = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  private readonly tint = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 3), 3);
  private readonly now = uniform(0);
  private readonly before = uniform(0);
  private readonly light = uniform(new THREE.Color());
  private readonly air = uniform(new THREE.Vector2());
  private next = 0;
  /** When the last of them will have come down. */
  private until = -1;
  private readonly bloom = newBloom();
  private readonly spot = { x: NaN, z: NaN };
  private readonly random: () => number;

  constructor(random: () => number = Math.random) {
    this.random = random;
    for (let i = 0; i < MOST; i++) this.born.setW(i, -99);
    const g = petal();
    for (const [name, a] of [['born', this.born], ['thrown', this.thrown], ['tint', this.tint]] as const) g.setAttribute(name, a);
    g.instanceCount = MOST;
    const born = attribute('born', 'vec4'), thrown = attribute('thrown', 'vec4'), own = thrown.w, age = max(this.now.sub(born.w), 0);
    const turned = (v: Vec3, axis: Vec3, a: Node<'float'>) => v.mul(cos(a)).add(cross(axis, v).mul(sin(a))).add(axis.mul(dot(axis, v)).mul(cos(a).oneMinus()));
    const axis = normalize(vec3(sin(own.mul(17.3)), cos(own.mul(29.1)).mul(0.6), cos(own.mul(11.7)))) as Vec3;
    /** Where a corner is at `t`: thrown, soon held by the air, then down in a sway, and on with the wind. */
    const flight = (t: Node<'float'>): Vec3 => {
      const a = max(t.sub(born.w), 0).toVar(), held = exp(a.mul(-DRAG)).oneMinus().div(DRAG).toVar(), free = a.sub(held), sway = a.mul(3.1).add(own.mul(40));
      const grown = smoothstep(0, 0.12, a).mul(smoothstep(LIFE_S, LIFE_S * 0.72, a)).mul(fract(own.mul(7.7)).mul(0.06).add(0.075));
      const at = born.xyz.add(thrown.xyz.mul(held)).add(vec3(this.air.x, float(-SINKS), this.air.y).mul(free)).add(vec3(sin(sway), cos(sway.mul(1.7)).mul(0.35), cos(sway)).mul(free.mul(0.16)));
      // One that goes by right before the eye would hide the fight behind it.
      const near = smoothstep(0.4, 2.6, distance(at, cameraPosition));
      return at.add(turned(positionGeometry.mul(grown.mul(near)) as Vec3, axis, a.mul(own.mul(5).add(4)).add(own.mul(60)))) as Vec3;
    };
    const m = new MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    m.positionNode = Fn(() => { positionPrevious.assign(flight(this.before)); return flight(this.now); })();
    // It is thin: lit from either side, and brighter as it turns to the eye.
    const flash = varying(sin(age.mul(own.mul(5).add(4)).add(own.mul(60))).mul(0.5).add(0.5)), tint = attribute('tint', 'vec3') as Vec3;
    const leaf = varying(positionGeometry.z.mul(0.5).add(1)); // deeper where it grew
    m.colorNode = mix(tint, petalHue(tint), petalNight).mul(this.light).mul(flash.mul(0.5).add(0.62).mul(leaf)).add(petalHue(tint).mul(tint).mul(petalNight).mul(PETAL_LIGHT * 1.2).mul(flash.mul(0.6).add(0.7)).mul(leaf));
    m.name = 'petals';
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.name = 'scatter-petals';
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.visible = false;
  }

  /** What blooms at (x, z), or null where hardly anything does, or what did is mown. */
  private at(x: number, z: number) {
    const { spot, bloom } = this;
    if (!(Math.abs(x - spot.x) < 1 && Math.abs(z - spot.z) < 1)) { spot.x = x; spot.z = z; bloomOver(climateNoise(), x, z, bloom); }
    return bloom.share > THIN && coverMap.tall(x, z) > 0.2 ? bloom : null;
  }

  /** Up to `many` petals from the flowers about (x, y, z), thrown along (vx, vz) and `up`, metres a second, over the next `over` seconds of whoever goes that way. */
  raise(x: number, y: number, z: number, vx: number, vz: number, up: number, many: number, over = 0, wide = 0.7) {
    const b = this.at(x, z), R = this.random;
    if (!b) return;
    for (let n = many * Math.min(1, b.share * 1.4) + R(); n >= 1; n--) {
      const i = this.next, a = R() * Math.PI * 2, r = wide * Math.sqrt(R()), late = over * R(), out = 0.5 + R() * 1.1, pale = 0.35 + R() * 0.45, dim = 0.8 + R() * 0.35, k = 0.55 + R() * 0.6;
      this.next = (i + 1) % MOST;
      this.born.setXYZW(i, x + Math.cos(a) * r + vx * late, y + 0.25 + R() * 0.5, z + Math.sin(a) * r + vz * late, this.now.value + late);
      this.thrown.setXYZW(i, vx * k + Math.cos(a) * out, up * (0.35 + R() * 1), vz * k + Math.sin(a) * out, R());
      this.tint.setXYZ(i, (b.rgb[0] + (PALE.r - b.rgb[0]) * pale * pale) * dim, (b.rgb[1] + (PALE.g - b.rgb[1]) * pale * pale) * dim, (b.rgb[2] + (PALE.b - b.rgb[2]) * pale * pale) * dim);
      for (const t of [this.born, this.thrown, this.tint]) { t.addUpdateRange(i * t.itemSize, t.itemSize); t.needsUpdate = true; }
      this.until = this.now.value + late + LIFE_S;
    }
  }

  /** One frame: `dt` seconds of the world's own. The shock of a great blow (render/wind.ts blow) throws petals up where its front goes by. */
  step(dt: number, much = 1) {
    this.before.value = this.now.value;
    this.now.value += dt;
    if (dt > 0) for (const [x, z, front, push] of wind.blasts) {
      if (push < 0.6) continue;
      for (let i = 0; i < 6; i++) {
        const a = this.random() * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), px = x + c * front, pz = z + s * front;
        this.raise(px, coverMap.ground(px, pz), pz, c * push * 1.6, s * push * 1.6, 1.4 + push, dt * 34 * push * much, 0, 0.5);
      }
    }
    const f = skyFrameRef.current, by = Math.max(0, f.keyDir[1]) * 0.7 + 1.1; // the sun comes through them too
    this.light.value.copy(f.keyColor).multiplyScalar(f.keyIntensity * by / Math.PI).add(_c.copy(f.hemiSky).multiplyScalar(f.hemiIntensity * 1.4 / Math.PI));
    this.air.value.set(WIND_DIR[0], WIND_DIR[1]).multiplyScalar(0.4 + wind.strength * 2.4);
    this.mesh.visible = this.now.value < this.until;
  }

  dispose() { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
const _c = new THREE.Color();
