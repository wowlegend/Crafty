// lantern.ts: the lantern at a hero's belt. It hangs from its ring and swings as they go; when it is dark about them it burns, in the colour of
// their own fire (game/looks.ts), which is how one tells who comes there in the night.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshBasicNodeMaterial, MeshStandardNodeMaterial } from 'three/webgpu';
import { float, mix, normalView, positionLocal, sin, smoothstep, time, uniform, vec3 } from 'three/tsl';
import { WARM_FIRE } from '../game/looks.ts';
import { inFire } from './fireColour.ts';
import { darkNow } from './mood.ts';
import { skyLevel } from './skyLight.ts';

/** Where its ring hangs from the hips, metres: on an iron hook at the left side, far enough out to be seen past a cloak. */
const HANGS = new THREE.Vector3(0.272, -0.02, -0.045), BELT = new THREE.Vector3(0.15, 0.035, -0.03);
/** From the ring down to the middle of its glass. */
const LONG = 0.135;

/** A turned shape of `sides`, its outline from the top down. */
function turned(points: readonly (readonly [r: number, y: number])[], sides: number, colour: string, dim = 1) {
  const g = new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)).reverse(), sides).toNonIndexed();
  g.computeVertexNormals();
  return tinted(g, colour, dim);
}
function tinted(g: THREE.BufferGeometry, colour: string, dim = 1) {
  const c = new THREE.Color(colour).multiplyScalar(dim), n = g.getAttribute('position').count, rgb = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(rgb, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
  g.deleteAttribute('uv');
  return g;
}
const BRASS = '#b98a45', IRON = '#4b4642', DARK = '#2a2624', GOLD = '#f0b94e', DEEP = '#a8741f';

/** Its frame, its glass and its flame, once for every hero there is. The ring is at the origin, and it hangs down. */
let made: { frame: THREE.BufferGeometry; glass: THREE.BufferGeometry; flame: THREE.BufferGeometry; hook: THREE.BufferGeometry; metal: THREE.Material } | null = null;
/** The founder's (data/shop.ts): a round glass in six ribs of gold, a crown over it and a drop under it. Made when the first one is worn, and it lights no further than the other. */
let crowned: { frame: THREE.BufferGeometry; glass: THREE.BufferGeometry; flame: THREE.BufferGeometry } | null = null;
function crown() {
  if (crowned) return crowned;
  const parts: THREE.BufferGeometry[] = [], round = (n: number, of: () => THREE.BufferGeometry, place: (g: THREE.BufferGeometry) => void, off = 0) => { for (let i = 0; i < n; i++) { const g = of(); place(g); g.rotateY((i + off) * Math.PI * 2 / n); parts.push(g); } };
  const ring = tinted(new THREE.TorusGeometry(0.018, 0.0038, 8, 18).toNonIndexed(), GOLD);
  ring.translate(0, -0.012, 0);
  parts.push(ring,
    turned([[0, -0.029], [0.008, -0.031], [0.0095, -0.037], [0.006, -0.042], [0.012, -0.047], [0.03, -0.056], [0.043, -0.069], [0.0455, -0.077], [0.0445, -0.083], [0.034, -0.088], [0, -0.088]], 18, GOLD),
    turned([[0, -0.186], [0.03, -0.184], [0.039, -0.189], [0.041, -0.196], [0.036, -0.203], [0.02, -0.21], [0.011, -0.219], [0.014, -0.227], [0.0095, -0.236], [0.003, -0.244], [0, -0.252]], 18, GOLD),
    turned([[0.012, -0.168], [0.019, -0.174], [0.023, -0.186]], 10, DEEP));
  // The crown's points stand up from the rim of the cap and lean out, with a bead on each, tall and short by turns.
  for (const [n, tall, off] of [[6, 0.034, 0], [6, 0.019, 0.5]] as const) {
    round(n, () => tinted(new THREE.ConeGeometry(0.0072, tall, 4).toNonIndexed(), GOLD), (g) => { g.scale(1, 1, 0.42); g.translate(0, tall / 2, 0); g.rotateX(0.2); g.translate(0, -0.08, 0.0455); }, off);
    round(n, () => tinted(new THREE.SphereGeometry(0.0036, 7, 5).toNonIndexed(), GOLD, 1.15), (g) => { g.translate(0, tall, 0); g.rotateX(0.2); g.translate(0, -0.08, 0.0455); }, off);
  }
  // Six ribs that follow the glass, and a belt about its middle.
  const rib = () => tinted(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, -0.084, 0.034), new THREE.Vector3(0, -0.136, 0.069), new THREE.Vector3(0, -0.188, 0.032)), 10, 0.0029, 5).toNonIndexed(), GOLD);
  round(6, rib, () => { /* where it is */ }, 0.5);
  const belt = tinted(new THREE.TorusGeometry(0.0512, 0.0024, 6, 30).toNonIndexed(), DEEP); belt.rotateX(Math.PI / 2); belt.translate(0, -0.136, 0);
  parts.push(belt);
  const frame = mergeGeometries(parts)!, glass = new THREE.SphereGeometry(0.0495, 16, 12, 0, Math.PI * 2, 0.5, Math.PI - 1);
  glass.scale(1, 1.06, 1); glass.translate(0, -0.136, 0);
  const flame = new THREE.LatheGeometry([[0, -0.171], [0.011, -0.165], [0.0165, -0.154], [0.0145, -0.138], [0.008, -0.12], [0, -0.1]].map(([r, y]) => new THREE.Vector2(r, y)), 10);
  frame.boundingSphere = glass.boundingSphere = flame.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, -0.12, 0), 0.17);
  return (crowned = { frame, glass, flame });
}
function shapes() {
  if (made) return made;
  const ring = tinted(new THREE.TorusGeometry(0.017, 0.0034, 6, 14).toNonIndexed(), IRON);
  ring.translate(0, -0.012, 0);
  const cap = turned([[0, -0.03], [0.011, -0.032], [0.013, -0.042], [0.009, -0.046], [0.016, -0.05], [0.036, -0.071], [0.047, -0.077], [0.047, -0.083], [0.037, -0.087], [0, -0.087]], 8, BRASS);
  const foot = turned([[0, -0.181], [0.037, -0.181], [0.044, -0.186], [0.046, -0.195], [0.05, -0.199], [0.05, -0.207], [0.043, -0.211], [0, -0.211]], 8, BRASS);
  const burner = turned([[0.013, -0.166], [0.02, -0.172], [0.022, -0.182]], 8, DARK);
  const posts = Array.from({ length: 4 }, (_, i) => {
    const p = tinted(new THREE.CylinderGeometry(0.0034, 0.0038, 0.1, 5).toNonIndexed(), IRON), a = (i + 0.5) * Math.PI / 2;
    p.translate(Math.cos(a) * 0.041, -0.134, Math.sin(a) * 0.041);
    return p;
  });
  const bands = [-0.108, -0.158].map((y) => { const b = tinted(new THREE.TorusGeometry(0.0405, 0.0026, 5, 16).toNonIndexed(), IRON); b.rotateX(Math.PI / 2); b.translate(0, y, 0); return b; });
  const frame = mergeGeometries([ring, cap, foot, burner, ...posts, ...bands])!;
  const glass = new THREE.CylinderGeometry(0.034, 0.036, 0.094, 12, 1, true);
  glass.translate(0, -0.134, 0);
  const flame = new THREE.LatheGeometry([[0, -0.168], [0.009, -0.163], [0.013, -0.154], [0.011, -0.141], [0.006, -0.128], [0, -0.114]].map(([r, y]) => new THREE.Vector2(r, y)), 8);
  const bend = new THREE.CatmullRomCurve3([BELT, new THREE.Vector3(0.225, 0.045, -0.04), new THREE.Vector3(0.272, 0.012, -0.045), new THREE.Vector3(0.272, -0.026, -0.045), new THREE.Vector3(0.29, -0.024, -0.045)]);
  const hook = tinted(new THREE.TubeGeometry(bend, 14, 0.0046, 5).toNonIndexed(), IRON);
  hook.computeBoundingSphere();
  frame.boundingSphere = glass.boundingSphere = flame.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, -0.1, 0), 0.14);
  return (made = { frame, glass, flame, hook, metal: new MeshStandardNodeMaterial({ vertexColors: true, metalness: 0.72, roughness: 0.42, name: 'lantern' }) });
}

