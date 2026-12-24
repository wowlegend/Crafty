// rod.ts: the fishing rod: split cane with a cork grip, brass fittings, silk whippings and a reel that turns. One thing, drawn in the
// hero's own fist wherever their body is, and in the first-person hands where it isn't. It points along +z out of the fist, and bends.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { realMaterial } from '../render/realMaterial.ts';
import { fishPose } from './fishPose.ts';

const smooth = (t: number) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };
/** Butt and tip, metres before and behind the fist, and where the cane is thick enough to stay straight. */
const BUTT = -0.34, ROD_M = 2.35, STIFF = 0.25;
const CORK = '#D6B07A', CORK_DARK = '#A87F50', CANE = '#B9742C', NODE = '#7A4517', SILK = '#8C1F2B', BRASS = '#A9853F', STEEL = '#A9B0B5';

/** How thick the cane is at `z`. */
const caneAt = (z: number) => 0.0098 - 0.0078 * Math.pow(Math.max(0, z / ROD_M), 0.85);

function painted(g: THREE.BufferGeometry, paint: (z: number, i: number) => string) {
  const p = g.getAttribute('position'), rgb = new Float32Array(p.count * 3), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) { c.set(paint(p.getZ(i), i)); rgb.set([c.r, c.g, c.b], i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
  g.deleteAttribute('uv');
  return g.index ? g : g.setIndex([...Array(p.count).keys()]);
}
/** A turned piece along z. `prof`: radius and height, one after the other. */
const turned = (prof: readonly (readonly [number, number])[], round: number, paint: (z: number, i: number) => string) =>
  painted(new THREE.LatheGeometry(prof.map(([r, z]) => new THREE.Vector2(r, z)), round).rotateX(Math.PI / 2), paint);

/** Where the line runs through a ring, from the reel to the tip. */
const RINGS = [0.52, 0.92, 1.28, 1.6, 1.87, 2.1, ROD_M - 0.01];

function wood() {
  const cork: [number, number][] = [];
  for (let i = 0; i <= 40; i++) { // discs of cork, glued and turned: a groove between every two, a waist for the hand, a knob at the foot
    const z = BUTT + 0.02 + (i / 40) * 0.50, u = i / 40;
    cork.push([0.0145 + 0.0035 * Math.cos(u * Math.PI * 2.1) + 0.004 * smooth((0.1 - u) / 0.1) - (i % 4 === 0 ? 0.0007 : 0), z]);
  }
  cork.unshift([0, BUTT + 0.02]); cork.push([caneAt(0.2), 0.20]);
  const cane: [number, number][] = [];
  for (let z = 0.19; z < ROD_M; z += 0.03) {
    const node = Math.exp(-((((z + 0.07) % 0.23) - 0.115) ** 2) / 0.00012);
    cane.push([caneAt(z) * (1 + 0.16 * node), z]);
  }
  cane.push([0.0018, ROD_M], [0, ROD_M + 0.002]);
  const parts = [
    turned(cork, 16, (z, i) => ((i * 7919) % 11 < 2 ? CORK_DARK : CORK)),
    turned(cane, 8, (z) => (Math.abs(((z + 0.07) % 0.23) - 0.115) < 0.012 ? NODE : CANE)),
  ];
  for (const at of RINGS) for (const by of [-0.022, 0.022]) { // silk, bound over the feet of every ring
    const r = caneAt(at) + 0.0011;
    parts.push(turned([[r * 0.8, at + by - 0.014], [r, at + by - 0.012], [r, at + by + 0.012], [r * 0.8, at + by + 0.014]], 8, () => SILK));
  }
  return mergeGeometries(parts)!;
}

function metal() {
  const parts = [
    turned([[0, BUTT], [0.012, BUTT + 0.001], [0.0165, BUTT + 0.008], [0.0165, BUTT + 0.022], [0.013, BUTT + 0.026]], 16, () => BRASS),
    turned([[0.0135, 0.10], [0.0172, 0.103], [0.0172, 0.116], [0.0135, 0.119]], 16, () => BRASS),   // the reel's seat, before and behind
    turned([[0.0135, 0.168], [0.0165, 0.170], [0.0165, 0.181], [0.0135, 0.184]], 16, () => BRASS),
  ];
  for (const at of [0.80, 1.62]) { const r = caneAt(at) + 0.0014; parts.push(turned([[r * 0.8, at - 0.035], [r, at - 0.033], [r * 1.12, at], [r, at + 0.033], [r * 0.8, at + 0.035]], 10, () => BRASS)); } // where it comes apart
  RINGS.forEach((at, i) => {
    const big = 0.0125 - 0.0014 * i, drop = caneAt(at) + big;
    parts.push(painted(new THREE.TorusGeometry(big, 0.0011, 6, 14).translate(0, -drop, at), () => STEEL));
    parts.push(painted(new THREE.CylinderGeometry(0.0009, 0.0009, 0.045, 5).rotateX(Math.PI / 2).translate(0, -caneAt(at) - 0.001, at), () => STEEL));
  });
  // The reel's cage, hung under the cane.
  for (const x of [-0.021, 0.021]) parts.push(painted(new THREE.CylinderGeometry(0.036, 0.036, 0.003, 24).rotateZ(Math.PI / 2).translate(x, -0.062, 0.142), () => BRASS));
  for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + 0.6; parts.push(painted(new THREE.CylinderGeometry(0.0022, 0.0022, 0.042, 6).rotateZ(Math.PI / 2).translate(0, -0.062 + Math.sin(a) * 0.032, 0.142 + Math.cos(a) * 0.032), () => STEEL)); }
  parts.push(painted(new THREE.BoxGeometry(0.012, 0.014, 0.07).translate(0, -0.021, 0.142), () => BRASS));
  return mergeGeometries(parts)!;
}

