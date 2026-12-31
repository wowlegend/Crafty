// cloak.ts: a cloak that is cloth, for the price of nine joints. The model hangs three columns of joints in it (scripts/art/sculpt/cast/_wear.py
// Cloak); their ends are weights on threads here: they fall, drag in the air, keep their distance from one another and stay off the
// legs, and the joints then point at them. So it streams from a run, wraps a turn, lifts off a leap and settles.
import * as THREE from 'three';

/** What the model says: the joints of each column from the top, and from the last of each to its hem. */
export interface CloakSpec { columns: string[][]; hems: [number, number, number][]; /** How much thicker its wearer is than BODY says. */ stout?: number }

/** A step is no longer than this, and a frame takes as many of one length as fill it: what is left over for the next frame would have the shoulders go on without the cloth. */
const STEP_S = 1 / 90, MOST = 4;
const FALL = 13;          // m/s2: heavy wool, so it is down again soon
const AIR = 1.35;         // a second: how fast the air takes its speed to the wind's
const HOLD = [26, 9, 3];  // a second squared: how much each row wants the shape it was cut in
const SWAY = 3.2;         // a second: how fast it leaves off swinging against its wearer
const QUICK = 14;         // m/s past its wearer: no thread goes faster
const RISE = 1.6;         // and none goes up faster: wool has no whip in it
const SLACK = 1.12, CREASE = 0.62; // two columns may be this much further apart than they were cut, or nearer
/** What it lies on: from this joint to that one, so thick. */
const BODY: readonly (readonly [string, string, number])[] = [['hips', 'chest', 0.18], ['thigh_L', 'shin_L', 0.13], ['thigh_R', 'shin_R', 0.13], ['shin_L', 'foot_L', 0.095], ['shin_R', 'foot_R', 0.095]];

interface Knot { bone: THREE.Object3D; arm: THREE.Vector3; long: number; p: THREE.Vector3; was: THREE.Vector3; rest: THREE.Vector3; hold: number }
const _q = new THREE.Quaternion(), _up = new THREE.Quaternion(), _turn = new THREE.Quaternion();
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _at = new THREE.Vector3(), _s = new THREE.Vector3(), _go = new THREE.Vector3(), _f = new THREE.Vector3();

export class Cloak {
  private readonly columns: Knot[][];
  private readonly tops: { now: THREE.Vector3; was: THREE.Vector3 }[];
  private readonly across: { a: Knot; b: Knot; long: number }[] = [];
  private readonly body: { a: THREE.Object3D; b: THREE.Object3D; r: number; p: THREE.Vector3; q: THREE.Vector3 }[] = [];
  private readonly root: THREE.Object3D;
  private awake = false;
  /** How long the last step was. */
  private h = 0;
  private clock = 0;

  constructor(root: THREE.Object3D, { columns, hems, stout = 1 }: CloakSpec) {
    this.root = root;
    const at = (n: string) => root.getObjectByName(n)!;
    this.columns = columns.map((names, c) => names.map((n, i) => {
      const arm = i + 1 < names.length ? at(names[i + 1]).position.clone() : new THREE.Vector3(...hems[c]);
      return { bone: at(n), arm, long: arm.length(), p: new THREE.Vector3(), was: new THREE.Vector3(), rest: new THREE.Vector3(), hold: HOLD[Math.min(i, HOLD.length - 1)] };
    }));
    this.tops = columns.map(() => ({ now: new THREE.Vector3(), was: new THREE.Vector3() }));
    // As it was cut: every joint without a turn of its own.
    const cut = columns.map((names, c) => { const p = at(names[0]).position.clone(); return this.columns[c].map((k) => p.add(k.arm).clone()); });
    for (let c = 0; c + 1 < columns.length; c++) for (let i = 0; i < columns[c].length; i++) this.across.push({ a: this.columns[c][i], b: this.columns[c + 1][i], long: cut[c][i].distanceTo(cut[c + 1][i]) });
    for (const [a, b, r] of BODY) if (at(a) && at(b)) this.body.push({ a: at(a), b: at(b), r: r * stout, p: new THREE.Vector3(), q: new THREE.Vector3() });
  }

  /** `dt` seconds of its wearer's own time. The world matrices under the root must be current, with every joint of the cloak at rest. */
  step(dt: number): void {
    const size = _s.setFromMatrixColumn(this.root.matrixWorld, 0).length(), floor = this.root.matrixWorld.elements[13] + 0.04 * size;
    this.columns.forEach((col, c) => {
      const t = this.tops[c];
      t.was.copy(t.now);
      t.now.setFromMatrixPosition(col[0].bone.matrixWorld);
      for (const k of col) k.rest.copy(k.arm).applyMatrix4(k.bone.matrixWorld);
    });
    _f.setFromMatrixColumn((this.body[0]?.a ?? this.root).matrixWorld, 2).normalize();
    for (const b of this.body) { b.p.setFromMatrixPosition(b.a.matrixWorld); b.q.setFromMatrixPosition(b.b.matrixWorld); }
    if (!this.awake || this.tops[0].now.distanceToSquared(this.tops[0].was) > 4) {
      this.awake = true;
      for (const t of this.tops) t.was.copy(t.now);
      for (const col of this.columns) for (const k of col) { k.p.copy(k.rest); k.was.copy(k.rest); }
    }
    if (dt <= 0) { this.point(); return; }
    const all = Math.ceil(dt / STEP_S - 1e-6), steps = Math.min(all, MOST), before = this.h;
    this.h = dt / all;
    // Where a thread was says how fast it goes, so a step of another length asks for another place.
    if (before) for (const col of this.columns) for (const k of col) k.was.sub(k.p).multiplyScalar(this.h / before).add(k.p);
    // A slow picture leaves some of the time out: what its wearer went in that, the whole cloak is carried.
    if (all > steps) this.columns.forEach((col, c) => {
      const t = this.tops[c];
      _a.copy(t.now).sub(t.was).multiplyScalar(1 - steps / all);
      t.was.add(_a);
      for (const k of col) { k.p.add(_a); k.was.add(_a); }
    });
    _go.copy(this.tops[0].now).sub(this.tops[0].was).divideScalar(steps * this.h);
    for (let n = 1; n <= steps; n++) this.swing(size, floor, n / steps);
    this.point();
  }

