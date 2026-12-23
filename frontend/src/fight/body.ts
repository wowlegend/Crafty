// body.ts: how a fighter's body goes from one frame to the next. It takes the move it is in (or its stance), carries the last pose into the
// next so nothing jumps, keeps its feet where they stand until they have to step, and bends to the blows that meet it: which way,
// how hard and where on the body they land is all in the bend.
import { P, makePose, type Foot, type Pose, type Rig } from './rig.ts';
import { readOne, readTrack } from './track.ts';
import type { Stand } from './contact.ts';
import type { Move, Track, Vec3 } from './types.ts';

export interface Stance {
  right: readonly number[]; left: readonly number[]; hips: readonly number[]; chest: readonly number[];
  feet: { L: readonly number[]; R: readonly number[] };
}
/** What the body is about this frame. */
export interface Doing {
  move: Move | null;
  ms: number;
  /** Its ground speed, body space, metres a second. */
  vx: number; vz: number;
  /** 0 standing firm to 1 out on its feet. */
  reeling?: number;
}

interface Plant { x: number; y: number; z: number; yaw: number; heel: number; x0: number; z0: number; yaw0: number; t: number; ms: number; tx: number; tz: number; tyaw: number }

const TAU = Math.PI * 2;
const wrap = (a: number) => a - TAU * Math.floor((a + Math.PI) / TAU);
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const ease = (u: number) => u * u * (3 - 2 * u);
/** How long the last pose takes to give way to a new move, ms. */
const BLEND_MS = 110;

// How each part of the pose answers a blow: how fast it swings and how soon it settles.
const SPRING: [from: number, n: number, w: number, z: number][] = [
  [P.hips, 3, 9.5, 0.7], [P.turn, 3, 9.5, 0.6], [P.chest, 3, 11, 0.42], [P.head, 3, 14, 0.32], [P.right, 3, 9.5, 0.45], [P.left, 3, 9, 0.42],
];

export class Body {
  readonly rig: Rig;
  readonly stance: Stance;
  readonly out: Pose = makePose();
  readonly feet: { L: Foot; R: Foot } = { L: { x: 0, y: 0, z: 0, yaw: 0, heel: 0 }, R: { x: 0, y: 0, z: 0, yaw: 0, heel: 0 } };
  /** The breath and the sway of someone who waits. */
  life = 1;
  private readonly want: Pose = makePose();
  private readonly left: Pose = makePose(); // what is left of the last pose
  private readonly off: Pose = makePose();
  private readonly vel: Pose = makePose();
  private was: Move | null = null;
  private wasMs = 0;
  private since = 1e9;
  private readonly plant: { L: Plant; R: Plant };
  private edge = { x: 0, y: -0.4, z: 0.9 };
  private edgeL = { x: 0, y: -0.4, z: 0.9 };
  private clock = Math.random() * 10;
  private shiver = { x: 0, z: 0, ms: 0, size: 0 };
  private started = false;
  /** The ground under a foot. */
  floorAt: (x: number, z: number) => number = () => 0;

  constructor(rig: Rig, stance: Stance) {
    this.rig = rig;
    this.stance = stance;
    const p = (): Plant => ({ x: 0, y: 0, z: 0, yaw: 0, heel: 0, x0: 0, z0: 0, yaw0: 0, t: 1, ms: 200, tx: 0, tz: 0, tyaw: 0 });
    this.plant = { L: p(), R: p() };
  }

  /** Stands it at `s` at once, both feet down. */
  place(s: Stand) {
    for (const f of ['L', 'R'] as const) {
      const pl = this.plant[f], k = this.stance.feet[f];
      this.toWorld(s, k[0], k[1], pl);
      pl.yaw = s.yaw + k[2]; pl.t = 1; pl.y = this.floorAt(pl.x, pl.z);
    }
    this.started = true;
  }

  private toWorld(s: Stand, x: number, z: number, out: { x: number; z: number }) {
    const c = Math.cos(s.yaw), n = Math.sin(s.yaw);
    out.x = s.x + x * c + z * n; out.z = s.z - x * n + z * c;
  }