/** What turns: the drum with its line, and the crank. Its axle is the origin. */
function drum() {
  return [mergeGeometries([
    painted(new THREE.CylinderGeometry(0.027, 0.027, 0.034, 20).rotateZ(Math.PI / 2), () => '#E9E2CC'),
    painted(new THREE.CylinderGeometry(0.0062, 0.0085, 0.024, 10).rotateZ(Math.PI / 2).translate(-0.043, 0.028, 0), () => '#4A2A17'),
  ])!, mergeGeometries([
    painted(new THREE.CylinderGeometry(0.005, 0.005, 0.062, 10).rotateZ(Math.PI / 2), () => STEEL),
    painted(new THREE.BoxGeometry(0.004, 0.044, 0.009).translate(-0.029, 0.012, 0), () => BRASS),
  ])!] as const;
}

function thick(a: Float32Array<ArrayBuffer>, by: number) {
  for (let i = 0; i < a.length; i += 3) { const k = 1 + (by - 1) * smooth((a[i + 2]! - STIFF) / (ROD_M - STIFF)); a[i]! *= k; a[i + 1]! *= k; }
  return a;
}

const _v = new THREE.Vector3(), _q = new THREE.Quaternion();
/** `wear` gives a material what the scene it is drawn in needs; `stout` is how much thicker its tip is drawn, where the eye is right behind it. */
export class Rod {
  readonly group = new THREE.Group();
  /** Its tip, from the fist. */
  readonly tip = new THREE.Vector3(0, 0, ROD_M);
  private readonly spool = new THREE.Group();
  private readonly bends: { g: THREE.BufferGeometry; rest: Float32Array }[];
  private readonly mats: THREE.Material[];
  private was = NaN;

