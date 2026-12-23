// heroLife.ts: the hero's own body. It lives by motion/life.ts, as a friend's does: it stands, runs, leaps, swims, hangs, rides, casts and digs. A
// fight's move has it whole for as long as it lasts, on the fighter's own clock, which a blow stops.
import type * as THREE from 'three';
import { LivingBody, type Told } from '../motion/life.ts';
import type { Motion } from '../motion/pack.ts';
import { bonesOf, type Bend, type Bones } from './bend.ts';
import type { Fighter } from './fighter.ts';
import type { Deed } from './playerFight.ts';
import type { Move } from './types.ts';

/** The clip a spell is thrown with (motion/packs/hero-cast). */
export const HERO_SPELL: Readonly<Record<string, string>> = { fireball: 'fire', iceball: 'frost', lightning: 'storm', arcane: 'void' };

export class HeroLife {
  readonly body: LivingBody;
  private readonly bend: Bend;
  private readonly bones: Bones;
  private was: Move | null = null;
  private wasMs = 0;
  private deed: Deed | null = null;
  private guards = false;
  private fell = false;

  constructor(root: THREE.Object3D, motion: Motion, bend: Bend) {
    this.body = new LivingBody(root, motion, root.scale.x);
    this.bend = bend;
    this.bones = bonesOf(root);
  }

  /** One frame. `dt`: seconds of the fighter's own clock, `real` of the world's; `now` the world's, ms. */
  step(dt: number, real: number, now: number, me: Fighter, told: Told, wears: string | null, deed: Deed | null, alive: boolean) {
    const { body } = this, m = alive ? me.move : null;
    if (!alive) {
      if (!this.fell) { this.fell = true; body.act(null); body.play('die', { blend: 90, stays: true }); }
    } else if (this.fell) { this.fell = false; this.was = null; body.play(null, { blend: 200 }); } else if (m !== this.was || (m && me.ms < this.wasMs - 1)) {
      // A blow's answer takes the body at once; a swing leaves a moment for the last pose to go; it settles slowly.
      if (m) { body.act(null); body.play(m.clip, { at: me.ms, blend: m.live.length ? 85 : 65, stays: true }); } else body.play(null, { blend: 260 });
    }
    this.was = m;
    this.wasMs = me.ms;
    if (m) {
      body.ms = Math.max(0, me.ms - dt * 1000);
      const off = told.yaw - body.yaw;
      body.yaw += Math.atan2(Math.sin(off), Math.cos(off)) * (1 - Math.exp(-real * 26)); // it strikes the way it means to
    } else if (alive) {
      const guard = wears === 'guard';
      if (deed !== this.deed) { this.deed = deed; if (deed) body.act(deed.name, { at: Math.max(0, now - deed.at), rate: deed.rate ?? 1 }); }
      if (guard && body.acting) body.act(null);
      if (body.acting && deed?.until && now > deed.until) body.act(null);
      if (guard !== this.guards && !body.acting) body.wear(guard ? 'guard' : null);
      this.guards = guard;
    }
    body.go(dt, told);
    this.bend.step(dt, real);
    this.bend.lay(this.bones, 1);
  }
}
