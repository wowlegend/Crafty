// life.ts: a hero's body from one moment to the next, whatever its player does: it stands, walks and runs any way, stops on its
// own feet, turns on the spot, wheels about at a run, leaps, lands with its knees, swims, hangs. A fight's moves are played over
// this by name (`play`), and it takes the body back when they are done. The clips are scripts/art/motion/moves/life.py; what no
// clip can know is done here after them: feet that stay where they were put down, on whatever ground is there, a lean into the
// speed, a back that turns toward what it looks at before the feet follow. Allocates nothing once it runs.
import type { Object3D } from 'three';
import { BodyMotion, lead, ramp, type Play } from './body.ts';
import { yawAt, type Clip, type Motion } from './pack.ts';
import { stanceOf } from './stance.ts';

/** What the game knows of the hero this frame, in the world's own metres and radians. */
export interface Told {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  /** Where it should face: the way it runs, or its foe. */
  yaw: number;
  /** Its feet have ground under them. */
  ground: boolean;
  /** It stands on guard: it steps sideways and back with its face to the foe. */
  fight?: boolean;
  /** The loop its life is in while it is neither afoot nor in the air: 'swim', 'hang', 'climb', 'ride', or any other its clips have. */
  doing?: string;
  /** How long the tune it dances to has played, ms: everybody who dances to it is in step. */
  beat?: number;
  /** It rides on somebody's shoulders: its hips on the back of their neck, its legs down over their chest. */
  perched?: boolean;
  /** How far up it looks, radians. */
  look?: number;
  /** The way its head alone is turned, to something it has seen; null for nothing. */
  heeds?: number | null;
  /** The ground's height at a place near `y`; null or Infinity where there is none to stand on. Without it the ground is level: a body far off needs no more. */
  floor?: (x: number, z: number, y: number) => number | null;
  /** The height of the water's face at a place, for one who swims: it lies in the face, and goes up and down its waves. */
  face?: (x: number, z: number) => number;
}

/** Left to stand, with no fight about, a body does some small thing of its own: the first after so long, and the next so long after it, s. */
const EASES = ['easeLook', 'easeShoulder', 'easeNeck', 'easeAhead'], EASE_FIRST_S = 9, EASE_NEXT_S = 13, EASE_MORE_S = 9;
const LEGS = ['L', 'R'] as const;
const SOLE_M = 0.05;      // a foot this near its standing height is down
const SLIP_M = 0.24;      // and lets go of its place once the body has left it this far behind
const SWING = 0.9;        // one that goes ahead faster than this share of the body's own pace is on its way, however low it is carried
const HOLD_MPS = 2.6;     // over this the stride itself keeps the soles still, and nobody could see
const TURN = 1.05, ABOUT = 2.3;
const APEX_MS = 430;      // where in `air` it hangs at the top
const LEAN = 0.0085;
const HEEDS = 1.15;       // how far the head goes round after something, with the back still
const CLASP_S = 0.09;      // how long a second fist takes to close on the shaft, or to let it go
/** What a body does with its legs alone: who carries a weapon in both hands keeps both on it. */
const LEGWORK: ReadonlySet<string> = new Set(['stop', 'turnL', 'turnR', 'readyTurnL', 'readyTurnR', 'about', 'pivot', 'air', 'drop', 'land', 'landHard']);
/** Whoever has their feet this far over the water is not in it, metres. */
const OVER_M = 1.5;
/** How far under the water's face the hips are, metres: of one who lies in it, and of one who treads it; deeper than UNDER_M it dives. */
const LIES_M = 0.13, TREADS_M = 0.5, UNDER_M = 1.75;
const WIDE_M = 0.05;      // stood with a foot this far off its place for this long, it takes a step of this length in time to bring it in
const WIDE_S = 0.45;
const SHIFT_S = 0.3, SET_K = 0.45;
const TOE_M = 0.2;        // how far off its ankle a sole feels for the slope
const OFF_M = 0.18;       // a body whose soles are this far off the ground under it stands on something else
const STEEP = 0.9;        // more than this in so short a way is a step's edge, and a sole stays level on a step
const _w = new Float32Array(4), _r = new Float32Array(4), _b = new Float32Array(3);
const _hq = new Float32Array(4), _root = new Float32Array(3), _pl = new Float32Array(3), _pr = new Float32Array(3), _ql = new Float32Array(4), _qr = new Float32Array(4), _v = new Float32Array(3), _rel = new Float32Array(3), _qh = new Float32Array(4);
const _sl = new Float32Array(3), _sr = new Float32Array(3), _cl = new Float32Array(4), _cr = new Float32Array(4);
const LEVEL = new Float32Array([0, 0, 0, 1]);

interface Leg {
  thigh: number; shin: number; foot: number;
  at: Float32Array; toShin: Float32Array; toFoot: Float32Array; rest: number;
  /** Where the clip has the foot, and its turn, in the body's space. */
  p: Float32Array; q: Float32Array;
  /** Where it goes, in the same. */
  to: Float32Array; long: number;
  down: boolean; lockX: number; lockZ: number;
  /** How long it has stood off its place, and what is left of the small step that puts that right, s. */
  wide: number; shift: number;
  /** Where it was in the world a frame ago, and where the clip alone had it. */
  wasX: number; wasZ: number; atX: number; atZ: number;
  /** What the foot is moved by from where the clip has it, in the world. */
  offX: number; offZ: number; lift: number;
  /** Where it is in the world, the ground's height there, and whether that is an edge it is held out over. */
  x: number; z: number; y: number | null; over: boolean;
  /** How the ground slopes under it, along the body and across: metres up a metre. */
  rises: number; leans: number;
}

