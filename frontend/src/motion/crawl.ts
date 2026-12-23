// crawl.ts: a body on six or eight legs. Nobody ever recorded one, so nothing here is a clip: each foot takes hold of a place on the
// ground and keeps it, and lets go only when the body has left it behind and its turn has come, so it scuttles, sidles and turns on the
// spot as such a thing does, on a slope as on the flat. What it means to do (rear, crouch, fly, fall: render/crawling.ts) is asked of it each
// frame as where the body should be and which legs should be up. Allocates nothing once it runs.
import { Matrix4, Quaternion, Vector3, type Object3D } from 'three';

export interface CrawlPlan {
  /** Where each left foot rests, m, front pair first, and where in a stride it lifts (0 to 1); the right ones are half a stride off. */
  legs: readonly (readonly [x: number, y: number, z: number, phase: number])[];
  /** A stride's length on the ground: at no speed, and for each m/s. */
  stride: readonly [number, number];
  /** How high a foot steps, m, and how far off its place it may stand before it is set right. */
  lift: number;
  slack: number;
  /** How far the body bobs, m. */
  bob: number;
}

const UP = new Vector3(0, 1, 0);
const _m = new Matrix4(), _inv = new Matrix4(), _p = new Vector3(), _q = new Quaternion(), _a = new Quaternion(), _b = new Quaternion();
const _x = new Vector3(), _y = new Vector3(), _z = new Vector3(), _n = new Vector3(), _o = new Vector3(), _last = new Vector3(), _tip = new Vector3(), _hip = new Vector3(), _knee = new Vector3(), _ankle = new Vector3();
const PARTS = ['femur', 'tibia', 'tarsus'] as const;
const ease = (u: number) => u * u * (3 - 2 * u);
const wrap = (a: number) => a - Math.PI * 2 * Math.floor((a + Math.PI) / (Math.PI * 2));
const cap = (v: number, m: number) => Math.min(m, Math.max(-m, v));

/** The turn whose x goes along d and whose y lies as near n as it can. */
function framed(d: Vector3, n: Vector3, out: Quaternion): Quaternion {
  _x.copy(d).normalize();
  _y.copy(n).addScaledVector(_x, -n.dot(_x)).normalize();
  _z.crossVectors(_x, _y);
  return out.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
}

interface Leg {
  side: 1 | -1; pair: number; phase: number; bones: Object3D[];
  hip: Vector3; long: [number, number, number]; out: Vector3; rest: Quaternion[]; toe: [number, number];
  home: Vector3;
  /** Where it holds the ground, in the world, and where it came from. */
  foot: Vector3; from: Vector3;
  /** How far through a step it is, or -1 while it stands; how long the step takes, s. */
  u: number; span: number; was: number; floor: number; asked: number;
  /** Asked for this frame: to be at `at` in the body's space, by so much; to be folded shut, by so much. */
  up: number; at: Vector3; shut: number;
  tip: Vector3;
}

export class Crawler {
  readonly legs: Leg[] = [];
  /** Where the body should be from where it stands: m, and turns in radians (nose down, to its left, to its right side). Set anew each frame. */
  readonly ask = { x: 0, y: 0, z: 0, pitch: 0, yaw: 0, roll: 0, tail: 0, tailYaw: 0, head: 0, headYaw: 0, headRoll: 0, fall: 0, fallX: 0, fallZ: 1 };
  /** Off its feet: they trail until it lands. */
  air = false;
  mps = 0;
  phase = 0;
  readonly plan: CrawlPlan;
  readonly root: Object3D;
  private readonly bone: Object3D;
  private readonly body: Object3D;
  private readonly tail: Object3D | undefined;
  private readonly head: Object3D | undefined;
  private readonly floorY: number;
  private readonly rest: Vector3;
  private readonly at = new Vector3(NaN, 0, 0);
  private readonly v = new Vector3();
  private yaw = 0;
  private spin = 0;
  private flew = false;
  private readonly lie = new Float32Array(3); // the ground under it: its height, its slope ahead and to its side
  private readonly give = new Float32Array(12); // a spring for each way a blow or a stop throws it: x, y, z, pitch, roll, tail, then their speeds

