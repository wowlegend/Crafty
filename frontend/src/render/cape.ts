// cape.ts: the founder's ember cape (data/shop.ts): on every hero the same cloth, night-black at the shoulders and ember-red below, with flames stitched in gold up from the hem that glow when it
// is dark. It hangs on joints of its own that the cloak's cloth moves (cloak.ts); a hero who came with a cloak has that one drawn up under it.
import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { abs, atan, attribute, color, cos, float, fract, length, max, mix, mx_noise_float, normalView, positionViewDirection, sin, smoothstep, time, uniform, vec2, vec3 } from 'three/tsl';
import { Cloak } from './cloak.ts';
import { darkNow } from './mood.ts';

/** Columns and rows of joints, and of the cloth between them. */
const COLUMNS = ['L', 'C', 'R'] as const, ROWS = 4, ACROSS = 36, DOWN = 26;
/** Half as wide at the shoulders and at the hem, and how long, metres, on a hero of the common height. */
const TOP = 0.205, HEM = 0.375, LONG = 0.93;

/** Where the cloth lies as it was cut: `u` from one side to the other, -1 to 1, `v` from the shoulders to the hem. Behind is -z. */
function cut(u: number, v: number, out: THREE.Vector3) {
  const wide = TOP + (HEM - TOP) * v ** 0.8, fold = 0.5 + 0.5 * Math.cos(u * Math.PI * 4.5), deep = 0.05 * v ** 0.75;
  return out.set(
    wide * Math.sin(u * 1.18) / Math.sin(1.18),
    // It lies over the shoulders, so its top edge is a bow, and its hem rounds off at the corners.
    0.05 * (1 - u * u) * (1 - v) - LONG * v * (1 - 0.055 * u ** 6),
    -0.142 - 0.045 * v + 0.115 * u * u * (1 - 0.35 * v) - deep * fold,
  );
}

let made: { cloth: THREE.BufferGeometry; joints: THREE.Vector3[][]; look: THREE.Material } | null = null;
function shapes() {
  if (made) return made;
  const n = (ACROSS + 1) * (DOWN + 1), at = new Float32Array(n * 3), uv = new Float32Array(n * 2), bones = new Uint16Array(n * 4), weights = new Float32Array(n * 4), index: number[] = [], p = new THREE.Vector3();
  for (let j = 0, o = 0; j <= DOWN; j++) for (let i = 0; i <= ACROSS; i++, o++) {
    const u = (i / ACROSS) * 2 - 1, v = j / DOWN;
    cut(u, v, p).toArray(at, o * 3);
    uv[o * 2] = i / ACROSS; uv[o * 2 + 1] = v;
    // Between two columns and two rows, each joint has so much of it.
    const c = Math.min(COLUMNS.length - 1.0001, Math.max(0, ((u / 0.8 + 1) / 2) * (COLUMNS.length - 1))), left = Math.floor(c), side = c - left, r = Math.min(ROWS - 1e-4, v * ROWS), row = Math.floor(r), f = r - row;
    const other = Math.min(ROWS - 1, Math.max(0, f < 0.5 ? row - 1 : row + 1)), most = other === row ? 1 : f < 0.5 ? 0.5 + f : 1.5 - f;
    for (const [k, [col, line, w]] of ([[left, row, (1 - side) * most], [left + 1, row, side * most], [left, other, (1 - side) * (1 - most)], [left + 1, other, side * (1 - most)]] as const).entries()) { bones[o * 4 + k] = col * ROWS + line; weights[o * 4 + k] = w; }
    if (i < ACROSS && j < DOWN) index.push(o, o + 1, o + ACROSS + 1, o + 1, o + ACROSS + 2, o + ACROSS + 1);
  }
  const cloth = new THREE.BufferGeometry();
  cloth.setAttribute('position', new THREE.BufferAttribute(at, 3));
  cloth.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  cloth.setAttribute('skinIndex', new THREE.BufferAttribute(bones, 4));
  cloth.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4));
  cloth.setIndex(index);
  cloth.computeVertexNormals();
  const joints = COLUMNS.map((_, c) => Array.from({ length: ROWS + 1 }, (_r, r) => cut((c - 1) * 0.8, r / ROWS, new THREE.Vector3())));
  return (made = { cloth, joints, look: weave() });
}