/** An arm on the chest: where its joints' turns are, and the way from each to the next. */
interface Arm { /** The collarbone's joint, or none: then the arm hangs on the chest itself. */ clav: number; toArm: Float32Array; arm: number; fore: number; hand: number; at: Float32Array; toFore: Float32Array; toHand: Float32Array; /** How far the hand gets. */ long: number }

export class LivingBody extends BodyMotion {
  /** Where it faces: the turn to give its root. */
  yaw = 0;
  private mine = true;
  private stays = false;
  private kept = '';
  private placed = false;
  private readonly told: Told = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, ground: true };
  private readonly legs: Leg[] = [];
  private readonly size: number;
  private readonly at: Readonly<Record<'hips' | 'spine' | 'chest' | 'neck' | 'head', number>>;
  /** Where the turns of the joints of its back are, from the hips up. */
  private readonly back: readonly number[];
  /** What the hands did last while the legs were busy. */
  private work: Clip | null = null;
  private v = 0;
  private gaining = false;
  private quick = 0;
  private airMs = 0;
  private rise = 0;
  private fell = 0;
  private stood = 0;
  private eases = EASE_FIRST_S;
  private eased = Math.floor(Math.random() * EASES.length);
  private twist = 0;
  private heeds = 0;
  private up = 0;
  private leanX = 0;
  private leanZ = 0;
  private wasX = 0;
  private wasZ = 0;
  private sink = 0;
  private sinkV = 0;
  private low = 0;
  private trail = 0;
  /** How far the water has it, 0 to 1; where that holds its hips over `told.y`, metres; and how far it pitches ahead. */
  private wet = 0;
  private hipsUp = 0;
  private pitch = 0;
  /** How far it has sat down on somebody's shoulders, 0 to 1. */
  private perch = 0;
  private deed: Clip | null = null;
  private deedMs = 0;
  private deedRate = 1;
  private gathers: string | null = null;
  private grip = '';
  private readonly arms: readonly [Arm, Arm] | null;
  private hold = 0;
  /** How far its arms stand off, radians: the recordings are of slim people, and a stout one's hands would be inside them. */
  private readonly stout: number;

  /** `size`: how much larger than its model the body is drawn. */
  constructor(root: Object3D, motion: Motion, size = 1) {
    super(root, motion, motion.clips.has('idle') ? 'idle' : 'ready');
    this.size = size;
    this.stout = Number(root.userData.stout ?? 0);
    const stance = stanceOf(root), ix = (n: string) => motion.joints.indexOf(n), off = (n: string) => Float32Array.from(stance.get(n) ?? [0, 0, 0]);
    this.back = ['spine', 'spine2', 'chest'].map((n) => ix(n) * 4).filter((i) => i >= 0);
    this.at = { hips: ix('hips'), spine: ix('spine'), chest: ix('chest'), neck: ix('neck'), head: ix('head') };
    const arm = (s: string): Arm => {
      const toFore = off(`fore_${s}`), toHand = off(`hand_${s}`);
      return { clav: ix(`clav_${s}`) * 4, toArm: off(`arm_${s}`), arm: ix(`arm_${s}`) * 4, fore: ix(`fore_${s}`) * 4, hand: ix(`hand_${s}`) * 4, at: ix(`clav_${s}`) >= 0 ? off(`clav_${s}`) : off(`arm_${s}`).map((v, i) => v + off(`clav_${s}`)[i]), toFore, toHand, long: (Math.hypot(...toFore) + Math.hypot(...toHand)) * 0.99 };
    };
    const l = arm('L'), r = arm('R');
    this.arms = [l, r].every((a) => a.arm >= 0 && a.fore >= 0 && a.hand >= 0) ? [l, r] : null;
    for (const s of LEGS) {
      const leg = { thigh: ix(`thigh_${s}`), shin: ix(`shin_${s}`), foot: ix(`foot_${s}`), at: off(`thigh_${s}`), toShin: off(`shin_${s}`), toFoot: off(`foot_${s}`), rest: 0, p: new Float32Array(3), q: new Float32Array(4), to: new Float32Array(3), long: 0, down: false, lockX: 0, lockZ: 0, wide: 0, shift: 0, wasX: 0, wasZ: 0, atX: 0, atZ: 0, offX: 0, offZ: 0, lift: 0, x: 0, z: 0, y: null, over: false, rises: 0, leans: 0 };
      leg.rest = off('hips')[1] + leg.at[1] + leg.toShin[1] + leg.toFoot[1];
      leg.long = Math.hypot(...leg.toShin) + Math.hypot(...leg.toFoot);
      if (leg.thigh >= 0 && leg.shin >= 0 && leg.foot >= 0) this.legs.push(leg);
    }
  }

  /** Give the body to a move by name, until it is done; one that `stays` holds its last pose till the next is played. */
  override play(name: string | null, how: Play = {}): void {
    if (name !== null && !this.has(name)) return;
    super.play(name, how);
    this.mine = name === null;
    this.stays = how.stays ?? false;
  }

  /** Do something with the hands (dig, place, a spell): with the whole body where it stands, with the back and arms alone while its
   *  legs are busy, and from one to the other as it sets off or stops. A loop goes on until null. */
  act(name: string | null, { at = 0, rate = 1 }: Play = {}): void {
    const clip = name === null ? null : this.motion.clips.get(name);
    if (clip === undefined) return;
    if (!clip && this.deed && this.clip === this.deed) this.take(null, { blend: 170 });
    this.deed = clip; this.deedMs = at; this.deedRate = rate;
    if (!clip) this.wear(null);
  }

  /** The stance its hands hold, and come back to whenever they are done with something else, until it is told null: a great spell that gathers
   *  (motion/casts.ts). Told each frame in which nothing else has the body. */
  gather(name: string | null): void {
    const was = this.gathers;
    this.gathers = name;
    if (name ? name !== was || !this.deed : was !== null && this.deed?.name === was) this.act(name);
  }

  /** How far its second fist is closed on the weapon, 0 to 1. */
  get clasping(): number { return this.hold * this.hold * (3 - 2 * this.hold); }

  /** What its hands are doing, and how far they are, ms. */
  get acting(): string | null { return this.deed?.name ?? null; }
  get actingMs(): number { return this.deedMs; }

  private hands(dt: number, t: Told, v: number): void {
    const d = this.deed;
    if (!d) return;
    this.deedMs += dt * 1000 * this.deedRate;
    if (d.loop) this.deedMs %= d.ms;
    else if (this.deedMs >= d.ms) { this.act(null); return; }
    if (this.mine && t.ground && !t.doing && v < 0.6) {
      if (this.clip !== d) { this.take(d.name, { at: this.deedMs, blend: 90, rate: 0 }); this.wear(null); }
      this.ms = this.deedMs;
    } else {
      if (this.clip === d) this.take(null, { blend: 130 });
      this.wear(d.name);
      this.upperMs = this.deedMs;
      this.work = t.doing ? null : d;
    }
  }

  /** Over running legs its hands do their work where the clip has them: a runner's stoop and sway would point the spell at the grass, and the eyes with
   *  it. Each joint of the back takes a like share of what straightens it. */
  protected override worked(q: Float32Array, over: Float32Array, w: number): void {
    const { back } = this, h = this.at.hips * 4;
    if (this.upper !== this.work || !this.upper) return;
    copy(_w, over, h);
    for (const i of back) times(_w, over, i);
    for (let n = 0; n < back.length; n++) {
      copy(_r, q, h);
      for (let k = 0; k < n; k++) times(_r, q, back[k]);
      _qh.set(_r);
      for (let k = n; k < back.length; k++) times(_qh, q, back[k]);
      apart(_v, _w, _qh);
      const s = w / (back.length - n * w);
      under(q, back[n], _r, _v[0] * s, _v[1] * s, _v[2] * s);
    }
  }

  private take(name: string | null, how?: Play): void {
    if (name !== null && !this.has(name)) return;
    super.play(name, how);
    this.mine = true;
  }

  /** One frame of `dt` seconds of its own time. */
  go(dt: number, now: Told): void {
    const t = Object.assign(this.told, { fight: false, doing: '', beat: undefined, perched: false, look: 0, heeds: null, floor: undefined, face: undefined }, now);
    if (!this.placed) { this.placed = true; this.yaw = t.yaw; this.wasX = t.vx; this.wasZ = t.vz; }
    const v = Math.hypot(t.vx, t.vz);
    this.gaining = v > this.v + dt * 5;
    this.v = v;
    this.stand(t.fight ? 'ready' : 'idle');
    this.choose(dt, t, v);
    this.hands(dt, t, v);
    this.face(dt, t, v);
    const grip = this.rest.two && this.mine && !this.deed && this.clip && LEGWORK.has(this.clip.name) ? this.rest.name : '', worn = this.worn ?? '';
    if (grip !== this.grip) { if (worn === this.grip) this.wear(grip || null, true); this.grip = grip; if (grip) this.upperMs = this.idleMs; }
    if (this.rest.two && (v > 1 || !this.mine)) this.idleMs = 0; // it comes to rest with both hands on it, and lets one go later
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    this.step(dt, t.ground ? (t.vx * s + t.vz * c) / this.size : 0, t.ground ? (t.vx * c - t.vz * s) / this.size : 0);
    if (this.clip && this.clip !== this.deed && this.done && (this.mine || !this.stays)) this.take(null, { blend: 200 });
  }

  /** What has the body this frame, unless a move played by name has. */
  private choose(dt: number, t: Told, v: number): void {
    const was = this.airMs, name = this.clip?.name, own = this.mine;
    this.airMs = t.ground || t.doing ? 0 : was + dt * 1000;
    if (this.airMs) { this.fell = Math.max(0, -t.vy); if (!was) this.rise = Math.max(6, t.vy); }
    const stopping = this.quick - v > 1.2;
    this.quick = v > this.quick ? v : Math.max(v, this.quick - dt * 22);
    this.stood = v < 0.5 ? this.stood + dt : 0;
    if (!this.stood || t.fight || t.doing || this.deed) this.eases = this.stood + EASE_FIRST_S;
    if (t.doing) {
      if (this.deed && t.doing !== 'ride' && t.doing !== 'swim') this.act(null); // its hands are taken
      const under = t.doing === 'swim' && !!t.face && t.face(t.x, t.z) - t.y > (name === 'dive' ? UNDER_M - 0.4 : UNDER_M);
      const want = t.doing !== 'swim' ? t.doing : under ? 'dive' : this.deed || v < (name === 'swim' ? 0.8 : 1.4) ? 'tread' : 'swim';
      if (own && name !== want) { this.take(want, { blend: 260 }); this.kept = want; }
      if (own && want === 'swim') this.rate = 0.62 + v * 0.07;
      if (own && want === 'dive') this.rate = 0.7 + Math.hypot(v, t.vy) * 0.13;
      if (own && want === 'climb') this.rate = t.vy * 0.7;
      if (own && t.beat !== undefined && this.clip?.name === want) this.ms = (t.beat - dt * 1000 + this.clip.ms) % this.clip.ms;
      return;
    }
    if (this.kept) { if (own && name === this.kept) this.take(null, { blend: 200 }); this.kept = ''; }
    if (!t.ground) {
      if (!own || !(t.vy > 3 || this.airMs > 90)) return;
      const falling = t.vy < -19;
      if (falling ? name !== 'drop' : name !== 'air' && name !== 'drop') this.take(falling ? 'drop' : 'air', { blend: falling ? 420 : t.vy > 3 ? 70 : 180, rate: falling ? 1 : 0 });
      // The leap is as long as the game makes it: its pose goes by how fast it still rises, or falls.
      if (this.clip?.name === 'air') this.ms = t.vy > 0 ? APEX_MS * (1 - Math.min(1, t.vy / this.rise)) : APEX_MS + (this.clip.ms - APEX_MS) * Math.min(1, -t.vy / 12);
      return;
    }
    if (was > 60) {
      this.sinkV -= Math.min(9, this.fell * 0.42);
      if (own) {
        if (v > 2) this.take(this.fell > 21 ? 'roll' : null, { blend: 110, rate: 1.25 });
        else this.take(this.fell > 21 ? 'landHard' : this.fell > 5 ? 'land' : null, { blend: 80 });
      }
      return;
    }
    if (!own || (this.deed && v < 0.6)) return;
    if (name?.startsWith('ease')) {
      // It lets go of it the moment there is anything to do, or its player looks somewhere else.
      if (v > 0.2 || t.fight || Math.abs(wrap(t.yaw - this.yaw)) > 0.35) this.take(null, { blend: 240 });
      return;
    }
    if (!name && this.stood > this.eases) {
      const all = EASES.filter((e) => this.has(e));
      this.eases = this.stood + EASE_NEXT_S + Math.random() * EASE_MORE_S;
      if (all.length) this.take(all[this.eased++ % all.length], { blend: 520 });
      return;
    }
    if (name === 'stop' || name === 'land' || name === 'landHard' || this.clip?.yaw) {
      if (v > 1.5 && this.gaining && name !== 'pivot') this.take(null, { blend: 130 });
      return;
    }
    // Its player has let go: it brakes on a planted leg, and its weight settles after it stands.
    if (!name && stopping && v < 5 && this.quick > 3.6) { this.take('stop', { at: 40, blend: 110 }); this.quick = 0; }
  }

  /** Turn toward what it should face: along with its stride, or with steps of its own where it stands. */
  private face(dt: number, t: Told, v: number): void {
    const off = wrap(t.yaw - this.yaw), far = Math.abs(off), c = this.clip;
    if (c?.yaw && this.mine) {
      const all = yawAt(c, c.ms) || 1, a = yawAt(c, this.ms) / all, b = yawAt(c, this.ms + dt * 1000 * this.rate) / all;
      this.yaw += far > 3 ? Math.sign(all) * far * Math.min(1, (b - a) / Math.max(1e-3, 1 - a)) : off * Math.min(1, Math.max(0, b - a) / Math.max(1e-3, 1 - a));
      return;
    }
    if (this.mine && (!c || c === this.deed) && t.ground && !(c && v < 0.5)) {
      if (far > ABOUT && v > 3 && this.has('pivot')) { this.take('pivot', { blend: 80, rate: 1.3 }); return; }
      if (v < 0.5) {
        if (far > (t.fight ? 0.45 : TURN) || (far > 0.3 && this.stood > 1.2)) this.take(far > ABOUT && this.has('about') ? 'about' : `${t.fight ? 'readyTurn' : 'turn'}${off > 0 ? 'L' : 'R'}`, { blend: 90, rate: t.fight ? 1.7 : 1.15 });
        return;
      }
    }
    this.yaw = wrap(this.yaw + off * (1 - Math.exp(-dt * (this.mine ? 13 : 20))));
  }

  protected override gaits(v: number, ahead: number, left: number): void {
    const { fight } = this.told, going = Math.min(1, v / 0.7);
    // A walk is soon a run, and a run a sprint; only ahead is there a stroll, and a sprint.
    const top = this.motion.clips.get('sprint')?.mps ?? Infinity;
    this.stretch = Math.min(1.38, Math.sqrt(Math.max(1, (v * f0(ahead, v)) / top)));
    const run = ramp(v, 1.9, 3), sprint = ramp(v, 6, 9.5), f = v > 0 ? Math.max(0, ahead / v) : 0, b = v > 0 ? Math.max(0, -ahead / v) : 0, L = v > 0 ? Math.max(0, left / v) : 0, R = v > 0 ? Math.max(0, -left / v) : 0, all = f + b + L + R || 1;
    for (const l of this.loops) {
      const n = l.clip.name;
      l.want = going * (n === 'stroll' ? (fight ? 0 : (1 - run) * f) : n === 'sprint' ? run * sprint * f
        : (n.startsWith('run') ? run * (n === 'runF' ? 1 - sprint : 1) : (1 - run) * (n === 'walkF' && !fight ? 0 : 1)) * (n.endsWith('F') ? f : n.endsWith('B') ? b : n.endsWith('L') ? L : R)) / all;
    }
  }

  protected override finish(q: Float32Array, dt: number): void {
    this.stance(q, dt);
    if (this.stout && this.arms) { this.lay(q, this.arms[0].arm / 4, 0, 0, this.stout); this.lay(q, this.arms[1].arm / 4, 0, 0, -this.stout); }
    this.sit(q, dt);
    this.clasp(q, dt);
  }

  /** On somebody's shoulders: a saddle's pose has the legs round a beast, and these are brought together over a chest. */
  private sit(q: Float32Array, dt: number): void {
    this.perch += ((this.told.perched ? 1 : 0) - this.perch) * (1 - Math.exp(-dt * 12));
    const w = this.perch, P = this.J * 4;
    if (w < 0.01) { this.perch = 0; return; }
    q[P] *= 1 - w; q[P + 1] += (PERCH.hips - q[P + 1]) * w; q[P + 2] += (PERCH.back - q[P + 2]) * w;
    for (const l of this.legs) {
      const side = Math.sign(l.at[0]) || 1;
      this.lay(q, l.thigh, 0, -side * PERCH.knees * w, 0);
      this.reach(q, l, l.p, l.q);
      const { to } = l;
      to[0] = l.p[0] + (side * PERCH.apart - l.p[0]) * w; to[1] = l.p[1] + (PERCH.hips - PERCH.down - l.p[1]) * w; to[2] = l.p[2] + (PERCH.back + PERCH.ahead - l.p[2]) * w;
      this.plant(q, l, to);
    }
  }

  /** In the water (carp carry them up a fall, and in the light of a near moon one swims through the air: neither is in the sea under it): the hips so far under its face, the body along its slope, or along the way it dives. */
  private float(q: Float32Array, dt: number, s: number, c: number): void {
    const { told: t, at } = this, P = this.J * 4 + 1, swims = t.doing === 'swim' && !!t.face && t.face(t.x, t.z) > t.y - OVER_M, name = this.clip?.name;
    this.wet += ((swims ? 1 : 0) - this.wet) * (1 - Math.exp(-dt * 9));
    if (this.wet < 0.01) { this.wet = 0; return; }
    if (swims) {
      const lies = name === 'swim', face = t.face!(t.x, t.z), k = 1 - Math.exp(-dt * 6);
      const hips = name === 'dive' ? Math.min(face - 0.35, t.y + 0.75) : face - (lies ? LIES_M : TREADS_M);
      const pitch = name === 'dive' ? Math.atan2(-t.vy, Math.max(1, this.v)) * 0.8 : lies ? Math.atan((t.face!(t.x - s * 0.8, t.z - c * 0.8) - t.face!(t.x + s * 0.8, t.z + c * 0.8)) / 1.6) * 0.8 : 0;
      this.hipsUp = this.wet < 0.3 ? hips - t.y : this.hipsUp + (hips - t.y - this.hipsUp) * (1 - Math.exp(-dt * 11));
      this.pitch += (pitch - this.pitch) * k;
    }
    q[P] += (this.hipsUp / this.size - q[P]) * this.wet;
    this.lay(q, at.hips, this.pitch * this.wet, 0, 0);
  }

  private stance(q: Float32Array, dt: number): void {
    const { told: t, at, legs, J } = this, P = J * 4, k = 1 - Math.exp(-dt * 9), s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    const afoot = t.ground && !t.doing;
    for (const l of legs) { this.reach(q, l, l.p, l.q); if (afoot && !this.clip) l.p[2] = q[P + 2] + (l.p[2] - q[P + 2]) * this.stretch; }

    // The body goes into its speed: ahead as it sets off, back as it brakes, into a bend; and up a hill it leans to the hill, down one it hangs back.
    const ax = dt > 0 ? (t.vx - this.wasX) / dt : 0, az = dt > 0 ? (t.vz - this.wasZ) / dt : 0;
    this.wasX = t.vx; this.wasZ = t.vz;
    const most = 0.24, free = afoot && this.mine ? 1 : 0, hill = legs.length ? (legs[0].rises + legs[legs.length - 1].rises) * 0.16 * Math.min(1, this.v / 3) : 0;
    this.leanX += (free * Math.max(-most, Math.min(most, (ax * s + az * c) * LEAN + hill)) - this.leanX) * k;
    this.leanZ += (free * Math.max(-most, Math.min(most, (ax * c - az * s) * LEAN)) - this.leanZ) * k;
    this.lay(q, at.hips, this.leanX, 0, -this.leanZ);
    q[P + 2] += Math.sin(this.leanX) * q[P + 1]; q[P] += Math.sin(this.leanZ) * q[P + 1];

    if (t.doing === 'hang') {   // slung from its hands, the body streams out behind them
      this.trail += (Math.min(0.95, this.v * 0.045) - this.trail) * (1 - Math.exp(-dt * 4));
    } else this.trail *= Math.exp(-dt * 8);
    if (this.trail > 1e-3) {
      const H = 1.9, y = q[P + 1] - H;
      this.lay(q, at.hips, this.trail, 0, 0);
      q[P + 1] = H + y * Math.cos(this.trail); q[P + 2] += y * Math.sin(this.trail);
      this.lay(q, at.neck, -this.trail * 0.4, 0, 0); this.lay(q, at.head, -this.trail * 0.4, 0, 0);
    }

    this.float(q, dt, s, c);

    // It looks before it turns: the eyes first, then the shoulders, the feet last.
    const off = wrap(t.yaw - this.yaw), turning = this.clip?.yaw ? 0.5 : 1;
    this.twist += ((this.mine && !t.doing ? Math.max(-1.1, Math.min(1.1, off)) * turning : 0) - this.twist) * k;
    this.up += ((t.look ?? 0) - this.up) * k;
    this.lay(q, at.spine, 0, this.twist * 0.22, 0);
    this.lay(q, at.chest, -this.up * 0.2, this.twist * 0.28, 0);
    const to = t.heeds != null && this.mine && !this.clip ? Math.max(-HEEDS, Math.min(HEEDS, wrap(t.heeds - this.yaw - this.twist))) : 0;
    this.heeds += (to - this.heeds) * (1 - Math.exp(-dt * 6));
    this.lay(q, at.chest, 0, this.heeds * 0.14, 0);
    this.lay(q, at.neck, -this.up * 0.25, this.twist * 0.2 + this.heeds * 0.36, 0);
    this.lay(q, at.head, -this.up * 0.35, this.twist * 0.25 + this.heeds * 0.5, 0);

    // Its knees take the fall.
    if (this.sink || this.sinkV) {
      const h = Math.min(dt, 1 / 30);
      this.sinkV += (-190 * this.sink - 22 * this.sinkV) * h; this.sink = Math.max(-0.34, this.sink + this.sinkV * h);
      if (Math.abs(this.sink) + Math.abs(this.sinkV) * 0.05 < 1e-3) this.sink = this.sinkV = 0;
    }

    // The ground under each foot, and the hips no higher than the lower one lets them be.
    // A deck, a paving, a roof is no part of that ground: what it stands on then is level.
    let low = 0;
    const under = afoot && t.floor ? t.floor(t.x, t.z, t.y) : null, land = under !== null && Math.abs(under - t.y) < OFF_M;
    if (land && t.floor) {
      for (const l of legs) {
        l.x = t.x + this.size * (l.p[0] * c + l.p[2] * s) + l.offX; l.z = t.z + this.size * (l.p[2] * c - l.p[0] * s) + l.offZ;
        l.y = t.floor(l.x, l.z, t.y); l.over = false;
      }
      if (this.v < HOLD_MPS) onTheEdge(legs[0], legs[1], t.y, t.floor);
    }
    for (const l of legs) {
      let want = 0, rises = 0, leans = 0;
      if (land && t.floor) {
        const { x, z, y } = l;
        if (y !== null && Number.isFinite(y)) {
          want = Math.max(-0.5, Math.min(0.5, (y - t.y) / this.size));
          if (!l.over) { rises = slope((t.floor(x + s * TOE_M, z + c * TOE_M, t.y) ?? y) - y); leans = slope((t.floor(x + c * TOE_M, z - s * TOE_M, t.y) ?? y) - y); }
        }
      }
      l.lift += (want - l.lift) * (1 - Math.exp(-dt * 22));
      l.rises += (rises - l.rises) * (1 - Math.exp(-dt * 16)); l.leans += (leans - l.leans) * (1 - Math.exp(-dt * 16));
      low = Math.min(low, l.lift);
    }
    this.low += (low - this.low) * (1 - Math.exp(-dt * 14));
    q[P + 1] += this.low + (afoot ? this.sink : this.sink * 0.4);
    if (!afoot && !legs.some((l) => l.lift || l.offX || l.offZ)) return;

    let hip = q[P + 1];
    for (const l of legs) {
      const x = t.x + this.size * (l.p[0] * c + l.p[2] * s), z = t.z + this.size * (l.p[2] * c - l.p[0] * s);
      const swings = this.v > 0.4 && dt > 0 && (x - l.atX) * t.vx + (z - l.atZ) * t.vz > SWING * this.v * this.v * dt;
      l.atX = x; l.atZ = z;
      const down = afoot && this.v < HOLD_MPS && l.p[1] < l.rest + SOLE_M && l.shift <= 0 && !swings;
      if (down && !l.down) { l.lockX = x + l.offX; l.lockZ = z + l.offZ; }
      l.down = down && Math.hypot(l.lockX - x, l.lockZ - z) < SLIP_M * this.size;
      if (down && !l.down && legs.every((o) => o.shift <= 0)) { l.shift = SHIFT_S; l.wide = 0; } // too far off to hold: it steps there, and does not slide
      if (l.down) { l.offX = l.lockX - x; l.offZ = l.lockZ - z; } else if (l.shift > 0) {
        const u = Math.min(1, dt / l.shift), k = l.shift / SHIFT_S, left = (v: number) => v * v * (3 - 2 * v);
        const e = u < 1 ? left(k - dt / SHIFT_S) / left(k) : 0;
        if (k > SET_K) { l.lockX = x; l.lockZ = z; } // as it comes down it goes to one place, wherever the clip's foot goes on to
        l.offX = l.lockX + (l.wasX - l.lockX) * e - x; l.offZ = l.lockZ + (l.wasZ - l.lockZ) * e - z;
      } else { const e = Math.exp(-dt * 13); l.offX *= e; l.offZ *= e; if (Math.abs(l.offX) + Math.abs(l.offZ) < 1e-3) l.offX = l.offZ = 0; }
      l.wasX = x + l.offX; l.wasZ = z + l.offZ;
      // Where a landing or a stop left it standing wide, it brings that foot in with a small step, one foot at a time.
      l.wide = l.down && this.v < 0.1 && Math.hypot(l.offX, l.offZ) > WIDE_M * this.size ? l.wide + dt : 0;
      if (l.shift > 0) {
        l.shift = afoot ? l.shift - dt : 0;
        if (l.shift < 1e-4) { l.shift = 0; l.down = afoot; } // set down where it was going, and held there
      } else if (l.wide > WIDE_S && legs.every((o) => o.shift <= 0)) { l.shift = SHIFT_S; l.wide = 0; l.down = false; }
      const { to } = l;
      to[0] = l.p[0] + (l.offX * c - l.offZ * s) / this.size;
      to[1] = l.p[1] + l.lift + (l.shift > 0 ? (0.07 + 0.3 * Math.hypot(l.offX, l.offZ) / this.size) * Math.sin((l.shift / SHIFT_S) * Math.PI) : 0);
      to[2] = l.p[2] + (l.offX * s + l.offZ * c) / this.size;
      // Legs apart, or a foot on lower ground, bring the hips down rather than lift the foot.
      if (!l.down) continue;
      const long = l.long * 0.995, aside = Math.hypot(to[0] - q[P] - l.at[0], to[2] - q[P + 2] - l.at[2]);
      hip = Math.min(hip, to[1] - l.at[1] + Math.sqrt(Math.max(0.05, long * long - aside * aside)));
    }
    q[P + 1] = hip;
    for (const l of legs) {
      // The sole lies on the slope while it is down, and comes level as the foot is carried through.
      const on = Math.max(0, 1 - Math.max(0, l.p[1] - l.rest - SOLE_M) * 5);
      lead(l.q, 0, -Math.atan(l.rises) * on, 0, Math.atan(l.leans) * on);
      this.plant(q, l, l.to);
    }
  }

  /** A turn laid on a joint, if it has it. */
  private lay(q: Float32Array, j: number, x: number, y: number, z: number): void { if (j >= 0) lead(q, j * 4, x, y, z); }

  /** Where the pose has a leg's foot, and how it is turned, in the body's space. */
  private reach(q: Float32Array, l: Leg, p: Float32Array, turn: Float32Array): void {
    const h = this.at.hips * 4, P = this.J * 4;
    copy(turn, q, h);
    p[0] = q[P]; p[1] = q[P + 1]; p[2] = q[P + 2];
    carry(p, turn, l.at); times(turn, q, l.thigh * 4);
    carry(p, turn, l.toShin); times(turn, q, l.shin * 4);
    carry(p, turn, l.toFoot); times(turn, q, l.foot * 4);
  }

  /** Bend a leg so that its foot stands at `to`, turned as the clip has it. */
  private plant(q: Float32Array, l: Leg, to: Float32Array): void {
    const P = this.J * 4;
    copy(_hq, q, this.at.hips * 4);
    _root[0] = q[P]; _root[1] = q[P + 1]; _root[2] = q[P + 2];
    carry(_root, _hq, l.at);
    limb(q, l.thigh * 4, l.shin * 4, l.foot * 4, _hq, _root, l.toShin, l.toFoot, to, l.q);
  }

  /** While the clip has both fists on the weapon, so has the body: a blend turns each arm for itself, and would part them. */
  private clasp(q: Float32Array, dt: number): void {
    const { arms } = this;
    if (!arms) return;
    this.hold = Math.max(0, Math.min(1, this.hold + (this.clasped ? dt : -dt) / CLASP_S));
    if (!this.hold) return;
    const [L, R] = arms, k = this.clasping;
    // Where the left hand is to the right one in the clip's own pose.
    hand(this.pose, L, _pl, _ql); hand(this.pose, R, _pr, _qr);
    _qr[0] = -_qr[0]; _qr[1] = -_qr[1]; _qr[2] = -_qr[2];
    for (let i = 0; i < 3; i++) { _v[i] = _pl[i] - _pr[i]; _rel[i] = 0; }
    carry(_rel, _qr, _v);
    times(_qr, _ql, 0);
    // And so it is to where the right hand really is.
    hand(q, R, _pr, _w); hand(q, L, _pl, _ql);
    // Out of the left arm's reach, both hands come in by what is missing.
    _v.set(_pr); carry(_v, _w, _rel);
    shoulder(q, L, _sl, _cl); shoulder(q, R, _sr, _cr);
    const x = _sl[0] - _v[0], y = _sl[1] - _v[1], z = _sl[2] - _v[2], far = Math.hypot(x, y, z), over = (far - L.long) / far * k;
    if (over > 0) {
      _pr[0] += x * over; _pr[1] += y * over; _pr[2] += z * over;
      _qh.set(_w);
      limb(q, R.arm, R.fore, R.hand, _cr, _sr, R.toFore, R.toHand, _pr, _qh);
      hand(q, R, _pr, _w);
    }
    carry(_pr, _w, _rel);
    times(_w, _qr, 0);
    const near = _w[0] * _ql[0] + _w[1] * _ql[1] + _w[2] * _ql[2] + _w[3] * _ql[3] < 0 ? -1 : 1;
    let n = 0;
    for (let i = 0; i < 4; i++) { _ql[i] = _ql[i] * (1 - k) + _w[i] * near * k; n += _ql[i] * _ql[i]; }
    n = 1 / Math.sqrt(n || 1);
    for (let i = 0; i < 4; i++) _ql[i] *= n;
    for (let i = 0; i < 3; i++) _pl[i] += (_pr[i] - _pl[i]) * k;
    limb(q, L.arm, L.fore, L.hand, _cl, _sl, L.toFore, L.toHand, _pl, _ql);
  }
}

