// steps.ts: what comes up where a hero has trodden, if they chose it (game/looks.ts STEPS): flowers that open, ice that shoots up, a ring of flame. A
// friend's look says theirs, so everybody sees it. It stands for a moment and goes back into the ground.
//
// A tuft is written once, when the foot comes down: where, when, how it is turned. The card grows it, lets it stand and takes it down from that. Each
// kind is one draw, made the first time somebody treads it, and all of them share one program.
import * as THREE from 'three';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import { Fn, attribute, clamp, cos, max, mix, positionGeometry, positionPrevious, sin, smoothstep, uniform, varying, vec3 } from 'three/tsl';
import { STEPS, type Step } from '../game/looks.ts';
import { coverMap } from '../render/coverMap.ts';
import { skyFrameRef } from '../render/mood.ts';
import { petalNight } from '../render/petalLight.ts';
import type { Float, Vec3 } from '../types/nodes.ts';

const MOST = 48, LIFE_S = 2.8, GROWS_S = 0.34;
/** How far either foot falls from the middle, metres. */
const FOOT_M = 0.15;
type P3 = readonly [number, number, number];
type Rgb = readonly [number, number, number];
const TAU = Math.PI * 2, rgb = (hex: string): Rgb => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
/** The same tuft at every visit. */
const dice = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

/** How a piece behaves: `wait` seconds after the foot; how much light of its own; `lift` metres a second it rises, or below nothing how it licks like a flame; how much of its colour is the tuft's own. */
interface Way { wait?: number; glow?: number; lift?: number; dye?: number }

class Tuft {
  private readonly at: number[] = [];
  private readonly n: number[] = [];
  private readonly c: number[] = [];
  private readonly root: number[] = [];
  private readonly way: number[] = [];
  /** One face, seen from both sides, that grows out of `root`. */
  face(points: readonly P3[], root: P3, colours: readonly Rgb[], { wait = 0, glow = 0, lift = 0, dye = 0 }: Way, up = 0.5) {
    const [a, b, c] = points as readonly [P3, P3, P3], u = b.map((v, i) => v - a[i]!), v = c.map((w, i) => w - a[i]!);
    let n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
    const k = (Math.hypot(...n) || 1) * (n[1]! < 0 ? -1 : 1);
    n = [n[0]! / k, n[1]! / k + up, n[2]! / k];
    const l = Math.hypot(...n) || 1;
    for (let i = 1; i < points.length - 1; i++) for (const j of [0, i, i + 1]) {
      this.at.push(...points[j]!); this.n.push(n[0]! / l, n[1]! / l, n[2]! / l); this.c.push(...(colours[j] ?? colours[0]!)); this.root.push(...root); this.way.push(wait, glow, lift, dye);
    }
  }
  /** A crystal, a thorn or a stem: `sides` faces from a foot `r` wide to a point `tall` up, leaning by (lx, lz). `waist`: how far up it is widest. */
  spike([x, y, z]: P3, r: number, tall: number, lx: number, lz: number, sides: number, low: Rgb, high: Rgb, way: Way, waist = 0) {
    const ring = (k: number, w: number) => Array.from({ length: sides }, (_, i): P3 => { const a = (i / sides) * TAU + x * 9; return [x + lx * k + Math.cos(a) * w, y + tall * k, z + lz * k + Math.sin(a) * w]; });
    const foot = ring(0, waist ? r * 0.6 : r), belt = waist ? ring(waist, r) : foot, tip: P3 = [x + lx, y + tall, z + lz], mid = low.map((v, i) => v + (high[i]! - v) * waist) as unknown as Rgb;
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      if (waist) this.face([foot[i]!, foot[j]!, belt[j]!, belt[i]!], [x, y, z], [low, low, mid, mid], way, 0);
      this.face([belt[i]!, belt[j]!, tip], [x, y, z], [mid, mid, high], way, 0.1);
    }
  }
  /** A flat blade on the ground from `a` to `b`, `w` wide in its middle. */
  streak(a: P3, b: P3, w: number, from: Rgb, to: Rgb, way: Way) {
    const dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1, sx = (-dz / l) * w, sz = (dx / l) * w, m: P3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    this.face([a, [m[0] + sx, m[1], m[2] + sz], b, [m[0] - sx, m[1], m[2] - sz]], a, [from, from, to, from], way, 1);
  }
  /** A round plate of `sides`, its middle at (x, y, z), its rim `drop` lower. */
  plate([x, y, z]: P3, r: number, drop: number, sides: number, mid: Rgb, rim: Rgb, root: P3, way: Way, ragged = 0) {
    const p = Array.from({ length: sides }, (_, i): P3 => { const a = (i / sides) * TAU, w = r * (1 - ragged * (i % 2)); return [x + Math.cos(a) * w, y - drop, z + Math.sin(a) * w]; });
    for (let i = 0; i < sides; i++) this.face([[x, y, z], p[i]!, p[(i + 1) % sides]!], root, [mid, rim, rim], way, 0.4);
  }
  /** A little eight-sided light. */
  spark([x, y, z]: P3, r: number, c: Rgb, way: Way, tall = 1) {
    const e: P3[] = [[x + r, y, z], [x, y, z + r], [x - r, y, z], [x, y, z - r]];
    for (const v of [r * tall, -r]) for (let i = 0; i < 4; i++) this.face([e[i]!, e[(i + 1) % 4]!, [x, y + v, z]], [x, y, z], [c, c, c], way);
  }
  /** A star of four long points and four short ones, standing, in two sheets across each other. */
  star([x, y, z]: P3, r: number, core: Rgb, tip: Rgb, way: Way, turn = 0) {
    for (const across of [turn, turn + TAU / 4]) {
      const p = Array.from({ length: 16 }, (_, i): P3 => { const a = (i / 16) * TAU, w = r * (i % 4 === 0 ? 1 : i % 4 === 2 ? 0.42 : 0.2); return [x + Math.sin(a) * w * Math.cos(across), y + Math.cos(a) * w, z + Math.sin(a) * w * Math.sin(across)]; });
      for (let i = 0; i < 16; i++) this.face([[x, y, z], p[i]!, p[(i + 1) % 16]!], [x, y, z], [core, tip, tip], way);
    }
  }
  done() {
    const g = new THREE.InstancedBufferGeometry();
    for (const [name, a, size] of [['position', this.at, 3], ['normal', this.n, 3], ['colour', this.c, 3], ['root', this.root, 3], ['way', this.way, 4]] as const) g.setAttribute(name, new THREE.Float32BufferAttribute(a, size));
    return g;
  }
}

