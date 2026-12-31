// body.ts: a body that moves. It plays the clips of motion/pack.ts on a loaded model's bones, all by its own clock: hold one
// fighter by giving it no time and it holds alone. From one clip to the next there is no cross-fade, which would average two poses
// into neither: the new clip has the body at once, and what is left of the old pose, with the speed it had, dies away on
// top (inertialisation), so a blow keeps its snap and an arm never stops dead. Over that: a second clip on the upper body alone
// (a guard held while walking), a struck body's jolt, and a flinch laid on whatever plays. Allocates nothing once it runs.
import type { Object3D } from 'three';
import { clasps, type Clip, type Motion } from './pack.ts';

/** The share of an upper clip each joint takes; the legs and hips keep walking. */
const UPPER: Readonly<Record<string, number>> = {
  spine: 0.55, chest: 1, neck: 1, head: 1, jaw: 1, clav_L: 1, clav_R: 1, arm_L: 1, arm_R: 1, fore_L: 1, fore_R: 1, hand_L: 1, hand_R: 1,
};
const GOES = /^(spine|chest|clav|arm|fore|hand)/;
/** How much of a jolt each joint of the back gives. */
const GIVE: Readonly<Record<string, number>> = { spine: 0.5, chest: 0.85, neck: 0.5, head: 0.9 };
const GAITS = ['trot', 'stroll', 'sprint', 'walk', 'walkF', 'walkB', 'walkL', 'walkR', 'run', 'runF', 'runB', 'runL', 'runR'] as const;

export interface Play {
  /** Where in the clip to begin, ms. */
  at?: number;
  /** How long the old pose takes to die away, ms. */
  blend?: number;
  /** The clip's pace: 1 is as recorded. */
  rate?: number;
  /** A living body (motion/life.ts) holds the clip's last pose till the next is played. */
  stays?: boolean;
}
export interface Loop { clip: Clip; weight: number; want: number }

export class BodyMotion {
  /** The clip that has the body, or null while it stands and walks. */
  clip: Clip | null = null;
  /** How far through it, ms. */
  ms = 0;
  rate = 1;
  readonly motion: Motion;
  protected readonly J: number;
  protected readonly bones: (Object3D | undefined)[];
  private readonly hips: Object3D | undefined;
  /** The loop it stands in. */
  protected rest: Clip;
  protected readonly pose: Float32Array;
  private readonly over: Float32Array;
  private readonly shown: Float32Array;
  private readonly last: Float32Array;
  /** What is left of the old pose: a turn (a vector) and its speed for each joint, then the hips' place and its. */
  private readonly off: Float32Array;
  private readonly offV: Float32Array;
  private half = 0.03;
  private live = false;
  private began = false;
  protected readonly loops: Loop[] = [];
  /** Its own way to stand or go, where its kind has more than one (begin). */
  private readonly own = new Map<string, Clip>();
  /** Whether it has a gait for each way it can go, and not only ahead. */
  private readonly sides: boolean;
  /** How much longer its stride is than the clips', for one that goes faster than anyone was ever recorded. */
  protected stretch = 1;
  /** How far through a stride it is: the left foot lands at 0. */
  protected phase = 0;
  protected idleMs = 0;
  protected upper: Clip | null = null;
  protected upperMs = 0;
  private upperW = 0;
  private upperWant = 0;
  private readonly mask: Float32Array;
  private readonly give: Float32Array;
  private readonly bend = new Float32Array(4); // the jolt's lean about x and z, and their speeds
  private felt: Clip | null = null;
  private feltMs = 0;
  private feltGain = 1;

  /** `rest` is the loop it stands in. */
  constructor(root: Object3D, motion: Motion, rest = motion.clips.has('ready') ? 'ready' : 'idle') {
    this.motion = motion;
    const J = this.J = motion.joints.length;
    this.bones = motion.joints.map((n) => root.getObjectByName(n));
    this.hips = root.getObjectByName('hips');
    this.rest = motion.clips.get(rest)!;
    this.pose = new Float32Array(J * 4 + 3);
    this.over = new Float32Array(J * 4 + 3);
    this.shown = new Float32Array(J * 4 + 3);
    this.last = new Float32Array(J * 4 + 3);
    this.off = new Float32Array(J * 3 + 3);
    this.offV = new Float32Array(J * 3 + 3);
    // What goes on four legs, and has hocks, has two of them on its chest, where a person's arms are: only its neck and head are free of its gait.
    const four = motion.joints.includes('hock_L');
    this.mask = Float32Array.from(motion.joints, (n) => (four && GOES.test(n) ? 0 : UPPER[n] ?? 0));
    this.give = Float32Array.from(motion.joints, (n) => GIVE[n] ?? 0);
    for (const g of GAITS) { const clip = motion.clips.get(g); if (clip) this.loops.push({ clip, weight: 0, want: 0 }); }
    this.sides = this.loops.some((l) => l.clip.name === 'walkL' || l.clip.name === 'runL');
  }