/** The cloth itself: no picture of it is kept, it is woven here. */
function weave() {
  // How brightly its wearer stands there (heroBody.tsx): dimmed while their player is away, whitened by a blow. And the darker it is about the player, the more the thread burns.
  const tone = uniform(1).onObjectUpdate(({ object }) => (object?.userData.tone as number | undefined) ?? 1), night = uniform(0).onRenderUpdate(darkNow);
  const m = new MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.86, metalness: 0, name: 'founder cape' });
  const at = attribute('uv', 'vec2') as unknown as ReturnType<typeof vec2>, u = at.x, v = at.y;
  // Flames from the hem: tall and short tongues by turns, each leaning its own way, a line of gold round each and red between.
  const tongue = (many: number, tall: number, lean: number, off: number) => {
    const x = fract(u.mul(many).add(off)).sub(0.5), up = float(0.945).sub(v).div(tall), bent = x.add(sin(up.mul(3.1).add(off * 7)).mul(lean).mul(up)), half = float(0.5).mul(float(1).sub(up).clamp(0, 1).pow(0.86)).mul(float(1).add(sin(up.mul(6.3)).mul(0.12)));
    return { inside: half.sub(abs(bent)).mul(smoothstep(-0.02, 0.01, up)), up };
  };
  const great = tongue(7, 0.34, 0.16, 0), small = tongue(14, 0.17, 0.2, 0.25);
  const line = (d: typeof great.inside, wide: number) => smoothstep(0, wide * 0.5, d).sub(smoothstep(wide * 0.6, wide, d));
  const stitched = max(line(great.inside, 0.085), line(small.inside, 0.14).mul(smoothstep(0.02, -0.02, great.inside)));
  // The border: two gold lines, and between them a row of small diamonds.
  const band = (y: number, wide: number) => smoothstep(wide, wide * 0.5, abs(v.sub(y))), gem = smoothstep(0.34, 0.24, abs(fract(u.mul(46)).sub(0.5)).add(abs(v.sub(0.9675)).mul(46 * 1.1)));
  const side = smoothstep(0.012, 0.007, abs(abs(u.sub(0.5)).sub(0.482))).mul(smoothstep(0.03, 0.06, v));
  // On the back the last fire, in a ring with twelve rays: in metres from its middle, up being up.
  const x = u.sub(0.5).mul(0.56), y = float(0.285).sub(v).mul(LONG), far = length(vec2(x, y)), turn = atan(y, x).div(Math.PI * 2);
  const ring = smoothstep(0.0042, 0.0022, abs(far.sub(0.094))), rays = smoothstep(0.1, 0.06, abs(fract(turn.mul(12)).sub(0.5))).mul(smoothstep(0.105, 0.108, far)).mul(smoothstep(0.134, 0.13, far));
  const fire = (tall: number, wide: number, lean: number, off: number) => { const t = y.add(0.058).div(tall), half = float(wide).mul(float(1).sub(t).clamp(0, 1).pow(0.8)).mul(smoothstep(-0.02, 0.3, t).mul(0.7).add(0.3)); return half.sub(abs(x.sub(off).sub(sin(t.mul(3.4)).mul(lean)))).mul(smoothstep(-0.02, 0.02, t)); };
  const tongues = max(max(fire(0.128, 0.027, 0.011, 0), fire(0.084, 0.02, -0.01, -0.03)), fire(0.092, 0.02, 0.01, 0.03)), sign = max(max(ring, rays), smoothstep(0, 0.002, tongues).sub(smoothstep(0.0046, 0.007, tongues)));
  const gold = max(max(max(stitched, gem), sign), max(max(band(0.95, 0.0045), band(0.985, 0.0055)), side)).clamp(0, 1);
  // Gold thread is laid in short stitches, so it glints in grains.
  const grain = mx_noise_float(at.mul(vec2(260, 420))).mul(0.5).add(0.5), wool = mx_noise_float(at.mul(vec2(34, 9))).mul(0.5).add(0.5);
  const heat = smoothstep(0.28, 0.98, v), within = max(max(smoothstep(0, 0.2, great.inside), smoothstep(0, 0.3, small.inside).mul(0.8)), smoothstep(0.004, 0.012, tongues)), burns = max(heat, smoothstep(0.004, 0.012, tongues));
  const cloth = mix(mix(color('#2a1a28'), color('#6e1219'), heat), color('#b32a17'), within.mul(0.62)).mul(wool.mul(0.34).add(0.8)).mul(grain.mul(0.16).add(0.9));
  const thread = mix(color('#8a5a1e'), color('#f4c768'), grain);
  m.colorNode = mix(cloth, thread, gold).mul(tone);
  m.roughnessNode = mix(float(0.9), float(0.4), gold);
  m.metalnessNode = gold.mul(0.65);
  // By night the thread burns, breathing from the hem up, and the red between it is lit by it; at the edges the nap of the wool catches the light.
  const breath = sin(time.mul(1.7).add(u.mul(9)).sub(v.mul(5))).mul(0.16).add(cos(time.mul(2.9).sub(u.mul(17))).mul(0.08)).add(0.86), rim = float(1).sub(abs(normalView.dot(positionViewDirection))).pow(3);
  m.emissiveNode = vec3(1, 0.5, 0.14).mul(gold.mul(grain.mul(0.5).add(0.7)).mul(1.55)).add(vec3(0.75, 0.1, 0.02).mul(within.mul(burns).mul(0.34))).mul(breath).mul(night).add(color('#7a2a1c').mul(rim.mul(0.12))).mul(tone);
  return m;
}