  constructor(wear: (m: THREE.MeshStandardMaterial) => THREE.Material = (m) => m, stout = 1) {
    const grain = wear(realMaterial(null, { vertexColors: true, roughness: 0.52 })), brass = wear(realMaterial(null, { vertexColors: true, roughness: 0.34, metalness: 1 }));
    this.mats = [grain, brass];
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material, to: THREE.Object3D) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; to.add(o); return g; };
    this.group.name = 'fishing-rod';
    this.bends = [mesh(wood(), grain, this.group), mesh(metal(), brass, this.group)].map((g) => ({ g, rest: thick(Float32Array.from(g.getAttribute('position').array), stout) }));
    const [line, crank] = drum();
    mesh(line, grain, this.spool); mesh(crank, brass, this.spool);
    this.spool.position.set(0, -0.062, 0.142);
    this.group.add(this.spool);
    this.group.visible = false;
  }

  /** Bent by `by` (0 straight, 1 as far as cane goes) toward `pull`, a way in the world, its reel at `turn`. */
  bend(by: number, pull: THREE.Vector3 | null, turn: number) {
    if (pull) _v.copy(pull).applyQuaternion(this.group.getWorldQuaternion(_q).invert()); else _v.set(0, -1, 0);
    const l = Math.hypot(_v.x, _v.y) || 1, x = _v.x / l, y = _v.y / l, far = by * ROD_M * 0.5;
    this.tip.set(x * far, y * far, ROD_M - Math.abs(by) * far * 0.45);
    this.spool.rotation.x = turn;
    const key = far * 97 + x * 31 + y * 7;
    if (Math.abs(key - this.was) < 1e-4) return;
    this.was = key;
    for (const { g, rest } of this.bends) {
      const p = g.getAttribute('position'), a = p.array;
      for (let i = 0; i < a.length; i += 3) {
        const u = Math.max(0, (rest[i + 2]! - STIFF) / (ROD_M - STIFF)), k = far * u * u;
        a[i] = rest[i]! + x * k; a[i + 1] = rest[i + 1]! + y * k; a[i + 2] = rest[i + 2]! - Math.abs(by) * far * 0.45 * u * u * u;
      }
      p.needsUpdate = true;
    }
  }

  dispose() {
    this.group.removeFromParent();
    this.group.traverse((o) => { (o as THREE.Mesh).geometry?.dispose(); });
    for (const m of this.mats) m.dispose();
  }
}

/** How the rod is held this frame: drawn back and flicked forward as the float leaves; then up, and down toward the water as the fish pulls. */
export function stepRod(dt: number, time: number) {
  const c = fishPose.cast;
  fishPose.rod = c ? Math.min(1, fishPose.rod + dt / 0.16) : Math.max(0, fishPose.rod - dt / 0.22);
  if (fishPose.rod === 0) return;
  let pitch = 0.62, bend = 0.05;
  if (c?.phase === 'out') { const k = Math.min(1, c.t / Math.min(0.42, c.eta)); pitch = k < 0.35 ? 0.62 + 1.15 * smooth(k / 0.35) : 1.77 - 1.45 * smooth((k - 0.35) / 0.4); bend = k < 0.5 ? -0.3 : 0.12; }
  if (c?.phase === 'wait') { pitch = 0.5 + 0.02 * Math.sin(time * 1.4); bend = 0.05 + 0.1 * c.dip; }
  if (c?.phase === 'bite') { pitch = 0.42; bend = 0.26 + 0.05 * Math.sin(c.t * 26); }
  if (c?.phase === 'fight') { pitch = 0.82 + 0.16 * Math.sin(time * 3) * (c.running ? 0.3 : 1); bend = 0.3 + 0.42 * Math.min(1, c.tension) + (c.running ? 0.14 : 0); fishPose.turn += dt * (c.running ? -14 : 9); }
  if (c?.phase === 'land') { pitch = 1.15; bend = 0.1; }
  const e = 1 - Math.exp(-dt * (c?.phase === 'out' ? 34 : 9));
  fishPose.swing += (pitch - fishPose.swing) * e;
  fishPose.bend += (bend - fishPose.bend) * e;
}