  /** Begin `u` of the way through its breath and its stride, 0 to 1. Of the ways its kind has to stand and to go (idle, idle2, walk2 and
   *  so on) it takes the `way`th, round and round. */
  begin(u: number, way = 0): void {
    const { clips } = this.motion;
    let ways = 1;
    while (clips.has(`idle${ways + 1}`)) ways += 1;
    const mine = way % ways;
    if (mine) for (const name of ['idle', ...GAITS]) {
      const clip = clips.get(`${name}${mine + 1}`);
      if (clip) this.own.set(name, Object.create(clip, { name: { value: name } }) as Clip); // it is known by what it is for
    }
    for (const l of this.loops) l.clip = this.own.get(l.clip.name) ?? l.clip;
    this.rest = this.own.get(this.rest.name) ?? this.rest;
    this.idleMs = u * this.rest.ms;
    this.phase = u;
  }

  has(name: string): boolean { return this.motion.clips.has(name); }

  /** Has the clip run out? A loop never does. */
  get done(): boolean { return !this.clip || (!this.clip.loop && this.ms >= this.clip.ms); }

  /** Give the body to `name`, or with null back to standing and walking. */
  play(name: string | null, { at = 0, blend = 120, rate = 1 }: Play = {}): void {
    const clip = name === null ? null : this.motion.clips.get(name);
    if (clip === undefined) return;
    this.clip = clip;
    this.ms = at;
    this.rate = rate;
    this.half = Math.max(0.001, blend / 1000 / 4.5);
    this.began = true;
  }

  /** Stand in another loop from now on. */
  stand(name: string): void {
    const clip = this.own.get(name) ?? this.motion.clips.get(name);
    if (!clip || clip === this.rest) return;
    this.rest = clip;
    if (!this.clip && this.live) { this.half = 0.05; this.began = true; }
  }

  /** Lay `name` on the upper body, from `at` ms into it, while the legs do as they will; null takes it off. `whole`: it has it at once, as a clip has the body. */
  wear(name: string | null, whole = false, at = 0): void {
    const clip = name === null ? null : this.motion.clips.get(name) ?? null;
    if (clip && clip !== this.upper) { this.upper = clip; this.upperMs = at; if (whole || this.upperW > 0.01) { if (!this.began) this.half = 0.03; this.began = true; } }
    if (clip && whole) this.upperW = 1;
    this.upperWant = clip ? 1 : 0;
  }

  /** What the upper body wears now. */
  get worn(): string | null { return this.upperWant ? this.upper?.name ?? null : null; }

  /** The body feels a blow going (x, z) in its own space: its back gives that way and springs home. force 1 to 5. */
  jolt(x: number, z: number, force: number): void {
    const n = Math.hypot(x, z) || 1, v = 2.2 + force * 2.4;
    this.bend[2] += (z / n) * v; // pushed ahead it nods
    this.bend[3] -= (x / n) * v;
  }

  /** Lay the flinch `name` over whatever plays. */
  flinch(name: string, gain = 1): void {
    const clip = this.motion.clips.get(name);
    if (clip) { this.felt = clip; this.feltMs = 0; this.feltGain = gain; }
  }

  /** Seconds of this step in which the old pose goes, where that is more than the body's own time: one who is stopped by a blow is already where the blow has them. */
  sheds = 0;

