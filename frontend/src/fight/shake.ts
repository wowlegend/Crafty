// shake.ts: what a blow does to the view. The camera hangs on springs and a blow pushes it the way the weapon went: it turns with the cut,
// leans into it and comes home. Only a heavy one rattles it as well. Nothing here is random: the same blow moves the view the same way.
import type { Vec3 } from './types.ts';

/** Off the view's own place and way: metres right, up and ahead; radians yaw (left +), pitch (up +), roll (left +); and degrees of field. */
export interface Off { x: number; y: number; z: number; yaw: number; pitch: number; roll: number; fov: number }
const KEYS = ['x', 'y', 'z', 'yaw', 'pitch', 'roll', 'fov'] as const;
// How fast each swings and how soon it settles.
const W = { x: 24, y: 26, z: 22, yaw: 23, pitch: 25, roll: 21, fov: 17 }, Z = { x: 0.55, y: 0.5, z: 0.6, yaw: 0.52, pitch: 0.5, roll: 0.45, fov: 0.7 };

/** How hard a blow throws the view, by its force, 0 to 5. */
const LANDS = [0, 0.5, 0.8, 1.35, 1.9, 2.6];

export class Shake {
  readonly off: Off = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, fov: 0 };
  private vel: Off = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, fov: 0 };
  private rattle = { size: 0, ms: 0, last: 95 };
  private own: Off = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, fov: 0 };
  /** 0 for a player who wants none. */
  amount = 1;
  /** Who else feels a blow: the motors of a controller, the low one and the high one, 0 to 1, for so many ms (input/gamepad.ts). */
  felt: ((strong: number, weak: number, ms: number) => void) | null = null;

  kick(k: Partial<Off>) { for (const n of KEYS) this.vel[n] += (k[n] ?? 0) * W[n] * 1.9; }

  /** An edge that went `dir` (in the view's own space: x right, y up, z ahead) landed with `force`: a graze, or a blow on a great body, comes with a part of one. */
  land(dir: Vec3, force: number) {
    const i = Math.min(4, Math.floor(force)), f = LANDS[i] + (LANDS[i + 1] - LANDS[i]) * (force - i);
    this.kick({ x: dir.x * 0.022 * f, y: dir.y * 0.02 * f, z: 0.03 * f, yaw: -dir.x * 0.017 * f, pitch: dir.y * 0.02 * f - 0.004 * f, roll: -dir.x * 0.021 * f, fov: -1.5 * f });
    if (force >= 3) this.rattle = { size: Math.max(this.rattle.size, 0.0035 * f), ms: 0, last: 95 };
    if (this.amount > 0) this.felt?.(force >= 3 ? 0.3 * f * this.amount : 0.1 * f * this.amount, 0.35 * f * this.amount, 45 + 40 * f);
  }
  /** A great blow is being held for, and has reached a stage: the view starts, and the hand feels it, more each time. */
  gathers(stage: number) {
    this.kick({ fov: -1.1 * stage, z: 0.012 * stage, y: -0.006 * stage });
    if (stage === 3) this.rattle = { size: Math.max(this.rattle.size, 0.0024), ms: 0, last: 110 };
    if (this.amount > 0) this.felt?.(0.16 * stage * this.amount, 0.3 * stage * this.amount, 40 + 40 * stage);
  }
  /** It is let go: the view, which had drawn in, springs back out of the way of it. */
  unleash(stage: number) {
    this.kick({ fov: 2.2 * stage, z: -0.02 * stage, roll: 0.006 * stage });
    if (this.amount > 0) this.felt?.(0.2 * stage * this.amount, 0.2 * stage * this.amount, 70 + 30 * stage);
  }
  /** One's own body is struck: thrown the way the blow went. */
  hurt(dir: Vec3, force: number) {
    const f = [0, 0.7, 1, 1.5, 2, 2.6][force] ?? 1;
    this.kick({ x: dir.x * 0.07 * f, y: -0.03 * f, z: dir.z * 0.09 * f, yaw: -dir.x * 0.045 * f, pitch: dir.z * -0.05 * f, roll: -dir.x * 0.06 * f, fov: 2.2 * f });
    this.rattle = { size: 0.006 * f, ms: 0, last: 95 };
    if (this.amount > 0) this.felt?.(0.45 * f * this.amount, 0.3 * f * this.amount, 90 + 60 * f);
  }
  /** The ground, or something that burst near: `weight` as the game's other shakes count it, 0.4 a spell, 1 a blow, 2 a giant's foot. */
  quake(weight: number, right = 0, ahead = 0) {
    this.kick({ x: right * 0.03 * weight, y: -0.028 * weight, z: ahead * 0.04 * weight, pitch: -0.011 * weight, roll: right * 0.014 * weight, fov: 1.1 * weight });
    this.rattle = { size: Math.max(this.rattle.size * Math.exp(-this.rattle.ms / this.rattle.last), 0.0055 * weight), ms: 0, last: 90 + 90 * weight };
    if (this.amount > 0) this.felt?.(0.3 * weight * this.amount, 0.12 * weight * this.amount, 60 + 90 * weight);
  }

  step(dt: number): Off {
    const n = Math.max(1, Math.ceil(dt / 0.006)), h = dt / n;
    for (let i = 0; i < n; i++) for (const k of KEYS) {
      this.vel[k] += (-W[k] * W[k] * this.off[k] - 2 * Z[k] * W[k] * this.vel[k]) * h;
      this.off[k] += this.vel[k] * h;
    }
    const r = this.rattle, o = this.own, a = this.amount;
    r.ms += dt * 1000;
    const s = r.size * Math.exp(-r.ms / r.last);
    for (const k of KEYS) o[k] = this.off[k] * a;
    o.yaw += s * Math.sin(r.ms * 0.19) * a; o.pitch += s * Math.sin(r.ms * 0.23 + 1.1) * a; o.y += s * 1.4 * Math.sin(r.ms * 0.27) * a;
    return o;
  }
}