const round = (n: number, r: () => number, near: number, far: number) => Array.from({ length: n }, (_, i): P3 => { const a = ((i + r() * 0.7) / n) * TAU, d = near + (far - near) * r(); return [Math.cos(a) * d, 0, Math.sin(a) * d]; });

/** What each is made of. About a pace across, no higher than a shin. */
const MADE: Readonly<Record<Step, (t: Tuft, r: () => number) => void>> = {
  flowers(t, r) {
    // Small, many and rounded: the camera stands right over them.
    const leaf = rgb('#3f8a3a'), tip = rgb('#8cc84e'), heart = rgb('#ffcf3a'), dark = rgb('#c87a18'), white = (k: number): Rgb => [k, k, k];
    for (const [i, p] of round(11, r, 0.04, 0.24).entries()) t.spike(p, 0.013, 0.11 + r() * 0.1, p[0] * 0.5, p[2] * 0.5, 3, leaf, tip, { wait: i * 0.012 });
    for (const [i, p] of round(9, r, 0.03, 0.23).entries()) {
      const tall = 0.1 + r() * 0.17, wait = 0.05 + i * 0.028, big = 0.042 + r() * 0.022, top: P3 = [p[0] * 1.25, tall, p[2] * 1.25], turn = r() * TAU, lean = 0.3 + r() * 0.4, way = r() * TAU;
      t.spike(p, 0.006, tall, p[0] * 0.25, p[2] * 0.25, 3, leaf, leaf, { wait });
      for (let k = 0; k < 5; k++) {
        const a = turn + (k / 5) * TAU, tone = 0.9 + r() * 0.1;
        // `d` out along the petal and `w` across it: a cup that nods to one side.
        const on = (d: number, w: number): P3 => { const x = (Math.cos(a) * d - Math.sin(a) * w) * big, z = (Math.sin(a) * d + Math.cos(a) * w) * big; return [top[0] + x, tall + big * (0.34 * d * d - w * w * 0.5) + (x * Math.cos(way) + z * Math.sin(way)) * lean, top[2] + z]; };
        const rim = white(tone), mid = white(0.62 * tone), low = white(0.3);
        t.face([on(0.06, 0), on(0.5, -0.36), on(0.82, -0.46), on(1.02, -0.24), on(0.96, 0), on(1.02, 0.24), on(0.82, 0.46), on(0.5, 0.36)], [p[0], 0, p[2]], [low, mid, rim, rim, mid, rim, rim, mid], { wait, dye: 1 }, 1);
      }
      t.plate([top[0], tall + big * 0.2, top[2]], big * 0.25, big * 0.14, 6, heart, dark, [p[0], 0, p[2]], { wait });
    }
  },
  frost(t, r) {
    const deep = rgb('#4f9fe0'), pale = rgb('#eafaff');
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU, d = 0.3 + r() * 0.08; t.streak([0, 0.012, 0], [Math.cos(a) * d, 0.012, Math.sin(a) * d], 0.028, pale, deep, { glow: 0.25 }); }
    for (const [i, p] of round(8, r, 0.03, 0.2).entries()) { const tall = (0.36 - Math.hypot(p[0], p[2]) * 1.1) * (0.7 + r() * 0.5); t.spike(p, 0.034, tall, p[0] * 0.8, p[2] * 0.8, 5, deep, pale, { wait: 0.02 + i * 0.018, glow: 0.35 }, 0.55); }
  },
  embers(t, r) {
    const ash = rgb('#2a2220'), hot = rgb('#ff3d08'), core = rgb('#ff8a1e');
    t.plate([0, 0.01, 0], 0.27, 0.006, 11, ash, ash, [0, 0, 0], {}, 0.14);
    for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU + r(), d = 0.17 + r() * 0.1; t.streak([0, 0.02, 0], [Math.cos(a) * d, 0.02, Math.sin(a) * d], 0.02, core, hot, { glow: 1.6 }); }
    for (const [i, p] of round(9, r, 0.02, 0.22).entries()) t.spark([p[0], 0.05, p[2]], 0.012 + r() * 0.012, i % 2 ? hot : core, { wait: r() * 0.6, glow: 2.2, lift: 0.16 + r() * 0.24 });
  },
  flames(t, r) {
    const low = rgb('#e82a04'), high = rgb('#ff9a1c');
    for (const [i, p] of round(9, r, 0.08, 0.2).entries()) t.spike(p, 0.042, 0.17 + r() * 0.17, -p[0] * 0.35, -p[2] * 0.35, 4, low, high, { wait: i * 0.02, glow: 0.8, lift: -1 }, 0.25);
    t.plate([0, 0.012, 0], 0.22, 0.004, 10, high, low, [0, 0, 0], { glow: 0.5 }, 0.12);
  },
  crystals(t, r) {
    const deep = rgb('#4a16a8'), pale = rgb('#b878ff');
    for (const [i, p] of round(7, r, 0.0, 0.17).entries()) t.spike(p, 0.045 + r() * 0.02, 0.14 + r() * 0.24, p[0] * 1.1, p[2] * 1.1, 6, deep, pale, { wait: i * 0.03, glow: 0.7 }, 0.72);
    for (const p of round(6, r, 0.16, 0.28)) t.spike(p, 0.02, 0.06, p[0] * 0.2, p[2] * 0.2, 4, deep, pale, { wait: 0.12 + r() * 0.1, glow: 0.7 }, 0.6);
  },
  mushrooms(t, r) {
    const stem = rgb('#efe2c4'), cap = rgb('#d8412f'), rim = rgb('#a82420'), dot = rgb('#fff3e2'), moss = rgb('#5f9a3c');
    for (const p of round(10, r, 0.02, 0.26)) t.spike(p, 0.03, 0.05 + r() * 0.04, 0, 0, 4, moss, rgb('#9ccf58'), { wait: r() * 0.05 });
    for (const [i, p] of round(5, r, 0.05, 0.19).entries()) {
      const tall = 0.09 + r() * 0.13, wide = 0.05 + tall * 0.24, wait = 0.05 + i * 0.06, x = p[0] * 1.15, z = p[2] * 1.15;
      t.spike(p, 0.022, tall * 1.2, x - p[0], z - p[2], 5, stem, stem, { wait });
      t.plate([x, tall + wide * 0.62, z], wide, wide * 0.62, 8, cap, rim, p, { wait, glow: 0.12 });
      for (let k = 0; k < 4; k++) { const a = k * 1.7 + i; t.plate([x + Math.cos(a) * wide * 0.5, tall + wide * 0.36, z + Math.sin(a) * wide * 0.5], wide * 0.17, 0, 5, dot, dot, p, { wait, glow: 0.15 }); }
    }
  },
  webs(t, r) {
    const silk = rgb('#f2f6ff'), dew = rgb('#a8e8ff'), arms = Array.from({ length: 8 }, (_, i) => (i / 8) * TAU + r() * 0.2), out = arms.map(() => 0.29 + r() * 0.08);
    const at = (i: number, k: number): P3 => { const a = arms[i % 8]!, d = out[i % 8]! * k; return [Math.cos(a) * d, 0.02 + k * 0.035, Math.sin(a) * d]; };
    for (let i = 0; i < 8; i++) {
      t.streak([0, 0.02, 0], at(i, 1), 0.01, silk, silk, { glow: 0.3 });
      for (const [n, k] of [0.35, 0.62, 0.9].entries()) t.streak(at(i, k), at(i + 1, k), 0.009, silk, silk, { wait: 0.06 + n * 0.07, glow: 0.3 });
      if (i % 2) t.spark(at(i, 0.62), 0.012, dew, { wait: 0.2, glow: 1.1 });
    }
  },
  wisps(t, r) {
    const bone = rgb('#e6dcc2'), old = rgb('#a89a7c'), soul = rgb('#5ff0c8');
    for (let i = 0; i < 5; i++) { // a hand comes up, and takes hold of nothing
      const a = -0.9 + i * 0.45, x = Math.sin(a) * 0.1, z = Math.cos(a) * 0.05 - 0.02, tall = [0.12, 0.19, 0.21, 0.19, 0.14][i]!;
      t.spike([x, 0, z], 0.018, tall, x * 0.55, 0.05, 4, old, bone, { wait: i * 0.03 }, 0.5);
    }
    for (const p of round(5, r, 0.12, 0.26)) t.spark([p[0], 0.06, p[2]], 0.02 + r() * 0.012, soul, { wait: 0.1 + r() * 0.5, glow: 1.7, lift: 0.12 + r() * 0.14 }, 2.6);
  },
  dusk(t, r) {
    const night = rgb('#1c1440'), edge = rgb('#5a3fb4'), star = rgb('#cfd4ff');
    t.plate([0, 0.012, -0.05], 0.14, 0.004, 9, night, edge, [0, 0, 0], { glow: 0.25 }, 0.1); // a wolf's print, and a night's sky in it
    for (let i = 0; i < 4; i++) { const a = -0.75 + i * 0.5; t.plate([Math.sin(a) * 0.2, 0.012, Math.cos(a) * 0.2 - 0.02], 0.055, 0.004, 7, night, edge, [0, 0, 0], { wait: 0.05 + i * 0.03, glow: 0.25 }); }
    for (const p of round(10, r, 0.02, 0.26)) t.spark([p[0], 0.04, p[2]], 0.009 + r() * 0.012, star, { wait: r() * 0.5, glow: 1.6, lift: 0.08 + r() * 0.2 });
  },
  stars(t, r) {
    const gold = rgb('#ffb52e'), white = rgb('#fff6dc'), blue = rgb('#7fb4ff'), night = rgb('#2a2f7a');
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU, d = i % 2 ? 0.17 : 0.31; t.streak([0, 0.014, 0], [Math.cos(a) * d, 0.014, Math.sin(a) * d], i % 2 ? 0.018 : 0.026, i % 2 ? blue : white, i % 2 ? night : rgb('#3f63d8'), { glow: 0.3 }); } // one has fallen there
    for (const [i, p] of round(6, r, 0.05, 0.25).entries()) t.star([p[0], 0.1 + r() * 0.12, p[2]], 0.05 + r() * 0.05, white, i % 3 ? gold : blue, { wait: 0.04 + i * 0.05, glow: 1.5, lift: 0.05 + r() * 0.12 }, r() * TAU);
    for (const p of round(7, r, 0.02, 0.28)) t.spark([p[0], 0.05, p[2]], 0.009 + r() * 0.008, gold, { wait: r() * 0.5, glow: 1.9, lift: 0.12 + r() * 0.24 });
  },
  lava(t, r) {
    const crust = rgb('#2b1a18'), hot = rgb('#d82a04'), core = rgb('#ff8c1a');
    t.plate([0, 0.012, 0], 0.27, 0.006, 12, core, hot, [0, 0, 0], { glow: 0.7 }, 0.1);
    for (const [i, p] of round(7, r, 0.13, 0.25).entries()) { const s = 0.05 + r() * 0.035; t.plate([p[0], 0.045 + r() * 0.02, p[2]], s, 0.04, 5, crust, crust, p, { wait: 0.03 + i * 0.02 }, 0.2); }
    for (const p of round(4, r, 0.02, 0.14)) t.spark([p[0], 0.03, p[2]], 0.022, core, { wait: 0.1 + r() * 0.7, glow: 1.8, lift: 0.09 });
  },
};