  /**
   * Advance by `dt` seconds of the body's own time and pose its bones. (ahead, left) is how fast it goes over the ground in its own
   * space, m/s, for its gait while no clip has it.
   */
  step(dt: number, ahead = 0, left = 0): void {
    const { J, pose, shown, last, off, offV } = this, n = J * 4 + 3;
    if (this.clip) this.ms = this.along(this.clip, this.ms + dt * 1000 * this.rate);
    this.walk(dt, ahead, left);
    this.sampleAll(dt);

    if (!this.live) { shown.set(pose); last.set(pose); this.live = true; this.began = false; }
    if (this.began) { this.began = false; this.carry(dt); }
    // What is left of the old pose dies away by a spring that only just does not swing past.
    const goes = Math.max(dt, this.sheds), y = 1.3862943611 / this.half, e = Math.exp(-y * goes);
    this.sheds = 0;
    let still = true;
    for (let i = 0; i < off.length; i++) {
      const j1 = offV[i] + off[i] * y;
      const o = off[i] = e * (off[i] + j1 * goes);
      offV[i] = e * (offV[i] - j1 * y * goes);
      if (o > 1e-4 || o < -1e-4) still = false;
    }
    if (still) { off.fill(0); offV.fill(0); }
    if (dt > 0) last.set(shown);
    shown.set(pose);
    if (!still) {
      for (let j = 0; j < J; j++) lead(shown, j * 4, off[j * 3], off[j * 3 + 1], off[j * 3 + 2]);
      for (let c = 0; c < 3; c++) shown[n - 3 + c] += off[J * 3 + c];
    }
    this.feel(dt);
    this.finish(shown, dt);
    for (let j = 0; j < J; j++) { const b = this.bones[j]; if (b) b.quaternion.set(shown[j * 4], shown[j * 4 + 1], shown[j * 4 + 2], shown[j * 4 + 3]); }
    this.hips?.position.set(shown[n - 3], shown[n - 2], shown[n - 1]);
  }

  /** Are both fists on the weapon in the pose the clips give now? */
  protected get clasped(): boolean {
    if (this.upper && this.upperWant) return clasps(this.upper, this.upperMs);
    if (this.clip) return clasps(this.clip, this.ms);
    let going = 0, two = true;
    for (const l of this.loops) { going += l.weight; if (l.weight > 0.05 && !l.clip.two) two = false; }
    return going > 0.5 ? two : two && clasps(this.rest, this.idleMs);
  }

  /** The last word on the pose before the bones take it (motion/life.ts). */
  protected finish(_shown: Float32Array, _dt: number): void { /* as it stands */ }

  private along(clip: Clip, ms: number): number {
    return clip.loop ? ((ms % clip.ms) + clip.ms) % clip.ms : Math.min(clip.ms, ms);
  }

  /** One stride's phase for all its gaits, each weighed by what the ground speed asks for. */
  private walk(dt: number, ahead: number, left: number): void {
    this.idleMs = this.along(this.rest, this.idleMs + dt * 1000);
    if (!this.loops.length) return;
    const v = Math.hypot(ahead, left), k = 1 - Math.exp(-dt * 11);
    this.gaits(v, ahead, left);
    let stride = 0, total = 0;
    for (const l of this.loops) {
      l.weight += (l.want - l.weight) * k;
      if (l.weight < 1e-3 && l.want === 0) l.weight = 0;
      stride += l.weight * l.clip.mps * (l.clip.ms / 1000);
      total += l.weight;
    }
    // One turn of the phase covers one stride, so a sole that is down holds its place.
    // What has no stride of its own for going backward takes the one it has the other way.
    if (total > 0.01) {
      const on = Math.min(3.4 * dt, (v * dt) / Math.max(0.2, (stride / total) * this.stretch));
      this.phase = (this.phase + (ahead < -Math.abs(left) && !this.sides ? 1 - (on % 1) : on)) % 1;
    }
  }

  /** How much of each gait it wants at `v` m/s, going (ahead, left). */
  protected gaits(v: number, ahead: number, left: number): void {
    const { sides } = this;
    let walk = 0, trot = 0, run = 0;
    for (const l of this.loops) { if (l.clip.name === 'trot') trot = l.clip.mps; if (l.clip.name === 'walk' || l.clip.name === 'walkF') walk = l.clip.mps; if (l.clip.name === 'run' || l.clip.name === 'runF') run = l.clip.mps; }
    if (!walk) walk = run * 0.4;
    const going = v > 0.12 ? Math.min(1, v / (walk * 0.6 || 1)) : 0;
    // What has four legs changes its gait at a speed, and between two of them is in neither for long.
    const trotting = trot ? ramp(v, walk * 0.7 + trot * 0.3, walk * 0.4 + trot * 0.6) : 0;
    const running = run <= walk ? 0 : trot ? ramp(v, trot * 0.75 + run * 0.25, trot * 0.55 + run * 0.45) : ramp(v, walk * 1.25, walk * 1.25 + Math.max(0.2 * walk, (run - walk * 1.25) * 0.6));
    const f = v > 0 ? Math.max(0, ahead / v) : 0, b = v > 0 ? Math.max(0, -ahead / v) : 0, L = v > 0 ? Math.max(0, left / v) : 0, R = v > 0 ? Math.max(0, -left / v) : 0, all = f + b + L + R || 1;
    for (const l of this.loops) {
      const name = l.clip.name, fast = name.startsWith('run'), way = name.slice(fast ? 3 : 4);
      const share = !sides || name === 'trot' ? 1 : way === 'F' || way === '' ? f / all : way === 'B' ? b / all : way === 'L' ? L / all : R / all;
      l.want = going * share * (fast ? running : (run ? 1 - running : 1) * (name === 'trot' ? trotting : 1 - trotting));
    }
  }