  /** A blow of `force` meets it at `at` going `dir`, both in its own body space. It is bent most of the way at once, so the instant the two
   *  are held is the picture of the blow, and it swings the rest when it is let go. */
  strike(dir: Vec3, at: Vec3, force: number) {
    const { off, vel } = this;
    const f = 0.55 + 0.45 * force;
    const h = clamp((at.y - 0.3) / 1.4, 0, 1);
    const kick = (i: number, v: number) => { vel[i] += v; off[i] += v * 0.034; };
    kick(0, dir.x * 1.1 * f); kick(2, dir.z * 1.1 * f); kick(1, -0.5 * f);
    // About the body's own middle: a blow high up tips the chest, one at the side of it turns the chest round.
    const spin = clamp((at.z * dir.x - at.x * dir.z) * 5, -1, 1);
    kick(P.turn, spin * 2.2 * f);
    kick(P.turn + 1, dir.z * 1.4 * f * h); kick(P.turn + 2, -dir.x * 1.4 * f * h);
    kick(P.chest, (spin * 7.5 + dir.x * 2.5) * f);
    kick(P.chest + 1, (dir.z * 5.4 + Math.max(0, -dir.y) * 4.2) * f * (0.4 + h)); kick(P.chest + 2, -dir.x * 5 * f * (0.4 + h));
    // A head that is struck goes; one whose body is struck stays behind a moment.
    const head = at.y > 1.5 ? 1 : -0.7;
    kick(P.head, spin * 9 * f * head); kick(P.head + 1, (dir.z * 7 - dir.y * 5) * f * head); kick(P.head + 2, -dir.x * 7.5 * f * head);
    for (const i of [P.right, P.left]) { kick(i, (dir.x * 2 + (i === P.left ? 0.9 : -0.9)) * f); kick(i + 1, 1.5 * f); kick(i + 2, (0.9 - dir.z * 0.6) * f); }
    this.shiver.x = dir.x; this.shiver.z = dir.z; this.shiver.ms = 0; this.shiver.size = 0.014 + 0.007 * force;
  }

  /** One frame: `dt` seconds of the fighter's own clock; `real` of the world's, for what shakes while it is held. */
  update(dt: number, real: number, s: Stand, d: Doing, look: Vec3 | null) {
    if (!this.started) this.place(s);
    const { want, out, left, off, vel } = this, ms = d.ms;
    this.clock += dt;
    // Into a new move from wherever the last one had got to.
    if (d.move !== this.was || (d.move && ms < this.wasMs)) {
      for (let i = 0; i < P.size; i++) left[i] = out[i] - off[i];
      this.since = 0;
      this.was = d.move;
    }
    this.since += dt * 1000;
    const m = d.move;
    if (m) {
      readTrack(m.drawn.hips, ms, want, P.hips);
      readTrack(m.drawn.chest, ms, want, P.chest);
      if (m.drawn.head) readTrack(m.drawn.head, ms, want, P.head); else want.fill(0, P.head, P.head + 3);
      readTrack(m.path, ms, want, P.right);
      this.edgeOf(m, ms, P.rightEdge, this.edge, m.path);
      if (m.drawn.left === 'grip') { this.stand(P.left, this.stance.left); want[P.grip] = 1; } else { readTrack(m.drawn.left, ms, want, P.left); want[P.grip] = 0; this.edgeOf(m, ms, P.leftEdge, this.edgeL, m.drawn.left); }
    } else this.idle(d);
    this.wasMs = ms;
    // What is left of the last pose fades out.
    if (this.since < BLEND_MS) {
      const w = 1 - ease(this.since / BLEND_MS);
      if (this.since === dt * 1000) for (let i = 0; i < P.size; i++) left[i] -= want[i];
      for (let i = 0; i < P.size; i++) out[i] = want[i] + left[i] * w;
    } else out.set(want);
    // Blows.
    if (dt > 0) {
      for (const [from, n, w, z] of SPRING) {
        for (let i = from; i < from + n; i++) {
          vel[i] += (-w * w * off[i] - 2 * z * w * vel[i]) * dt;
          off[i] += vel[i] * dt;
        }
      }
    }
    for (let i = 0; i < P.size; i++) out[i] += off[i];
    // The arms go with the back they hang from.
    const yaw = (off[P.chest] + off[P.turn]) * 0.8, pitch = (off[P.chest + 1] + off[P.turn + 1]) * 0.7, roll = (off[P.chest + 2] + off[P.turn + 2]) * 0.7, mid = this.rig.hipY + 0.12;
    if (Math.abs(yaw) + Math.abs(pitch) + Math.abs(roll) > 1e-3) {
      const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
      for (let i = P.right; i < P.grip; i += 3) {
        const at = i === P.right || i === P.left ? mid : 0;
        const x = out[i] * cy + out[i + 2] * sy, z = out[i + 2] * cy - out[i] * sy, y = out[i + 1] - at;
        const y1 = y * cp - z * sp, z1 = z * cp + y * sp;
        out[i] = x * cr - y1 * sr; out[i + 1] = x * sr + y1 * cr + at; out[i + 2] = z1;
      }
    }
    if (this.shiver.size > 0) {
      this.shiver.ms += real * 1000;
      const k = this.shiver.size * Math.exp(-this.shiver.ms / 110) * Math.sin(this.shiver.ms * 0.21);
      if (this.shiver.ms > 420) this.shiver.size = 0;
      out[0] += this.shiver.x * k; out[2] += this.shiver.z * k;
      for (const i of [P.right, P.left]) { out[i] += this.shiver.x * k * 1.6; out[i + 2] += this.shiver.z * k * 1.6; }
    }
    this.walk(dt, s, d);
    let to: Vec3 | null = null;
    if (look) {
      const dx = look.x - s.x, dz = look.z - s.z, c = Math.cos(s.yaw), n = Math.sin(s.yaw);
      to = { x: dx * c - dz * n, y: look.y - s.y, z: dx * n + dz * c };
    }
    this.rig.pose(out, this.feet, to);
  }

