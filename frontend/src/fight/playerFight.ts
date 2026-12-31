// playerFight.ts: the player in a fight. The hero (hero.ts), who is near (foes.ts), what the hand asks for (hand.ts), the edge on its way (edge.ts), and
// the blows either side lands (ourBlows.ts, theirBlows.ts), put together and stepped. The controller (player/stride.ts) steps it once a frame
// and walks where it says; the body, the eye and the lights (FightHero.tsx) only look at it.
import { GameMethods } from '../GameMethods.ts';
import { fightLine } from '../audio/fightLine.ts';
import { reshaped } from '../powers/form.ts';
import type { Vec3 } from './types.ts';
import { SHOULDER_M } from './contact.ts';
import { Edge } from './edge.ts';
import { begin, stepFighter, wrap } from './fighter.ts';
import { Foes } from './foes.ts';
import { Hand } from './hand.ts';
import { Hero } from './hero.ts';
import { fightHurts } from './hurts.ts';
import { OurBlows } from './ourBlows.ts';
import { heldBack } from './shoulders.ts';
import { TheirBlows } from './theirBlows.ts';

/** How far off anyone is fought; and how far what runs on past the blade is followed. */
const REACH_M = 7.5, RUNS_M = 14;
/** Faster than this is a run: near a foe the hero goes no faster than 6.5. */
const RUNS_MPS = 4.6;
/** A dodge's own length is the game's (game/dodge.js); its clip is played to match. */
const DODGE_MS = 400;
/** So far from a crate's middle a blow at it stops the body, m. */
const BY_CRATE_M = 1.25;

export class PlayerFight extends Hero {
  readonly foes = new Foes(this);
  readonly ours = new OurBlows(this, this.foes);
  readonly edge = new Edge(this, this.foes, this.ours);
  readonly hand = new Hand(this, this.foes, this.edge);
  readonly theirs = new TheirBlows(this, this.foes, this.hand);
  private readonly out = { x: 0, z: 0, walk: 1, yaw: 0 };
  private readonly held = { x: 0, z: 0 };
  /** The stage of a held blow that the view was told of last. */
  private reached = 0;

  /** On its own feet, or off them: whatever it was about is let go. */
  afoot(on: boolean) {
    if (!on) this.drop = false;
    if (on === this.feet) return;
    this.feet = on;
    if (on) return;
    const { me } = this;
    me.move = me.reaction = null; me.guard.up = false; me.held = me.slide.x = me.slide.z = 0;
    this.ran = 0; // or the first cut after a ride is the leap of the run before it
    me.target = this.open = null;
    this.edge.stops();
    // The guard's button may still be down (a pad and a mouse say so once): it goes up again on the feet, and is no fresh one then.
    this.hand.drops(); this.wears = null; this.guardAsked = -1e9;
    this.foes.clear();
  }

  /** The dodge the controller has begun, going (x, z) in the world. */
  dodge(x: number, z: number) {
    const { me, kit } = this;
    if (!kit) return;
    const c = Math.cos(me.yaw), s = Math.sin(me.yaw), left = x * c - z * s, ahead = x * s + z * c;
    const name = Math.abs(left) > Math.abs(ahead) * 0.8 ? (left > 0 ? 'dodgeL' : 'dodgeR') : ahead > 0 ? 'dodgeF' : 'dodgeB';
    const m = kit.moves[name];
    if (!m) return;
    // A roll gets the hero out of whatever a blow did to them, off the ground too.
    me.reaction = null;
    begin(me, m, null);
    this.dodging = DODGE_MS;
    this.hand.rolls();
    this.busy = this.clock;
    fightLine.hear?.dodge();
  }