  /** The pose the clips give now, before anything is laid on it. */
  private sampleAll(dt: number): void {
    const { pose, over, J } = this;
    if (this.clip) read(this.clip, this.ms, pose, J);
    else {
      read(this.rest, this.idleMs, pose, J);
      // Mixed in one by one, each by its share of what is in so far.
      let sum = 1;
      for (const l of this.loops) sum -= l.weight;
      sum = Math.max(0, sum);
      for (const l of this.loops) if (l.weight > 0) {
        read(l.clip, this.phase * l.clip.ms, over, J);
        sum += l.weight;
        mix(pose, over, l.weight / sum, J, null);
      }
    }
    this.upperW += (this.upperWant - this.upperW) * (1 - Math.exp(-dt * 16));
    if (!this.upper) return;
    if (this.upperW < 1e-3 && !this.upperWant) { this.upper = null; return; }
    this.upperMs = this.along(this.upper, this.upperMs + dt * 1000);
    read(this.upper, this.upperMs, over, J);
    mix(pose, over, this.upperW, J, this.mask);
    this.worked(pose, over, this.upperW);
  }

  /** `over`, the upper clip's own pose, has been laid on `pose` by `w` (motion/life.ts). */
  protected worked(_pose: Float32Array, _over: Float32Array, _w: number): void { /* as it lies */ }

  /** A new clip has the body: keep the difference to what was shown, and the speed it was going at. */
  private carry(dt: number): void {
    const { J, pose, shown, last, off, offV } = this, n = J * 4 + 3, h = Math.max(dt, 1 / 240);
    for (let j = 0; j < J; j++) {
      const i = j * 4, o = j * 3;
      apart(shown, i, pose, i);
      off[o] = _v[0]; off[o + 1] = _v[1]; off[o + 2] = _v[2];
      apart(shown, i, last, i);
      // A limb at full speed carries on a little; more than that throws the new clip's first frames away.
      for (let c = 0; c < 3; c++) offV[o + c] = Math.max(-14, Math.min(14, (_v[c] / h) * 0.6));
    }
    for (let c = 0; c < 3; c++) {
      off[J * 3 + c] = shown[n - 3 + c] - pose[n - 3 + c];
      offV[J * 3 + c] = Math.max(-2, Math.min(2, ((shown[n - 3 + c] - last[n - 3 + c]) / h) * 0.6));
    }
  }

  /** The jolt and the flinch, on what is shown. */
  private feel(dt: number): void {
    const { J, shown, bend, over } = this;
    if (bend[0] || bend[1] || bend[2] || bend[3]) {
      // A stiff spring: there in 50 ms, home in 300.
      const h = Math.min(dt, 1 / 30);
      for (let a = 0; a < 2; a++) { bend[a + 2] += (-260 * bend[a] - 19 * bend[a + 2]) * h; bend[a] += bend[a + 2] * h; }
      if (Math.abs(bend[0]) + Math.abs(bend[1]) + Math.abs(bend[2]) * 0.05 + Math.abs(bend[3]) * 0.05 < 1e-3) bend.fill(0);
      for (let j = 0; j < J; j++) if (this.give[j]) lead(shown, j * 4, bend[0] * this.give[j], 0, bend[1] * this.give[j]);
    }
    const f = this.felt;
    if (!f) return;
    this.feltMs += dt * 1000;
    if (this.feltMs >= f.ms) { this.felt = null; return; }
    read(f, this.feltMs, over, J);
    const g = this.feltGain;
    for (let j = 0; j < J; j++) {
      apart(over, j * 4, f.turns, j * 4);
      lead(shown, j * 4, _v[0] * g, _v[1] * g, _v[2] * g);
    }
  }
}