  private stand(i: number, k: readonly number[]) { for (let v = 0; v < k.length; v++) this.want[i + v] = k[v]; }

  private idle(d: Doing) {
    const { want, stance: st } = this, t = this.clock, r = d.reeling ?? 0, k = this.life;
    this.stand(P.hips, st.hips); this.stand(P.chest, st.chest); this.stand(P.right, st.right); this.stand(P.left, st.left);
    want.fill(0, P.head, P.head + 3);
    want[P.grip] = 0;
    const b = Math.sin(t * 2.1) * k;
    want[1] += 0.008 * b; want[P.chest + 1] += 0.022 * b; want[P.right + 1] += 0.012 * b; want[P.left + 1] += 0.014 * Math.sin(t * 2.1 - 0.5) * k;
    want[0] += 0.02 * Math.sin(t * 1.05) * k; want[P.turn + 2] += 0.02 * Math.sin(t * 1.05) * k;
    if (r > 0) {
      want[1] -= 0.1 * r; want[P.chest + 1] += 0.4 * r; want[P.chest + 2] += 0.22 * r * Math.sin(t * 3.1); want[P.chest] += 0.3 * r * Math.sin(t * 2.3);
      want[P.head + 1] += 0.35 * r; want[P.head + 2] += 0.3 * r * Math.sin(t * 3.1 - 0.7);
      want[P.right + 1] -= 0.25 * r; want[P.left + 1] -= 0.3 * r; want[0] += 0.06 * r * Math.sin(t * 3.1);
    }
    for (const i of [P.rightEdge, P.leftEdge]) { const e = i === P.rightEdge ? this.edge : this.edgeL; e.x *= 0.9; e.y += (-0.45 - e.y) * 0.1; e.z += (0.9 - e.z) * 0.1; want[i] = e.x; want[i + 1] = e.y; want[i + 2] = e.z; }
  }

  /** The edge leads the way the blade is going; while it is hardly moving it stays as it was. */
  private edgeOf(m: Move, ms: number, i: number, e: Vec3, path: Track | Move['path']) {
    const a = _a, b = _b, reach = m.edge[1];
    readTrack(path, Math.max(0, ms - 7), a); readTrack(path, ms + 7, b);
    let x = b[0] - a[0] + (b[3] - a[3]) * reach, y = b[1] - a[1] + (b[4] - a[4]) * reach, z = b[2] - a[2] + (b[5] - a[5]) * reach;
    const n = Math.hypot(this.want[i - 3], this.want[i - 2], this.want[i - 1]) || 1, dx = this.want[i - 3] / n, dy = this.want[i - 2] / n, dz = this.want[i - 1] / n;
    const along = x * dx + y * dy + z * dz;
    x -= dx * along; y -= dy * along; z -= dz * along;
    const v = Math.hypot(x, y, z);
    // Either side of a blade is an edge: the nearer one leads.
    const k = clamp((v / 0.014 - 1.2) / 6, 0, 0.5), side = x * e.x + y * e.y + z * e.z < 0 ? -1 : 1;
    if (k > 0) { e.x += ((side * x) / v - e.x) * k; e.y += ((side * y) / v - e.y) * k; e.z += ((side * z) / v - e.z) * k; }
    this.want[i] = e.x; this.want[i + 1] = e.y; this.want[i + 2] = e.z;
  }