  constructor(root: Object3D, plan: CrawlPlan) {
    this.root = root;
    this.plan = plan;
    const get = (n: string) => root.getObjectByName(n)!;
    this.bone = get('root'); this.body = get('body'); this.tail = root.getObjectByName('abdomen'); this.head = root.getObjectByName('head');
    this.floorY = this.bone.position.y;
    this.rest = this.body.position.clone();
    for (const side of [1, -1] as const) plan.legs.forEach(([x, y, z, phase], pair) => {
      const bones = PARTS.map((p) => get(`${p}${pair + 1}_${side > 0 ? 'L' : 'R'}`)), home = new Vector3(x * side, y, z);
      const hip = bones[0].position.clone(), h = hip.clone().add(this.rest), k = h.clone().add(bones[1].position), a = k.clone().add(bones[2].position);
      const out = home.clone().sub(h).setY(0).normalize(), n = new Vector3().crossVectors(out, UP), parts = [k.clone().sub(h), a.clone().sub(k), home.clone().sub(a)], d = parts[2].clone().normalize();
      this.legs.push({
        side, pair, phase: phase + (side > 0 ? 0 : 0.5), bones, hip, long: parts.map((v) => v.length()) as [number, number, number], out,
        rest: parts.map((v) => framed(v, n, new Quaternion()).invert()), toe: [d.dot(out), d.y], home,
        foot: new Vector3(), from: new Vector3(), u: -1, span: 0.1, was: 0, floor: 0, asked: 0, up: 0, at: new Vector3(), shut: 0, tip: home.clone(),
      });
    });
  }

  /** The leg of a pair, on its left (1) or its right (-1). */
  leg(pair: number, side: 1 | -1): Leg { return this.legs[pair + (side > 0 ? 0 : this.plan.legs.length)]; }

  /** Ask a leg up to (x, y, z), its own side outward, by so much. */
  raise(pair: number, side: 1 | -1, by: number, x: number, y: number, z: number): void {
    const l = this.leg(pair, side);
    l.up = by; l.at.set(x * side, y, z);
  }

  /** Put a foot down at once where (x, z) of the body's own space is, as a slam does. */
  plant(pair: number, side: 1 | -1, x: number, z: number): void {
    const l = this.leg(pair, side);
    l.u = -1;
    this.out(l.foot.set(x * side, 0, z));
  }

  /** Throw the body: m/s along its own x, y, z, and turns a second. It springs back. */
  shove(x: number, y: number, z: number, pitch = 0, roll = 0, tail = 0): void {
    const g = this.give;
    g[6] += x; g[7] += y; g[8] += z; g[9] += pitch; g[10] += roll; g[11] += tail;
  }