export class Cape {
  readonly mesh: THREE.SkinnedMesh;
  private readonly cloak: Cloak;
  private readonly tops: THREE.Bone[];
  private readonly all: THREE.Bone[];

  /** On the body under `root`, whose joints stand for a moment as they were made, wherever they are by now: the next frame poses them again. */
  constructor(root: THREE.Object3D, skeleton: THREE.Skeleton) {
    const was = { p: root.position.clone(), q: root.quaternion.clone(), s: root.scale.clone(), on: root.parent };
    root.removeFromParent();
    root.position.set(0, 0, 0); root.quaternion.identity(); root.scale.setScalar(1);
    root.updateMatrixWorld(true);
    skeleton.pose();
    root.updateMatrixWorld(true);
    const { cloth, joints, look } = shapes(), chest = root.getObjectByName('chest')!, arms = (['L', 'R'] as const).map((s) => root.getObjectByName(`arm_${s}`)!.getWorldPosition(new THREE.Vector3()));
    // Cut for a grown hero; on a small one it is smaller.
    const mid = arms[0].clone().lerp(arms[1], 0.5), size = arms[0].distanceTo(arms[1]) / 0.377, hang = new THREE.Vector3(mid.x, mid.y + 0.045 * size, mid.z), to = (v: THREE.Vector3) => v.clone().multiplyScalar(size).add(hang);
    this.tops = []; this.all = [];
    joints.forEach((col, c) => {
      let on: THREE.Object3D = chest;
      for (let r = 0; r < ROWS; r++) {
        const b = new THREE.Bone(), p = to(col[r]!);
        b.name = `cape_${COLUMNS[c]}${r}`;
        b.position.copy(on.worldToLocal(p.clone()));
        on.add(b);
        b.updateWorldMatrix(true, false);
        if (!r) this.tops.push(b);
        this.all.push(b);
        on = b;
      }
    });
    this.mesh = new THREE.SkinnedMesh(cloth, look);
    this.mesh.name = 'founder-cape';
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 2.4);
    // The cloth is every cape's, so what fits it to this hero is in how it is bound.
    this.mesh.bind(new THREE.Skeleton(this.all), new THREE.Matrix4().compose(hang, new THREE.Quaternion(), new THREE.Vector3(size, size, size)));
    root.add(this.mesh);
    this.cloak = new Cloak(root, { columns: COLUMNS.map((c) => Array.from({ length: ROWS }, (_, r) => `cape_${c}${r}`)), hems: joints.map((col) => col[ROWS]!.clone().sub(col[ROWS - 1]!).multiplyScalar(size).toArray() as [number, number, number]), stout: 1.12 });
    root.position.copy(was.p); root.quaternion.copy(was.q); root.scale.copy(was.s);
    was.on?.add(root);
  }

  /** Every joint at rest, before the world matrices are made. */
  rest() { for (const b of this.all) b.quaternion.identity(); }
  step(dt: number) { this.cloak.step(dt); }
  dispose() { this.mesh.skeleton.dispose(); this.mesh.removeFromParent(); for (const b of this.tops) b.removeFromParent(); }
}