const _at = new THREE.Vector3(), _to = new THREE.Vector3(), _q = new THREE.Quaternion(), _hips = new THREE.Quaternion(), _s = new THREE.Vector3(), _side = new THREE.Vector3();
const DOWN = new THREE.Vector3(0, -1, 0);
const GRAVITY = 9.8, STEP_S = 1 / 90;

/** Whether it is dark enough where this player is for a lantern to burn: by night, and under a roof. */
let lit = false;
export function lanternLit() {
  if (lit ? skyLevel.value > 0.5 : skyLevel.value < 0.36) lit = !lit; // it does not flicker at the mouth of a cave
  return lit ? 1 : 0;
}

/** Whether the player's own body is about, lantern and all: a beast or a dragon has none. fight/FightHero.tsx says so each frame. */
export const ownLantern = { carried: false };

export class Lantern {
  /** Hung on the hips. */
  readonly object = new THREE.Group();
  private readonly hook: THREE.Mesh;
  private readonly flame: THREE.Mesh;
  private readonly body: THREE.Mesh;
  private readonly window: THREE.Mesh;
  /** What it lights the dark with. */
  readonly colour = new THREE.Color();
  private burns = 0; private founders = false;
  private readonly burn = uniform(0);
  private readonly tint = uniform(new THREE.Color());
  private readonly mats: THREE.Material[];
  private readonly bob = new THREE.Vector3(); private readonly v = new THREE.Vector3(); private hung = false;