  /** One frame. `floorAt` is the ground's height at a place of the world, or null where none is known. */
  step(dt: number, floorAt: ((x: number, z: number, y: number) => number | null) | null = null): void {
    const { root, ask, plan, at, v, lie } = this;
    root.updateWorldMatrix(true, false);
    const M = root.matrixWorld.elements, scale = Math.hypot(M[8], M[10]) || 1;
    _p.set(0, this.floorY, 0).applyMatrix4(root.matrixWorld);
    const yaw = Math.atan2(M[8], M[10]);
    const lost = Number.isNaN(at.x) || Math.hypot(_p.x - at.x, _p.z - at.z) > 3 * scale;
    if (!lost && dt > 0) {
      const k = 1 - Math.exp(-dt * 16), vx = (_p.x - at.x) / dt, vz = (_p.z - at.z) / dt, ax = v.x, az = v.z;
      v.x += (vx - v.x) * k; v.z += (vz - v.z) * k;
      this.spin += (wrap(yaw - this.yaw) / dt - this.spin) * k;
      // What is heavy is left behind when it starts, and goes on when it stops.
      const s = Math.sin(yaw), c = Math.cos(yaw), dx = (v.x - ax) / scale, dz = (v.z - az) / scale;
      this.shove(-(dx * c - dz * s) * 0.10, 0, -(dx * s + dz * c) * 0.10, -(dx * s + dz * c) * 0.16, (dx * c - dz * s) * 0.16, (dx * s + dz * c) * 0.2);
    } else if (lost) { v.set(0, 0, 0); this.spin = 0; }
    at.copy(_p);
    this.yaw = yaw;
    _inv.copy(root.matrixWorld).invert();
    if (lost) for (const l of this.legs) { this.out(l.foot.copy(l.home)); l.u = -1; l.floor = this.ground(l.foot, scale, floorAt); l.foot.y = l.floor + l.home.y * scale; }

    this.walk(dt, scale, floorAt);
    if (this.flew && !this.air) v.multiplyScalar(0.12); // it stops where it lands, and its feet must not run on
    if (this.flew && !this.air) for (const l of this.legs) { this.out(l.from.copy(l.tip)); l.u = 0; l.span = 0.06 + 0.02 * l.pair; l.asked = 0; }
    this.flew = this.air;

    // The ground as its feet find it.
    let mean = 0, slope = 0, bank = 0;
    for (const l of this.legs) {
      const h = l.u < 0 ? l.foot.y : l.floor;
      const y = this.air ? 0 : cap((h - _p.y) / scale - l.home.y, 1.2);
      mean += y; slope += y * Math.sign(l.home.z || 1) * 0.5; bank += y * l.side;
    }
    const n = this.legs.length, k = 1 - Math.exp(-dt * 12);
    lie[0] += (mean / n - lie[0]) * k; lie[1] += (Math.atan2(slope / n, 0.45) - lie[1]) * k; lie[2] += (Math.atan2(bank / n, Math.abs(this.legs[1].home.x)) - lie[2]) * k;

    this.spring(dt);
    const g = this.give, turn = this.phase * Math.PI * 4, going = Math.min(1, this.mps / 1.5);
    _q.identity();
    if (ask.fall) {
      // Over it goes, about the edge its fall is toward, and never through the ground: its back is as far from its middle as its belly.
      _q.setFromAxisAngle(_n.set(ask.fallZ, 0, -ask.fallX), ask.fall);
      this.bone.position.set(0, this.floorY + Math.max(0, this.rest.y * 0.78 - this.rest.y * 1.36 * Math.cos(ask.fall)), 0);
    } else this.bone.position.set(0, this.floorY, 0);
    this.bone.quaternion.copy(_q);
    const up = 1 - Math.min(1, ask.fall);
    this.body.position.set(this.rest.x + ask.x + g[0], this.rest.y + ask.y + (lie[0] + plan.bob * Math.sin(turn) * going) * up + g[1], this.rest.z + ask.z + g[2]);
    this.body.quaternion.setFromAxisAngle(UP, ask.yaw + plan.bob * 2.4 * Math.sin(turn / 2) * going);
    this.body.quaternion.premultiply(_a.setFromAxisAngle(_x.set(1, 0, 0), ask.pitch + g[3] - lie[1] * up)).premultiply(_a.setFromAxisAngle(_x.set(0, 0, 1), ask.roll + g[4] + lie[2] * up));
    if (this.tail) this.tail.quaternion.setFromAxisAngle(_x.set(1, 0, 0), ask.tail + g[5] - g[3] * 0.5).multiply(_a.setFromAxisAngle(UP, ask.tailYaw - cap(this.spin * 0.05, 0.3)));
    if (this.head) this.head.quaternion.setFromAxisAngle(_x.set(1, 0, 0), ask.head - g[3] * 0.5).multiply(_a.setFromAxisAngle(UP, ask.headYaw)).multiply(_a.setFromAxisAngle(_x.set(0, 0, 1), ask.headRoll));

    for (const l of this.legs) {
      l.tip.copy(l.foot);
      if (l.u >= 0) {
        l.tip.lerpVectors(l.from, l.foot, ease(l.u));
        l.tip.y += plan.lift * scale * Math.sin(Math.PI * l.u ** 0.8) * Math.min(1, l.span * 14);
      }
      l.tip.applyMatrix4(_inv); l.tip.y -= this.floorY;
      if (l.up > 0) l.tip.lerp(l.at, Math.min(1, l.up));
      this.reach(l);
      l.up = 0; l.shut = 0;
    }
    ask.x = ask.y = ask.z = ask.pitch = ask.yaw = ask.roll = ask.tail = ask.tailYaw = ask.head = ask.headYaw = ask.headRoll = ask.fall = 0;
  }

