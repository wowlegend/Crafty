// friendLife.ts: a friend's body lives by what their record says of them: motion/life.ts moves it, this tells it what they do.
import type { Object3D } from 'three';
import { LivingBody, type Told } from '../../motion/life.ts';
import type { Motion } from '../../motion/pack.ts';
import type { Acting, Shown } from '../../fight/friendFight.ts';
import { EMOTE_MS } from './emotes.ts';

/** What their body is about while its feet are not its own, and the way it faces then, as a camera's yaw (carried.ts). */
export interface Doing { doing: string; yaw: number }

/** What of a friend's record (net/play.ts) their body shows. */
export interface FriendRecord extends Partial<Acting> {
  x: number; y: number; z: number; yaw: number; pitch: number;
  alive?: boolean; grounded?: boolean; dodging?: boolean; gliding?: boolean; away?: boolean;
  swingAt?: number; swingStep?: number; guard?: number; heavy?: boolean; castAt?: number; spell?: string | null; hurtAt?: number;
  emote?: { kind: string; at: number } | null;
}

const SPELLS: Readonly<Record<string, string>> = { fireball: 'fire', iceball: 'frost', lightning: 'storm', arcane: 'void' };
/** A field a friend's browser never sent must not become NaN. */
const num = (v: number): number => (Number.isFinite(v) ? v : 0);
const GUARD_MS = 5000; // after a blow, given or taken, it stays on its guard this long
/** A friend's moves are shown this much after what they count (net/play.ts, BEHIND_MS), and a packet more. */
const LATE_MS = 170;
const FRESH_MS = 400;  // an older stamp is news of before we met

export class FriendLife {
  readonly body: LivingBody;
  private swing = 0;
  private cast = 0;
  private hurt = 0;
  private emote = 0;
  private guards = false;
  private down = false;
  private blow = -1; // which of their moves it is in; none for -1
  private readonly told: Told = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, ground: true };

  constructor(root: Object3D, motion: Motion) { this.body = new LivingBody(root, motion, root.scale.x); }

  /** One frame: their record, how fast it moved (Friends.tsx eases that), where their soles are, and the ground there for one near enough to see how they stand on it; `face`: the water's, for one who swims in it; `blow`: what they are doing in a fight (fight/friendFight.ts); `by`: what has their body beside that. */
  step(f: FriendRecord, m: { vx: number; vy: number; vz: number }, feet: number, dt: number, now: number, floor?: Told['floor'], face?: Told['face'], blow: Shown | null = null, by: Doing | null = null): void {
    const { body, told } = this, alive = f.alive !== false, fresh = (at = 0, was = 0) => at > 0 && at !== was && now - at < FRESH_MS;
    if (!alive && !this.down) { this.down = true; body.act(null); body.play('die', { blend: 90, stays: true }); }
    if (alive && this.down) { this.down = false; body.play('rise', { blend: 260 }); }
    // Their browser says which move it is and how far in: the body has it whole, as one's own does (fight/heroLife.ts).
    const fights = alive && blow;
    if (fights) {
      if (blow.n !== this.blow) { body.act(null); body.play(blow.clip, { at: Math.min(blow.ms, 1e4), blend: blow.strikes ? 85 : 65, stays: true }); }
      if (blow.ms < Infinity) body.ms = Math.max(0, blow.ms - dt * 1000);
    } else if (this.blow >= 0 && alive) body.play(null, { blend: 260 });
    this.blow = fights ? blow.n : -1;
    const guards = alive && !fights && !!f.guard && !f.away;
    if (guards && body.acting) body.act(null);
    if (guards !== this.guards && !body.acting) body.wear(guards ? 'guard' : null);
    this.guards = guards;
    if (alive && !fights) {
      // From the saddle or the water a swing is no move of the fight: it only counts.
      if (fresh(f.swingAt, this.swing) && now - f.swingAt! > LATE_MS) body.act(f.heavy ? 'heavy' : `light${Math.min(3, Math.max(1, f.swingStep || 1))}`);
      if (fresh(f.castAt, this.cast)) body.act(SPELLS[f.spell ?? ''] ?? 'void', { at: Math.max(0, now - f.castAt!) });
      // A blow is one of their moves, and that comes a moment after the count; what burns them is not.
      if (fresh(f.hurtAt, this.hurt) && now - f.hurtAt! > LATE_MS) { body.flinch('hurtF', 0.8); body.jolt(0, -1, 2); }
      const e = f.emote;
      if (e && e.at > 0 && e.at !== this.emote && now - e.at < EMOTE_MS - 300) body.act(`say.${e.kind}`, { at: Math.max(0, now - e.at) });
      this.emote = e?.at ?? this.emote;
    }
    if (fights || now - (f.swingAt ?? 0) > LATE_MS) this.swing = f.swingAt ?? 0;
    this.cast = f.castAt ?? 0; if (fights || now - (f.hurtAt ?? 0) > LATE_MS) this.hurt = f.hurtAt ?? 0;
    told.x = num(f.x); told.y = feet; told.z = num(f.z); told.floor = floor; told.face = face;
    told.vx = alive ? m.vx : 0; told.vy = m.vy; told.vz = alive ? m.vz : 0;
    told.yaw = num(by?.doing ? by.yaw : f.yaw) + Math.PI; // a camera looks down -Z, a body faces +Z
    told.look = alive ? num(f.pitch) : 0;
    told.ground = f.grounded !== false || !alive;
    told.doing = !alive ? '' : by?.doing || (f.gliding ? 'hang' : face ? 'swim' : f.away ? 'away' : '');
    told.fight = alive && (!!fights || guards || now - Math.max(this.swing, this.hurt) < GUARD_MS && Math.max(this.swing, this.hurt) > 0);
    if (fights) { const off = told.yaw - body.yaw; body.yaw += Math.atan2(Math.sin(off), Math.cos(off)) * (1 - Math.exp(-dt * 26)); }
    body.go(dt, told);
  }
}