/** The flowers' colours: a meadow's, and no two steps alike. */
const HUES = ['#ff5f8f', '#ffffff', '#ffd23e', '#a56bff', '#ff8a3c', '#5fb8ff'].map(rgb);

export class Steps {
  readonly group = new THREE.Group();
  private readonly drawn = new Map<number, { mesh: THREE.Mesh<THREE.InstancedBufferGeometry, MeshBasicNodeMaterial>; born: THREE.InstancedBufferAttribute; set: THREE.InstancedBufferAttribute; tint: THREE.InstancedBufferAttribute; next: number; until: number }>();
  private readonly now = uniform(0);
  private readonly before = uniform(0);
  private readonly key = uniform(new THREE.Color());
  private readonly sky = uniform(new THREE.Color());
  private readonly from = uniform(new THREE.Vector3(0, 1, 0));
  private readonly material: MeshBasicNodeMaterial;
  private readonly random: () => number;
  private trodden = 0;
  /** Hears of each step: what came up, the how manieth, and where. */
  hear: ((step: Step, n: number, at: P3) => void) | null = null;

  constructor(random: () => number = Math.random) {
    this.random = random;
    this.group.name = 'scatter-steps';
    this.material = this.made();
  }

  private made() {
    const born = attribute<'vec4'>('born', 'vec4'), set = attribute<'vec2'>('turn', 'vec2'), way = attribute<'vec4'>('way', 'vec4'), root = attribute<'vec3'>('root', 'vec3') as Vec3;
    const turned = (v: Vec3) => { const c = cos(set.x), s = sin(set.x); return vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s))) as Vec3; };
    const where = (t: Node<'float'>): Vec3 => {
      const age = max((t as Float).sub(born.w), 0).toVar(), own = max(age.sub(way.x), 0).toVar(), k = clamp(own.div(GROWS_S), 0, 1).sub(1).toVar();
      // It shoots up, a little too far, and settles; and at its end it goes back the way it came.
      const grown = k.mul(k).mul(k.mul(2.9).add(1.9)).add(1), goes = smoothstep(LIFE_S, LIFE_S - 0.75, age), licks = max(way.z.negate(), 0), rises = max(way.z, 0);
      const sway = sin(age.mul(11).add(root.x.mul(40)).add(root.z.mul(23))), off = positionGeometry.sub(root).mul(grown.mul(goes));
      const tall = off.y.mul(sway.mul(0.22).add(1).mul(licks).add(licks.oneMinus()));
      const local = root.add(vec3(off.x.add(sway.mul(tall).mul(0.24).mul(licks)), tall.add(rises.mul(own)), off.z)).add(vec3(sin(own.mul(3.4).add(root.z.mul(50))), 0, cos(own.mul(2.9).add(root.x.mul(50)))).mul(rises.mul(own).mul(0.16)));
      return born.xyz.add(turned(local as Vec3).mul(set.y)) as Vec3;
    };
    const m = new MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    m.positionNode = Fn(() => { positionPrevious.assign(where(this.before)); return where(this.now); })();
    const paint = attribute<'vec3'>('colour', 'vec3'), colour = mix(paint, attribute<'vec3'>('tint', 'vec3').mul(paint), way.w) as Vec3, n = turned(attribute<'vec3'>('normal', 'vec3') as Vec3);
    const lit = this.key.mul(max(n.dot(this.from).mul(0.62).add(0.38), 0)).add(this.sky.mul(n.y.mul(0.3).add(0.7)));
    m.colorNode = varying(colour.mul(lit).add(colour.mul(way.y.add(way.w.mul(petalNight).mul(0.7)))));
    m.name = 'steps';
    return m;
  }

  private kind(n: number) {
    let d = this.drawn.get(n);
    if (!d) {
      const tuft = new Tuft(), id = STEPS[n - 1]!.id;
      MADE[id](tuft, dice(n * 7919));
      const g = tuft.done(), born = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4), set = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 2), 2), tint = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 3), 3);
      for (let i = 0; i < MOST; i++) born.setW(i, -99);
      g.setAttribute('born', born); g.setAttribute('turn', set); g.setAttribute('tint', tint);
      g.instanceCount = MOST;
      const mesh = new THREE.Mesh(g, this.material);
      mesh.name = `step-${id}`; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.visible = false;
      this.group.add(mesh);
      this.drawn.set(n, d = { mesh, born, set, tint, next: 0, until: -1 });
    }
    return d;
  }

  /** A foot comes down at (x, y, z), going (vx, vz); `right`: which one. `n` is what that hero chose, 0 for nothing. */
  tread(n: number, x: number, y: number, z: number, vx: number, vz: number, right: boolean) {
    const what = STEPS[n - 1];
    if (!what) return;
    this.hear?.(what.id, this.trodden++, [x, y, z]);
    const d = this.kind(n), i = d.next, R = this.random, v = Math.hypot(vx, vz) || 1, side = right ? FOOT_M : -FOOT_M, hue = HUES[Math.floor(R() * HUES.length)]!;
    d.next = (i + 1) % MOST;
    d.born.setXYZW(i, x - (vz / v) * side, y, z + (vx / v) * side, this.now.value);
    // A print and a hand point the way the hero goes; the rest lies as it likes.
    d.set.setXY(i, Math.atan2(vx, vz) + (n === 8 || n === 9 ? 0 : R() * TAU), (0.95 + R() * 0.35) * (1 + Math.min(0.7, coverMap.tall(x, z)))); // it has to be seen over the grass
    d.tint.setXYZ(i, ...hue);
    for (const a of [d.born, d.set, d.tint]) { a.addUpdateRange(i * a.itemSize, a.itemSize); a.needsUpdate = true; }
    d.until = this.now.value + LIFE_S;
    d.mesh.visible = true;
  }

  step(dt: number) {
    this.before.value = this.now.value;
    this.now.value += dt;
    let any = false;
    for (const d of this.drawn.values()) any = (d.mesh.visible = this.now.value < d.until) || any;
    if (!any) return;
    const f = skyFrameRef.current;
    this.from.value.fromArray(f.keyDir);
    this.key.value.copy(f.keyColor).multiplyScalar(f.keyIntensity / Math.PI);
    this.sky.value.copy(f.hemiSky).multiplyScalar(f.hemiIntensity / Math.PI);
  }

  /** What stands in somebody's steps now. */
  shown() { return [...this.drawn].filter(([, d]) => d.mesh.visible).map(([n]) => STEPS[n - 1]!.id); }

  /** So that their program is built before the first foot falls. */
  warm(n: number) { if (STEPS[n - 1]) this.kind(n).mesh.visible = true; }

  dispose() { for (const { mesh } of this.drawn.values()) mesh.geometry.dispose(); this.material.dispose(); }
}