  /** The feet: where the move sends them, or a step whenever the body has left one behind. */
  private walk(dt: number, s: Stand, d: Doing) {
    const m = d.move, ms = d.ms, dms = dt * 1000;
    for (const f of ['L', 'R'] as const) {
      const p = this.plant[f], k = this.stance.feet[f];
      let sent = false;
      if (m) {
        for (const [from, to, side, x, z] of m.drawn.feet) {
          if (side !== f || ms < from || ms >= to) continue;
          sent = true;
          const ahead = readOne(m.step, to) - readOne(m.step, ms);
          if (ms - dms < from || p.t >= 1) { p.x0 = p.x; p.z0 = p.z; p.yaw0 = p.yaw; p.t = 0; p.ms = to - ms + 1e-3; }
          this.toWorld(s, x, z + ahead, _w);
          p.tx = _w.x; p.tz = _w.z;
          p.tyaw = s.yaw + (z > 0 ? k[2] * 0.25 : k[2]);
        }
      }
      if (!sent && p.t >= 1) {
        const lead = 0.13;
        this.toWorld(s, k[0] + d.vx * lead + (d.reeling ? 0.07 * Math.sin(this.clock * 3) * (f === 'L' ? 1 : -1) : 0), k[1] + d.vz * lead, _w);
        const gone = Math.hypot(_w.x - p.x, _w.z - p.z), other = this.plant[f === 'L' ? 'R' : 'L'];
        const speed = Math.hypot(d.vx, d.vz), turned = Math.abs(wrap(s.yaw + k[2] - p.yaw));
        const holds = m && ms < m.next ? 0.75 : 0.17;
        if ((gone > holds || turned > 0.7) && (other.t >= 1 || other.t > 0.75)) {
          p.x0 = p.x; p.z0 = p.z; p.yaw0 = p.yaw; p.t = 0; p.ms = clamp(260 - speed * 28, 130, 260);
        }
      } else if (!sent) {
        this.toWorld(s, k[0] + d.vx * 0.1, k[1] + d.vz * 0.1, _w);
        p.tx = _w.x; p.tz = _w.z; p.tyaw = s.yaw + k[2];
      }
      let lift = 0, heel = 0;
      if (p.t < 1) {
        p.t = Math.min(1, p.t + dms / p.ms);
        const u = ease(p.t), far = Math.hypot(p.tx - p.x0, p.tz - p.z0);
        p.x = p.x0 + (p.tx - p.x0) * u; p.z = p.z0 + (p.tz - p.z0) * u; p.yaw = p.yaw0 + wrap(p.tyaw - p.yaw0) * u;
        lift = Math.sin(Math.PI * p.t) * clamp(0.04 + far * 0.16, 0.04, 0.16);
        heel = Math.sin(Math.PI * Math.min(1, p.t * 1.6)) * 0.55 * clamp(far * 1.6, 0.2, 1) * (p.t < 0.625 ? 1 : 0);
      }
      // A leg is only so long: a foot the body has run away from is dragged after it on its toes.
      this.toWorld(s, this.out[0] + (f === 'L' ? 0.09 : -0.09), this.out[2], _w);
      const gx = p.x - _w.x, gz = p.z - _w.z, gap = Math.hypot(gx, gz), most = this.rig.hipY * (m && m.drawn.hips.some((h) => h[2] < -0.22) ? 0.78 : 0.62);
      if (gap > most && p.t >= 1) { p.x = _w.x + (gx / gap) * most; p.z = _w.z + (gz / gap) * most; }
      const floor = this.floorAt(p.x, p.z);
      p.y += (floor - p.y) * (p.t < 1 ? 0.3 : 1);
      const out = this.feet[f], c = Math.cos(s.yaw), n = Math.sin(s.yaw), dx = p.x - s.x, dz = p.z - s.z;
      out.down = p.t >= 1 ? 1 : clamp(Math.max(1 - p.t * 5, p.t * 3.2 - 2.2), 0, 1);
      out.x = dx * c - dz * n; out.z = dx * n + dz * c; out.y = p.y - s.y + lift; out.yaw = p.yaw - s.yaw;
      // A foot left behind goes up on its toes.
      const behind = this.out[2] - out.z;
      out.heel += (Math.max(heel, clamp((behind - 0.26) * 1.9, 0, 0.95)) - out.heel) * (dt > 0 ? 0.5 : 0);
    }
  }
}
const _a = [0, 0, 0, 0, 0, 0], _b = [0, 0, 0, 0, 0, 0];
const _w = { x: 0, z: 0 };
