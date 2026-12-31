// heroLife.ts: the hero's own body. It lives by motion/life.ts, as a friend's does: it stands, runs, leaps, swims, hangs, rides, casts and digs. A
// fight's move has it whole for as long as it lasts, on the fighter's own clock, which a blow stops.
import * as THREE from 'three';
import { castPlay } from '../motion/casts.ts';
import { LivingBody, type Told } from '../motion/life.ts';
import type { Motion } from '../motion/pack.ts';
import { bonesOf, type Bend, type Bones } from './bend.ts';
import type { Fighter } from './fighter.ts';
import { filled } from './charge.ts';
import type { Deed } from './hero.ts';
import type { Move } from './types.ts';

const _q = new THREE.Quaternion(), _e = new THREE.Euler();

export class HeroLife {
  readonly body: LivingBody;
  private readonly bend: Bend;
  private readonly bones: Bones;
  private was: Move | null = null;
  private wasMs = 0;
  private deed: Deed | null = null;
  private fell = false;

  constructor(root: THREE.Object3D, motion: Motion, bend: Bend) {
    this.body = new LivingBody(root, motion, root.scale.x);
    this.bend = bend;
    this.bones = bonesOf(root);
  }

  private wound = 0;
  private quivers = 0;
  /** A great blow that is held for draws the body further round and down the more there is in it, and it shakes with it; let go, all of that is in the swing. */
  private windsUp(full: number, real: number) {
    this.wound += (full - this.wound) * (1 - Math.exp(-real * (full ? 12 : 24)));
    const w = this.wound, { bones } = this;
    if (w < 0.01) { this.wound = 0; return; }
    this.quivers += real;
    const t = this.quivers, shake = Math.max(0, w - 0.3) * 0.014, turn = (b: THREE.Object3D | undefined, x: number, y: number, z: number) => b?.quaternion.premultiply(_q.setFromEuler(_e.set(x, y, z, 'YXZ')));
    turn(bones.spine, 0.07 * w, -0.13 * w + Math.sin(t * 61) * shake * 0.5, 0);
    turn(bones.chest, 0.05 * w + Math.sin(t * 73 + 1) * shake, -0.16 * w + Math.sin(t * 67) * shake, 0);
    turn(bones.neck, -0.04 * w, 0.11 * w, 0); turn(bones.head, -0.06 * w, 0.14 * w, 0); // the eyes stay on whom it is for
  }

  /** One frame. `dt`: seconds of the fighter's own clock, `real` of the world's; `now` the world's, ms. `gathers`: the stance of the great spell that is held for. */
  step(dt: number, real: number, now: number, me: Fighter, told: Told, wears: string | null, deed: Deed | null, alive: boolean, gathers: string | null = null) {
    const { body } = this, m = alive ? me.move : null;
    if (!alive) {
      if (!this.fell) { this.fell = true; body.act(null); body.play('die', { blend: 90, stays: true }); }
    } else if (this.fell) { this.fell = false; this.was = null; body.play(null, { blend: 200 }); } else if (m !== this.was || (m && me.ms < this.wasMs - 1 && !me.back)) {
      // A blow's answer takes the body at once; a swing leaves a moment for the last pose to go; it settles slowly.
      if (m) { body.act(null); body.play(m.clip, { at: me.ms, blend: m.live.length ? 85 : 65, stays: true }); } else body.play(null, { blend: 260 });
    }
    this.was = m;
    this.wasMs = me.ms;
    if (m) {
      if (!m.live.length) body.sheds = real; // the blade that turns a blow is there while the two are stopped, not after
      body.ms = Math.max(0, me.ms - dt * 1000);
      const off = told.yaw - body.yaw;
      body.yaw += Math.atan2(Math.sin(off), Math.cos(off)) * (1 - Math.exp(-real * 26)); // it strikes the way it means to
    } else if (alive) {
      const guard = wears === 'guard';
      if (deed !== this.deed) { this.deed = deed; if (deed) body.act(deed.name, deed.rate ? { at: Math.max(0, now - deed.at), rate: deed.rate } : castPlay(body.motion, deed.name, now - deed.at)); }
      if (guard && body.acting) body.act(null);
      if (deed?.until && now > deed.until && body.acting === deed.name) body.act(null);
      body.gather(guard ? null : gathers);
      if (guard !== (body.worn === 'guard') && !body.acting) body.wear(guard ? 'guard' : null);
    }
    body.go(dt, told);
    this.bend.step(dt, real);
    this.bend.lay(this.bones, 1);
    this.windsUp(m?.clip === 'charge' ? filled(me.ms) : 0, real);
  }
}