  /** One frame. (x, y, z) is where the soles are, `yaw` the way the view looks, (vx, vz) how the player walks; it answers how far the fight takes them. */
  step(dt: number, at: { x: number; y: number; z: number }, yaw: number, pitch: number, vx: number, vz: number, slow = 1) {
    const { me, kit, out, foes, edge } = this, end = this.ending;
    // The last blow of a fight is seen: time drags as it comes, and longer once it has gone through.
    if (end) slow *= end < 0.55 ? 1 : end < 1 ? 0.6 : end < 1.45 ? 0.32 : 0.8;
    // A frame a second long is no second of the player's: what waits for them, a press or the next cut of a string, is counted in frames then.
    this.clock += Math.min(dt, 0.1);
    this.pitch = pitch; this.look = yaw;
    me.poise = Math.max(0, me.poise - dt * 18);
    this.airborne = this.grounded ? 0 : this.airborne + dt;
    // Seen from behind the body turns the way it runs, whichever that is; through its own eyes it runs only ahead.
    this.ran = (this.behind ? Math.hypot(vx, vz) : vx * Math.sin(yaw) + vz * Math.cos(yaw)) > RUNS_MPS && this.grounded ? this.ran + dt : Math.max(0, this.ran - dt * 3);
    me.x = at.x; me.y = at.y; me.z = at.z;
    me.tilt = this.tilt(at, pitch);
    out.x = out.z = 0; out.walk = 1;
    if (!kit) return out;
    foes.gather(at, edge.reaches ? RUNS_M : REACH_M);
    this.hand.step(kit);
    // While a blow is on its way the body turns to whom it is for, a little: the eye stays the player's. A guard turns to whoever strikes next.
    this.going = Math.hypot(vx, vz) > 0.5 ? Math.atan2(vx, vz) : null;
    // With nobody near, to whose shot comes.
    const near = this.guardHeld && foes.comer() || foes.target, t = near && Math.hypot(near.x - at.x, near.z - at.z) < 5 ? near : this.behind && this.guardHeld ? foes.shooter(true)?.position : null;
    // A crate that waits to be broken open, and a lantern that a blow turns, is struck like one who stands there: the body turns to it, and no step goes through it.
    const crate = near ? null : GameMethods.crateNear?.()?.position ?? GameMethods.mission?.pale.struck(), struck = crate && Math.abs(wrap(Math.atan2(crate.x - at.x, crate.z - at.z) - yaw)) < 1.2 ? crate : null, aim = t ?? struck;
    const faced = this.behind && aim ? Math.atan2(aim.x - at.x, aim.z - at.z) : yaw;
    if (!me.move?.live.length || me.ms >= me.move.next) me.yaw = faced;
    const m = me.move, x0 = me.x, z0 = me.z, dodge = this.dodging > 0;
    if (dodge) this.dodging = Math.max(0, this.dodging - dt * 1000);
    // A leap's blow waits over the head for the ground, or for one who is up there too, and the weapon's weight brings the hero down.
    const plunges = m?.clip === 'fall' && me.ms < m.live[0][0];
    this.drop = plunges && !this.grounded && me.ms > 90;
    if (plunges && !this.grounded && this.airborne < 8 && me.ms + dt * 1000 > m.live[0][0] - 12) slow = 0;
    if (m) edge.comes(m, dt, slow);
    const wasMs = me.ms;
    stepFighter(me, dt, foes.near, this.ours.landed, slow);
    if (struck && Math.hypot(struck.x - me.x, struck.z - me.z) < Math.min(BY_CRATE_M, Math.hypot(struck.x - x0, struck.z - z0))) { me.x = x0; me.z = z0; }
    const { stage } = this;
    if (stage > this.reached) this.shake.gathers(stage);
    this.reached = stage;
    edge.goes(m, wasMs, dt);
    // Through the player's own eyes no blow turns the body by more than a shoulder's width.
    if (!this.behind) me.yaw = yaw + Math.max(-0.45, Math.min(0.45, wrap(me.yaw - yaw)));
    // The controller moves a dodge itself.
    if (!dodge) { out.x = me.x - x0; out.z = me.z - z0; }
    out.walk = me.held > 0 ? 0 : m && !dodge ? (m.clip === 'charge' ? 0.45 : m.live.length && me.ms < m.out ? 0.18 : 0.6) : me.guard.up ? 0.5 : 1;
    if (me.reaction) out.walk = Math.min(out.walk, this.lies ? 0 : 0.4);
    for (const { f, e } of foes.all.values()) foes.spend(e, f);
    this.wears = me.guard.up && !m ? 'guard' : null;
    return out;
  }

  /** What the monsters who stand in the way take from a walk of (vx, vz). A giant wades through them, and a blow carries its owner where it goes. */
  heldBy(vx: number, vz: number) {
    const { me, held } = this, m = me.move;
    held.x = held.z = 0;
    if (!reshaped() && !(m?.live.length && me.ms < m.out)) heldBack(me, vx, vz, this.foes.solid, held);
    return held;
  }

  /** How far a swing leans up or down: to the middle of whom it is for (a low one from where the lunge ends), else a good part of where the eye looks. */
  private tilt(at: Vec3, pitch: number) {
    const t = this.me.move?.live.length ? this.me.target : null;
    if (!t || t.dead) return Math.max(-0.6, Math.min(0.6, pitch * 0.7));
    const mid = t.y + (t.aim ?? (t.shape[0].a[1] + t.shape[1].b[1]) * 0.55) - at.y - SHOULDER_M, far = Math.max(0.9, Math.hypot(t.x - at.x, t.z - at.z) - (mid < 0 ? 0.8 : 0));
    return Math.max(-0.7, Math.min(0.5, Math.atan2(mid + 0.12, far)));
  }
}

export const playerFight = new PlayerFight();
fightHurts.receive = playerFight.theirs.receive;