const f0 = (ahead: number, v: number): number => (v > 0 ? Math.max(0, ahead / v) : 0);
/** One who stands with a foot over the edge of a paving or a step keeps it level with the other: the hips do not go down after it, as
 *  they do on a hillside, which goes on falling between the two. */
function onTheEdge(a: Leg, b: Leg, at: number, floor: NonNullable<Told['floor']>): void {
  if (a.y === null || b.y === null) return;
  const over = a.y < b.y ? a : b, on = over === a ? b : a, fall = on.y! - over.y!;
  if (!(fall > 0.08 && Math.abs(on.y! - at) < 0.1)) return;
  const mid = floor((a.x + b.x) / 2, (a.z + b.z) / 2, at);
  if (mid !== null && Math.abs(on.y! - mid - fall / 2) > fall * 0.3) { over.y = on.y; over.over = true; }
}
/** A rise over a sole's length as a slope; a step's edge, or no ground there, is none. */
const slope = (up: number): number => (Math.abs(up) < STEEP * TOE_M ? up / TOE_M : 0);
/** Where somebody's hips and feet are on another's shoulders, metres of the model: the hips over where its soles would be and behind the middle, the feet
 *  under and before the hips and to the side; and how far the knees turn in from round a saddle, radians. */
const PERCH = { hips: 0.93, back: -0.17, down: 0.44, ahead: 0.42, apart: 0.2, knees: 0.6 };
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const angle = (cos: number): number => Math.acos(Math.max(-1, Math.min(1, cos)));