  /** From the body's own space, its soles at 0, to the world. */
  private out(p: Vector3): Vector3 { p.y += this.floorY; return p.applyMatrix4(this.root.matrixWorld); }

  /** Which feet hold and which step. */
  private walk(dt: number, scale: number, floorAt: ((x: number, z: number, y: number) => number | null) | null): void {
    const { v, plan, legs } = this, wide = Math.abs(plan.legs[1][0]);
    const mps = this.mps = Math.hypot(v.x, v.z) / scale, go = mps + Math.abs(this.spin) * wide * 0.8, moving = go > 0.18;
    const stride = plan.stride[0] + plan.stride[1] * go, duty = Math.max(0.36, 0.66 - 0.05 * go), cycle = stride / Math.max(go, 0.2);
    if (moving) this.phase = (this.phase + dt / cycle) % 1;
    let stepping = 0, worst: Leg | null = null, off = plan.slack;
    for (const l of legs) {
      if (l.u >= 0) {
        l.u += dt / l.span;
        if (l.u >= 1) l.u = -1; else stepping++;
      }
      const f = (this.phase + l.phase) % 1;
      if (this.air) { this.out(l.foot.copy(l.home)); l.u = -1; l.was = f; continue; }
      const stays = (l.u < 0 ? 0 : (1 - l.u) * l.span) + (moving ? cycle * duty * 0.5 : 0);
      if (l.u < 0) {
        this.out(_o.copy(l.home));
        const d = Math.hypot(_o.x - l.foot.x, _o.z - l.foot.z) / scale;
        const due = moving && f >= duty && (l.was < duty || l.was > f);
        // Left so far behind that the leg can hardly reach it, it goes out of turn.
        const far = this.out(_hip.copy(l.hip).add(this.rest)).distanceTo(l.foot) / scale > (l.long[0] + l.long[1] + l.long[2]) * 0.9;
        if ((due && d > plan.slack * 0.3) || d > wide * 0.62 || (far && d > plan.slack)) { this.lift(l, moving ? Math.max(0.05, (1 - duty) * cycle) : 0.12); stepping++; }
        else if (!moving && d > off && l.up < 0.05) { off = d; worst = l; }
      }
      l.was = f;
      if (l.u < 0) continue;
      // Where it will be wanted: ahead of its place by half of what the body goes while it stands there.
      const turn = cap(this.spin * stays, 0.6), c = Math.cos(turn), s = Math.sin(turn);
      this.out(l.foot.set(l.home.x * c + l.home.z * s, l.home.y, l.home.z * c - l.home.x * s));
      const lead = Math.min(stays, (wide * 0.6 * scale) / Math.max(0.01, mps * scale));
      l.foot.x += v.x * lead; l.foot.z += v.z * lead;
      if (l.asked < (l.u > 0.6 ? 2 : 1)) {
        // Asked twice a step: as it leaves, and again near where it comes down.
        l.floor = this.ground(l.foot, scale, floorAt);
        l.asked = l.u > 0.6 ? 2 : 1;
      }
      l.foot.y = l.floor + l.home.y * scale;
    }
    if (worst && stepping < 2) this.lift(worst, 0.15);
  }