const _v = new Float32Array(3);

/** How far `v` is on the way between two values, 0 to 1. */
export function ramp(v: number, from: number, to: number): number { return Math.min(1, Math.max(0, (v - from) / (to - from))); }

/** A clip's pose at `ms`, into `out`: J turns, then the hips' place. */
function read(clip: Clip, ms: number, out: Float32Array, J: number): void {
  const f = Math.max(0, Math.min(clip.frames - 1, (ms / 1000) * clip.fps)), a = Math.min(clip.frames - 2, f | 0), u = f - a, { turns, place } = clip;
  for (let i = 0, p = a * J * 4, q = p + J * 4; i < J * 4; i += 4, p += 4, q += 4) {
    const s = turns[p] * turns[q] + turns[p + 1] * turns[q + 1] + turns[p + 2] * turns[q + 2] + turns[p + 3] * turns[q + 3] < 0 ? -u : u, r = 1 - u;
    const x = turns[p] * r + turns[q] * s, y = turns[p + 1] * r + turns[q + 1] * s, z = turns[p + 2] * r + turns[q + 2] * s, w = turns[p + 3] * r + turns[q + 3] * s;
    const k = 1 / Math.sqrt(x * x + y * y + z * z + w * w);
    out[i] = x * k; out[i + 1] = y * k; out[i + 2] = z * k; out[i + 3] = w * k;
  }
  for (let c = 0; c < 3; c++) out[J * 4 + c] = place[a * 3 + c] * (1 - u) + place[a * 3 + 3 + c] * u;
}

/** Move pose `a` toward `b` by `u`, or by u times each joint's share; a masked mix leaves the hips' place. */
function mix(a: Float32Array, b: Float32Array, u: number, J: number, share: Float32Array | null): void {
  for (let j = 0; j < J; j++) {
    const t = share ? u * share[j] : u, i = j * 4;
    if (!t) continue;
    const s = a[i] * b[i] + a[i + 1] * b[i + 1] + a[i + 2] * b[i + 2] + a[i + 3] * b[i + 3] < 0 ? -t : t, r = 1 - t;
    const x = a[i] * r + b[i] * s, y = a[i + 1] * r + b[i + 1] * s, z = a[i + 2] * r + b[i + 2] * s, w = a[i + 3] * r + b[i + 3] * s;
    const k = 1 / Math.sqrt(x * x + y * y + z * z + w * w);
    a[i] = x * k; a[i + 1] = y * k; a[i + 2] = z * k; a[i + 3] = w * k;
  }
  if (!share) for (let c = J * 4; c < J * 4 + 3; c++) a[c] += (b[c] - a[c]) * u;
}

/** The turn from b[j] to a[i] (a = turn * b), as a vector: its axis by its angle. */
function apart(a: Float32Array, i: number, b: Float32Array, j: number): void {
  const ax = a[i], ay = a[i + 1], az = a[i + 2], aw = a[i + 3], bx = -b[j], by = -b[j + 1], bz = -b[j + 2], bw = b[j + 3];
  let x = aw * bx + ax * bw + ay * bz - az * by, y = aw * by - ax * bz + ay * bw + az * bx, z = aw * bz + ax * by - ay * bx + az * bw, w = aw * bw - ax * bx - ay * by - az * bz;
  if (w < 0) { x = -x; y = -y; z = -z; w = -w; }
  const s = Math.sqrt(x * x + y * y + z * z), k = s < 1e-6 ? 2 : (2 * Math.atan2(s, w)) / s;
  _v[0] = x * k; _v[1] = y * k; _v[2] = z * k;
}

/** Turn q[i] further by the vector (x, y, z), about its parent's axes. */
export function lead(q: Float32Array, i: number, x: number, y: number, z: number): void {
  const a = Math.sqrt(x * x + y * y + z * z);
  if (a < 1e-6) return;
  const s = Math.sin(a / 2) / a, tx = x * s, ty = y * s, tz = z * s, tw = Math.cos(a / 2), bx = q[i], by = q[i + 1], bz = q[i + 2], bw = q[i + 3];
  q[i] = tw * bx + tx * bw + ty * bz - tz * by;
  q[i + 1] = tw * by - tx * bz + ty * bw + tz * bx;
  q[i + 2] = tw * bz + tx * by - ty * bx + tz * bw;
  q[i + 3] = tw * bw - tx * bx - ty * by - tz * bz;
}