/** Where an arm hangs, and how what it hangs from is turned, in the chest's space. */
function shoulder(q: Float32Array, a: Arm, p: Float32Array, turn: Float32Array): void {
  p.set(a.at); turn.set(LEVEL);
  if (a.clav >= 0) { copy(turn, q, a.clav); carry(p, turn, a.toArm); }
}

/** Where an arm's hand is and how it is turned, in the chest's space. */
function hand(q: Float32Array, a: Arm, p: Float32Array, turn: Float32Array): void {
  shoulder(q, a, p, turn);
  times(turn, q, a.arm); carry(p, turn, a.toFore);
  times(turn, q, a.fore); carry(p, turn, a.toHand);
  times(turn, q, a.hand);
}

/** Bend a limb so that its end stands at `to`, turned as `turn`. Its root is at `root`, in the space all of these are told in; the bone it hangs
 *  from is turned as `parent` there. i, j and k: where the three joints' turns are in q. */
function limb(q: Float32Array, i: number, j: number, k: number, parent: Float32Array, root: Float32Array, toMid: Float32Array, toEnd: Float32Array, to: Float32Array, turn: Float32Array): void {
  // The root, the knee and the ankle as they are.
  const hx = root[0], hy = root[1], hz = root[2];
  _w.set(parent); times(_w, q, i);
  _b[0] = hx; _b[1] = hy; _b[2] = hz;
  carry(_b, _w, toMid);
  const kx = _b[0], ky = _b[1], kz = _b[2];
  _r.set(_w); times(_r, q, j); carry(_b, _r, toEnd);
  const a = Math.hypot(toMid[0], toMid[1], toMid[2]), b = Math.hypot(toEnd[0], toEnd[1], toEnd[2]);
  const fx = _b[0] - hx, fy = _b[1] - hy, fz = _b[2] - hz, was = Math.hypot(fx, fy, fz);
  let tx = to[0] - hx, ty = to[1] - hy, tz = to[2] - hz;
  const far = Math.hypot(tx, ty, tz), is = Math.min((a + b) * 0.998, Math.max(0.12, far));
  if (far < 1e-4 || was < 1e-4) return;
  tx /= far; ty /= far; tz /= far;
  // The knee opens or shuts about its own hinge.
  let nx = fy * (kz - hz) - fz * (ky - hy), ny = fz * (kx - hx) - fx * (kz - hz), nz = fx * (ky - hy) - fy * (kx - hx), n = Math.hypot(nx, ny, nz);
  if (n < 1e-4) { nx = -1; ny = 0; nz = 0; n = 1; }
  nx /= n; ny /= n; nz /= n;
  const top = angle((a * a + is * is - b * b) / (2 * a * is)) - angle((a * a + was * was - b * b) / (2 * a * was));
  const mid = angle((a * a + b * b - is * is) / (2 * a * b)) - angle((a * a + b * b - was * was) / (2 * a * b));
  under(q, i, parent, nx * top, ny * top, nz * top);
  _w.set(parent); times(_w, q, i);
  under(q, j, _w, nx * mid, ny * mid, nz * mid);
  // And the whole limb swings to where its end goes.
  const ux = fx / was, uy = fy / was, uz = fz / was;
  let sx = uy * tz - uz * ty, sy = uz * tx - ux * tz, sz = ux * ty - uy * tx;
  const m = Math.hypot(sx, sy, sz);
  if (m > 1e-6) { const g = Math.atan2(m, ux * tx + uy * ty + uz * tz) / m; sx *= g; sy *= g; sz *= g; under(q, i, parent, sx, sy, sz); }
  _w.set(parent); times(_w, q, i); times(_w, q, j);
  _r[0] = -_w[0]; _r[1] = -_w[1]; _r[2] = -_w[2]; _r[3] = _w[3];
  times(_r, turn, 0);
  q[k] = _r[0]; q[k + 1] = _r[1]; q[k + 2] = _r[2]; q[k + 3] = _r[3];
}