  /** The height of the ground at a place, or the body's own where none is known or it is too far off to step on. */
  private ground(p: Vector3, scale: number, floorAt: ((x: number, z: number, y: number) => number | null) | null): number {
    const h = floorAt ? floorAt(p.x, p.z, this.at.y) : null;
    return h !== null && Math.abs(h - this.at.y) < 1.3 * scale ? h : this.at.y;
  }

  private lift(l: Leg, span: number): void { l.from.copy(l.foot); l.u = 0; l.span = span; l.asked = 0; }

  private spring(dt: number): void {
    const g = this.give;
    for (let left = Math.min(dt, 0.1); left > 0; left -= 1 / 120) {
      const h = Math.min(left, 1 / 120);
      for (let i = 0; i < 6; i++) {
        const w = i === 5 ? 15 : 21; // the tail end is slow
        g[i + 6] += (-w * w * g[i] - 0.9 * w * g[i + 6]) * h;
        g[i] = cap(g[i] + g[i + 6] * h, i < 3 ? 0.35 : 0.6);
      }
    }
  }

  /** Three bones to one place, all in the upright plane through hip and foot, so that no knee can flip. */
  private reach(l: Leg): void {
    const [a, b, c] = l.long, R = this.body.quaternion;
    _hip.copy(l.hip).applyQuaternion(R).add(this.body.position);
    _tip.copy(l.tip);
    // A foot that comes close under its hip keeps the leg's own way out.
    _o.copy(l.out).applyQuaternion(R).setY(0).multiplyScalar(0.05).add(_n.subVectors(_tip, _hip).setY(0)).normalize();
    _last.copy(_o).multiplyScalar(l.toe[0]).addScaledVector(UP, l.toe[1] * (1 - 0.6 * Math.min(1, l.up))).normalize();
    const full = (a + b) * 0.985;
    if (_ankle.copy(_tip).addScaledVector(_last, -c).distanceTo(_hip) > full) {
      // Stretched, its last bone swings into line with the leg.
      _n.subVectors(_tip, _hip).normalize();
      _knee.copy(_last);
      let lo = 0, hi = 1;
      for (let i = 0; i < 7; i++) {
        const k = (lo + hi) / 2;
        _last.lerpVectors(_knee, _n, k).normalize();
        if (_ankle.copy(_tip).addScaledVector(_last, -c).distanceTo(_hip) > full) lo = k; else hi = k;
      }
      _last.lerpVectors(_knee, _n, hi).normalize();
      _ankle.copy(_tip).addScaledVector(_last, -c);
    }
    _ankle.sub(_hip);
    const L = Math.min(full, Math.max(Math.abs(a - b) + 0.01, _ankle.length()));
    _p.copy(_ankle).normalize();
    _n.set(-_o.z, 0, _o.x);
    _n.addScaledVector(_p, -_n.dot(_p)).normalize();
    const ca = cap((a * a + L * L - b * b) / (2 * a * L), 1);
    _knee.crossVectors(_n, _p).multiplyScalar(a * Math.sqrt(1 - ca * ca)).addScaledVector(_p, a * ca);
    _ankle.copy(_p).multiplyScalar(L).sub(_knee);
    _b.copy(R).invert();
    const { bones, rest, shut } = l;
    for (let i = 0; i < 3; i++) {
      framed(i === 0 ? _knee : i === 1 ? _ankle : _last, _n, _q).multiply(rest[i]);
      bones[i].quaternion.copy(_b).multiply(_q);
      _b.copy(_q).invert();
      if (shut > 0) bones[i].quaternion.slerp(_a.setFromAxisAngle(_z.crossVectors(UP, l.out), SHUT[i] + 0.12 * ((l.pair * 5 + l.side) % 3)), Math.min(1, shut));
    }
  }
}

/** A dead leg closes like a finger: each bone's turn, radians. */
const SHUT = [1.1, 0.5, 1.05] as const;