  private readonly hips: THREE.Object3D;

  constructor(hips: THREE.Object3D) {
    this.hips = hips;
    const { frame, glass, flame, hook, metal } = shapes();
    const pane = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, name: 'lantern glass' });
    // Brightest where one looks straight through it to the flame.
    const face = normalView.z.abs();
    pane.colorNode = mix(vec3(0.05, 0.055, 0.06).mul(float(1).sub(face)), this.tint.mul(face.pow(2).mul(1.5).add(0.25)), this.burn);
    const fire = new MeshBasicNodeMaterial({ name: 'lantern flame' });
    fire.colorNode = mix(this.tint.mul(2.6), vec3(3.4), smoothstep(-0.135, -0.162, positionLocal.y).mul(0.55));
    fire.positionNode = positionLocal.add(vec3(sin(time.mul(9).add(positionLocal.y.mul(40))).mul(0.0018), 0, sin(time.mul(7.3).add(positionLocal.y.mul(31))).mul(0.0018)));
    this.mats = [pane, fire];
    const body = new THREE.Mesh(frame, metal), window = new THREE.Mesh(glass, pane), tongue = new THREE.Mesh(flame, fire);
    body.castShadow = true;
    body.name = 'lantern'; tongue.name = 'lantern-flame';
    window.renderOrder = 3;
    this.flame = tongue; this.body = body; this.window = window;
    tongue.visible = false;
    this.object.add(body, tongue, window);
    this.object.position.copy(HANGS);
    this.object.scale.setScalar(1.12);
    this.hook = new THREE.Mesh(hook, metal);
    hips.add(this.object, this.hook);
    this.light(0);
  }

  /** The fire in it, by its place among the fires (game/looks.ts), 0 the warm one. */
  light(n: number) { this.tint.value.copy(inFire(n, WARM_FIRE, this.colour)); }

  /** Which lantern it is: 0 the one every hero has, 1 the founder's. */
  wear(n: number) {
    this.founders = n > 0;
    const { frame, glass, flame } = n ? crown() : shapes();
    this.body.geometry = frame; this.window.geometry = glass; this.flame.geometry = flame;
  }

  /** Each frame it is drawn in, near or far. */
  glow(dt: number, on: number) {
    if (this.founders && darkNow() > 0.5) on = 1; // it burns all night, also under a moon that is light enough to do without
    if (this.burns !== on) this.burns += Math.sign(on - this.burns) * Math.min(Math.abs(on - this.burns), dt * 3);
    this.burn.value = this.burns;
    this.flame.visible = this.burns > 0.03;
  }

  /** After the body is posed and placed. It hangs from its ring, swings, and never into the leg. */
  step(dt: number) {
    const o = this.object;
    if (!o.visible) { this.hung = false; return; }
    this.hips.matrixWorld.decompose(_at, _hips, _s);
    _at.copy(HANGS).applyMatrix4(this.hips.matrixWorld);
    if (!this.hung || this.bob.distanceToSquared(_at) > 1) { this.bob.copy(_at).addScaledVector(DOWN, LONG); this.v.set(0, 0, 0); this.hung = true; }
    const n = Math.min(4, Math.max(1, Math.ceil(dt / STEP_S))), h = Math.min(dt / n, STEP_S * 1.5), drag = Math.exp(-3.2 * h);
    _side.set(1, 0, 0).applyQuaternion(_hips);
    for (let i = 0; i < n && h > 0; i++) {
      this.v.y -= GRAVITY * h;
      this.v.multiplyScalar(drag);
      _to.copy(this.bob).addScaledVector(this.v, h);
      // The hip is in its way on the one side.
      const into = _s.subVectors(_to, _at).dot(_side);
      if (into < 0.012) _to.addScaledVector(_side, 0.012 - into);
      _to.sub(_at).setLength(LONG).add(_at);
      this.v.subVectors(_to, this.bob).divideScalar(h);
      this.bob.copy(_to);
    }
    // Its face turns with the hips, its foot hangs where it swung.
    _to.subVectors(this.bob, _at).applyQuaternion(_q.copy(_hips).invert()).normalize();
    o.quaternion.setFromUnitVectors(DOWN, _to);
    o.updateWorldMatrix(false, true);
  }

  /** Whether it is drawn: a body in its own eyes has none. */
  set shown(v: boolean) { this.object.visible = this.hook.visible = v; }

  dispose() {
    // Its shapes and its metal are every lantern's, and what was kept to draw them with would stay with those (.claude/rules/game-code.md).
    for (const m of [...this.object.children, this.hook] as THREE.Mesh[]) (m as THREE.Mesh & { dispose?(): void }).dispose?.();
    this.object.removeFromParent();
    this.hook.removeFromParent();
    for (const m of this.mats) m.dispose();
  }
}
