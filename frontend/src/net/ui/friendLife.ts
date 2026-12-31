// friendLife.ts: a friend's body lives by what their record says of them: motion/life.ts moves it, this tells it what they do.
import type { Object3D } from 'three';
import { AWAKENS, castPlay, GATHERS, GREATS } from '../../motion/casts.ts';
import { LivingBody, type Told } from '../../motion/life.ts';
import type { Motion } from '../../motion/pack.ts';
import type { Acting, Shown } from '../../fight/friendFight.ts';
import { lawHere, surfaceBlockAt } from '../../world/climate.ts';
import { EMOTE_MS } from './emotes.ts';

/** What their body is about while its feet are not its own, and the way it faces then, as a camera's yaw (carried.ts). */
export interface Doing { doing: string; yaw: number; /** On somebody's shoulders. */ perched?: boolean; /** How long the tune they dance to has played, ms. */ beat?: number }

/** What of a friend's record (net/play.ts) their body shows. */
export interface FriendRecord extends Partial<Acting> {
  x: number; y: number; z: number; yaw: number; pitch: number;
  alive?: boolean; grounded?: boolean; dodging?: boolean; gliding?: boolean; away?: boolean;
  swingAt?: number; swingStep?: number; guard?: number; heavy?: boolean; castAt?: number; spell?: string | null; hurtAt?: number;
  emote?: { kind: string; at: number } | null;
}

const SPELLS: Readonly<Record<string, keyof typeof GREATS>> = { fireball: 'fire', iceball: 'frost', lightning: 'storm', arcane: 'void' };
/** A field a friend's browser never sent must not become NaN. */
const num = (v: number): number => (Number.isFinite(v) ? v : 0);
const GUARD_MS = 5000; // after a blow, given or taken, it stays on its guard this long
/** A friend's moves are shown this much after what they count (net/play.ts, BEHIND_MS), and a packet more. */
const LATE_MS = 170;
const FRESH_MS = 400;  // an older stamp is news of before we met
/** What of a friend's powers their body shows (powers/mirror.ts theirs): the great spell they hold, `own` where no rune comes in its place, and when
 *  their Heart woke, on this page's clock. */
export interface Casting { held: { el: keyof typeof GREATS; own: boolean } | null; wokeAt?: number }
/** That they let it go is told by another way than the spell it sent: the one comes this long after the other at most. */
const LET_GO_MS = 450;

export class FriendLife {
  readonly body: LivingBody;
  private swing = 0;
  private cast = 0;
  private woke = 0;
  /** The great spell they held last, and till when it may still be let go. */
  private great = '';
  private greatTill = 0;
  private hurt = 0;
  private emote = 0;
  private down = false;
  private blow = -1; // which of their moves it is in; none for -1
  private readonly told: Told = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, ground: true };

  constructor(root: Object3D, motion: Motion) { this.body = new LivingBody(root, motion, root.scale.x); }

  /** One frame: their record, how fast it moved (Friends.tsx eases that), where their soles are, and the ground there for one near enough to see how they stand on it; `face`: the water's, for one who swims in it; `blow`: what they are doing in a fight (fight/friendFight.ts); `by`: what has their body beside that; `casts`: what they hold and wake. */
  step(f: FriendRecord, m: { vx: number; vy: number; vz: number }, feet: number, dt: number, now: number, floor?: Told['floor'], face?: Told['face'], blow: Shown | null = null, by: Doing | null = null, casts?: Casting): void {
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
    if (guards !== (body.worn === 'guard') && !body.acting) body.wear(guards ? 'guard' : null);
    if (alive && !fights) {
      // From the saddle or the water a swing is no move of the fight: it only counts.
      if (fresh(f.swingAt, this.swing) && now - f.swingAt! > LATE_MS) body.act(f.heavy ? 'heavy' : `light${Math.min(3, Math.max(1, f.swingStep || 1))}`);
      // The one that follows a great spell in the hand is that one let go. A stream of fire is all there is of its own.
      const held = casts?.held;
      if (held && !(held.own && held.el === 'fire')) { this.great = held.el; this.greatTill = now + LET_GO_MS; }
      if (fresh(f.castAt, this.cast)) {
        const el = SPELLS[f.spell ?? ''] ?? 'void', name = this.great === el && now < this.greatTill ? GREATS[el] : el;
        this.great = '';
        body.act(name, castPlay(body.motion, name, now - f.castAt!));
      }
      if (fresh(casts?.wokeAt, this.woke)) body.act(AWAKENS, castPlay(body.motion, AWAKENS, now - casts!.wokeAt!));
      body.gather(held && !guards ? GATHERS[held.el] : null);
      // A blow is one of their moves, and that comes a moment after the count; what burns them is not.
      if (fresh(f.hurtAt, this.hurt) && now - f.hurtAt! > LATE_MS) { body.flinch('hurtF', 0.8); body.jolt(0, -1, 2); }
      const e = f.emote;
      if (e && e.at > 0 && e.at !== this.emote && now - e.at < EMOTE_MS - 300) body.act(`say.${e.kind}`, { at: Math.max(0, now - e.at) });
      this.emote = e?.at ?? this.emote;
    }
    if (fights || now - (f.swingAt ?? 0) > LATE_MS) this.swing = f.swingAt ?? 0;
    this.cast = f.castAt ?? 0; this.woke = casts?.wokeAt ?? 0; if (fights || now - (f.hurtAt ?? 0) > LATE_MS) this.hurt = f.hurtAt ?? 0;
    told.x = num(f.x); told.y = feet; told.z = num(f.z); told.floor = floor; told.face = face;
    told.vx = alive ? m.vx : 0; told.vy = m.vy; told.vz = alive ? m.vz : 0;
    told.yaw = num(by?.doing ? by.yaw : f.yaw) + Math.PI; // a camera looks down -Z, a body faces +Z
    told.look = alive ? num(f.pitch) : 0;
    told.ground = f.grounded !== false || !alive;
    told.doing = !alive ? '' : by?.doing || (f.gliding ? 'hang' : face || lawHere() === 'deep' && f.grounded === false && feet - surfaceBlockAt(num(f.x), num(f.z)).groundY > 1.2 ? 'swim' : f.away ? 'away' : '');
    told.beat = by?.beat;
    told.perched = alive && !!by?.perched;
    told.fight = alive && (!!fights || guards || now - Math.max(this.swing, this.hurt) < GUARD_MS && Math.max(this.swing, this.hurt) > 0);
    if (fights) { const off = told.yaw - body.yaw; body.yaw += Math.atan2(Math.sin(off), Math.cos(off)) * (1 - Math.exp(-dt * 26)); }
    body.go(dt, told);
  }
}