  private swing(size: number, floor: number, u: number): void {
    const { h } = this, t = this.clock += h, keep = Math.exp(-AIR * h), ease = Math.exp(-SWAY * h);
    // A breath of wind, so it is never quite still.
    const windX = 0.35 * Math.sin(t * 0.9) + 0.2 * Math.sin(t * 2.3 + 1), windZ = 0.3 * Math.sin(t * 0.7 + 2);
    for (let c = 0; c < this.columns.length; c++) for (const k of this.columns[c]) {
      const { p, was, rest } = k, flap = Math.sin(t * 11 + c * 2.1) * 0.5;
      const over = ease * Math.min(1, QUICK * h / Math.max(1e-6, Math.hypot(p.x - was.x - _go.x * h, p.y - was.y - _go.y * h, p.z - was.z - _go.z * h)));
      const vx = _go.x + ((p.x - was.x) / h - _go.x) * over, vy = Math.min(_go.y + RISE, _go.y + ((p.y - was.y) / h - _go.y) * over), vz = _go.z + ((p.z - was.z) / h - _go.z) * over, fast = Math.min(1, Math.hypot(vx, vz) / 8) * 9;
      was.copy(p);
      // At a run the air catches it, and it flutters across the way it goes.
      p.x += (windX + (vx - windX) * keep) * h + ((rest.x - p.x) * k.hold + vz * 0.12 * flap * fast) * h * h;
      p.y += vy * keep * h + ((rest.y - p.y) * k.hold * 0.5 - FALL * size) * h * h;
      p.z += (windZ + (vz - windZ) * keep) * h + ((rest.z - p.z) * k.hold - vx * 0.12 * flap * fast) * h * h;
    }
    for (let i = 0; i < 3; i++) {
      for (const { a, b, long } of this.across) {
        const d = _a.copy(b.p).sub(a.p).length(), most = long * SLACK * size, least = long * CREASE * size;
        if (d < 1e-5 || (d <= most && d >= least)) continue;
        _a.multiplyScalar(((d > most ? d - most : d - least) / d) * 0.5);
        a.p.add(_a); b.p.sub(_a);
      }
      for (const b of this.body) for (const col of this.columns) for (const k of col) {
        _a.copy(b.q).sub(b.p); _b.copy(k.p).sub(b.p);
        const f = Math.max(0, Math.min(1.1, _b.dot(_a) / Math.max(1e-6, _a.lengthSq())));
        _b.addScaledVector(_a, -f);
        const d = _b.length(), r = b.r * size;
        if (d >= r) continue;
        // Out the way it was cut to hang, so a leg that swings back lifts it and never comes through.
        if (d < 1e-4) _b.copy(k.rest).sub(b.p);
        _c.copy(k.rest).sub(b.p).addScaledVector(_a, -f).setY(0).normalize();
        if (_b.dot(_c) < 0) _b.addScaledVector(_c, -2 * _b.dot(_c));
        k.p.addScaledVector(_b.normalize(), r - Math.min(d, r));
      }
      // It hangs behind the back: the middle never swings through between the legs, the sides never far round the front.
      if (this.body.length) for (let c = 0; c < this.columns.length; c++) for (const k of this.columns[c]) {
        const ahead = _a.copy(k.p).sub(this.body[0].p).dot(_f) - (c && c < this.columns.length - 1 ? -0.1 : 0.12) * size;
        if (ahead > 0) k.p.addScaledVector(_f, -ahead);
      }
      this.columns.forEach((col, c) => {
        _at.lerpVectors(this.tops[c].was, this.tops[c].now, u);
        for (const k of col) {
          if (k.p.y < floor) k.p.y = floor;
          _a.copy(k.p).sub(_at);
          k.p.copy(_at).addScaledVector(_a.normalize(), k.long * size);
          _at.copy(k.p);
        }
      });
    }
  }

  /** Turn each joint so that the next one, or its hem, is where its thread's end is. */
  private point(): void {
    for (let c = 0; c < this.columns.length; c++) {
      const col = this.columns[c];
      col[0].bone.parent!.getWorldQuaternion(_up);
      _at.copy(this.tops[c].now);
      for (const k of col) {
        _d.copy(k.arm).applyQuaternion(_up).normalize();
        _turn.setFromUnitVectors(_d, _a.copy(k.p).sub(_at).normalize());
        _q.copy(_up).invert().multiply(_turn).multiply(_up);
        k.bone.quaternion.copy(_q);
        _up.multiply(_q);
        _at.copy(k.p);
      }
    }
  }
}