/** The turn that takes b to a, as a vector: its axis by its angle. */
function apart(out: Float32Array, a: Float32Array, b: Float32Array): void {
  _ql[0] = -b[0]; _ql[1] = -b[1]; _ql[2] = -b[2]; _ql[3] = b[3];
  _qr.set(a); times(_qr, _ql, 0);
  const n = _qr[3] < 0 ? -1 : 1, s = Math.hypot(_qr[0], _qr[1], _qr[2]), k = s < 1e-6 ? 0 : (2 * Math.atan2(s, _qr[3] * n) * n) / s;
  out[0] = _qr[0] * k; out[1] = _qr[1] * k; out[2] = _qr[2] * k;
}

function copy(out: Float32Array, q: Float32Array, i: number): void { out[0] = q[i]; out[1] = q[i + 1]; out[2] = q[i + 2]; out[3] = q[i + 3]; }

/** out = out * q[i] */
function times(out: Float32Array, q: Float32Array, i: number): void {
  const ax = out[0], ay = out[1], az = out[2], aw = out[3], bx = q[i], by = q[i + 1], bz = q[i + 2], bw = q[i + 3];
  out[0] = aw * bx + ax * bw + ay * bz - az * by; out[1] = aw * by - ax * bz + ay * bw + az * bx;
  out[2] = aw * bz + ax * by - ay * bx + az * bw; out[3] = aw * bw - ax * bx - ay * by - az * bz;
}

/** p += v turned by q */
function carry(p: Float32Array, q: Float32Array, v: Float32Array): void {
  const [x, y, z, w] = q, tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  p[0] += v[0] + w * tx + y * tz - z * ty; p[1] += v[1] + w * ty + z * tx - x * tz; p[2] += v[2] + w * tz + x * ty - y * tx;
}

/** Turn joint q[i], whose parent is turned as `parent`, by the vector (x, y, z) of the space that is told in. */
function under(q: Float32Array, i: number, parent: Float32Array, x: number, y: number, z: number): void {
  const px = -parent[0], py = -parent[1], pz = -parent[2], w = parent[3], tx = 2 * (py * z - pz * y), ty = 2 * (pz * x - px * z), tz = 2 * (px * y - py * x);
  lead(q, i, x + w * tx + py * tz - pz * ty, y + w * ty + pz * tx - px * tz, z + w * tz + px * ty - py * tx);
}
