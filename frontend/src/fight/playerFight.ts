// playerFight.ts: the player in a fight. It turns presses into moves, steps the player's own fighter among the monsters near it, books what
// its edge meets through the game's one damage path, and answers the blows that come. The controller (player/stride.ts) steps it once a
// frame and walks where it says; the body, the eye and the lights (FightHero.tsx) only look at it.
import { GameMethods } from '../GameMethods.ts';
import { Vector3 } from 'three';
import type { RigidBody } from '@dimforge/rapier3d-compat';
import type { Mob } from '../ecs/entity.ts';
import type { Place } from '../types/place.ts';
import { mobsQuery } from '../ecs/world.ts';
import { materialOf, sizeOf } from '../audio/bodies.ts';
import { bladeBurns } from '../powers/caster.ts';
import { form } from '../powers/form.ts';
import { kindOf } from '../game/mobMoves.ts';
import { fightLine } from '../audio/fightLine.ts';
import { canPlayerDamage, isHostile } from '../combat/targeting.ts';
import { bladeDue, bladeMet, bladeThrough, bodySizeOf, slideMob } from '../game/mobSlide.ts';
import { thud } from './thuds.ts';
import { noteSwing } from '../game/playerDeeds.ts';
import { worldNow } from '../game/worldClock.ts';
import type { Style } from '../game/weapons.ts';
import { Bend } from './bend.ts';
import { begin, hold, inBody, makeFighter, person, stepFighter, wrap, type Fighter } from './fighter.ts';
import type { Kit } from './heroKit.ts';
import type { Great } from './dragonFoe.ts';
import { scrape, type Feel, type Stuff } from './scrape.ts';
import { fightHurts } from './hurts.ts';
import { lightsOf } from './moves/shapes.ts';
import { behind, onLanded, react, strike, PARRY_MS, type Landed } from './strike.ts';
import { Shake } from './shake.ts';
import { filled, stageOf, type Stage } from './charge.ts';
import { FLIGHT, SENDS } from './cutInAir.ts';
import type { Blow, Force, Move, Vec3 } from './types.ts';
import { SHOULDER_M, furthest, type Meeting } from './contact.ts';

/** What the game does for a blow that landed: the damage, the weapon's art, the pay. */
export interface Books {
  /** `share` of the weapon's own damage, on this one. Says whether that killed it, broke its footing or slid off it. */
  hurt(e: Mob, share: number, blow: Blow, move: Move): 'killed' | 'broke' | 'immune' | null;
  /** Would `share` of it be the end of this one? */
  ends?(e: Mob, share: number): boolean;
  /** Whether a blow gets from `from`, the soles, to this one, or a wall stops it. */
  reaches?(e: Mob, from: Vec3): boolean;
  /** Whether open air lies between the eye over `from`, the soles, and this one's head. */
  sees?(e: Mob, from: Vec3): boolean;
  /** The way to a rival near `from`, the soles, no more than `wide` off `way`, as a body yaw: a rival is no monster of `gather`. */
  toward?(from: Vec3, way: number, wide: number): number | null;
  /** Once a swing, as its edge goes live: the dragon, a bell, a friend, the arts that reach past the blade. True where it struck the monsters too. */
  swung(move: Move): boolean;
  /** The hand goes for a new blow: what it threw had better be back in it. */
  takes?(): void;
  /** And once it has gone through all it will. */
  over(): void;
  /** What runs on past the blade of this move, now that it is as far out or as low as it goes, from `at` along `way`: it shows and sounds from here. */
  runs?(move: Move, at: Vec3, way: { x: number; z: number }, soles: number): Runs | null;
}
/** A blow that goes further than its blade: out ahead of a spear's point, `wide` metres across, or all round where a hammer fell. */
export interface Runs { ring: boolean; far: number; wide: number; /** Of what the blade itself does. */ share: number; toss: number; /** Metres a second, where it is no faster than it is seen to go. */ pace?: number }
/** How fast it goes, metres a second: whoever stands further off is struck later. */
const RUNS_ON = { line: 34, ring: 17 } as const;
/** What was held for sends a cut on ahead of the blade, which strikes whom it reaches (cutInAir.ts draws it). */
const sent = (held: 2 | 3, style: Style): Runs | null => {
  const big = SENDS[style], share = held === 3 ? 0.5 : 0.35;
  return big ? { ring: false, far: FLIGHT[held].far, wide: FLIGHT[held].wide * big * 2.2, share, toss: 0.4, pace: 14 } : null;
};

/** A tap, a full hold, and a hold let go before it was full: that one is the string's last and biggest cut. */
export type Act = 'light' | 'heavy' | 'early';
const REACH_M = 7.5, RUNS_M = 14;
/** How long those about the hero stand still as a blow is slipped at the last moment, ms. */
const SLIPS_MS = 320;
/** An axe goes for whoever is this near and looked at. */
const THROW_M = 12;
/** At arm's length a press is a blow; and so it is with one in plain sight this near. */
const ARM_M = 3.4, NEAR_M = 7;
/** And for so long after: the hand that felled the last one has often begun another. */
const AFTER_S = 1.2;
/** Faster ahead than this is a run: near a foe the hero goes no faster than 6.5. */
const RUNS_MPS = 4.6;
/** A press waits this long for its turn. */
const KEEP_MS = 320;
const STRING_MS = 420;
/** A dodge's own length is the game's (game/dodge.js); its clip is played to match. */
const DODGE_MS = 400;

/** What is no blow: it seeps in, and no guard keeps it out. */
const SEEPS = new Set(['fire', 'Burning Lava AOE', 'Shadow Dragon Fire', 'Thorns', 'rift']);
/** What a raised guard turns or stops: all else that is no monster's own arm is too great for it. */
const LIGHT = new Set(['projectile', 'lob']);

export interface Deed { name: string; at: number; until: number; rate?: number }
interface Foe { f: Fighter; e: Mob; seen: number; /** The toss whose end was told. */ fell?: Mob['toss']; /** It means harm: only such a one is fought unasked. */ harm: boolean; /** When a way to it was last looked for, and last found, on the fight's clock. */ asked: number; open: number }

export class PlayerFight {
  readonly me = makeFighter('me', 0, { shape: person(1.65, 0.5), mass: 0.85 });
  readonly shake = new Shake();
  readonly bend = new Bend();
  kit: Kit | null = null;
  books: Books | null = null;
  /** What its upper body wears while its legs do as they will. */
  wears: string | null = null;
  /** The last moment it fought, seconds of its own clock: the arms come down some time after. */
  busy = -1e9;
  clock = 0;
  /** The view's pitch, and how far the swing is tilted to meet a low or a high one. */
  pitch = 0;
  private look = 0;
  private step_ = 0;
  private stringUntil = 0;
  /** `age`: how long the hand has had it, ms. */
  private want: { act: Act; at: number; /** Made as this blow landed: it waits for its end, however long that is held. */ after: Move | null } | null = null;
  private charging = false;
  private swung = false;
  /** What the blade meets of the world is asked here, and what it met is told: once a swing. */
  feel: Feel | null = null;
  grazed: ((s: Stuff, m: Move) => void) | null = null;
  private scraped = false;
  /** The blow whose edge is live. */
  private cut: Move | null = null;
  private readonly foes = new Map<number, Foe>();
  private readonly near: Fighter[] = [];
  /** Those who are fought and are no monsters of the field (dragonFoe.ts). */
  readonly greats: Great[] = [];
  private great(f: Fighter | null) { return f && this.greats.find((g) => g.f === f); }
  private readonly out = { x: 0, z: 0, walk: 1, yaw: 0 };
  /** The guard is held, and since when; and when the last blow was begun: the newer of the two wins. */
  guardHeld = false;
  private guardAsked = -1e9;
  private cutAt = -1e9;
  /** Until then no blow throws the hero off their feet again: two foes who take turns would never let go. */
  private steady = -1e9;
  private dodging = 0;
  /** How long the feet have been off the ground, and how long they have run, seconds; and where a leap's blow was begun. */
  private airborne = 0;
  private ran = 0;
  private from_ = 0;
  /** The weapon drags the hero down: the controller lets them fall fast. */
  drop = false;
  /** When the player last struck, guarded or was struck. */
  private fought = -1e9;
  /** Where whom they fight stands from the hero, for the view to stay with (follow.ts): null while they fight nobody. */
  opponent(): { x: number; z: number } | null {
    if (this.clock - this.fought > 2.8 || this.ending) return null;
    const f = this.focus();
    if (!f || f.dead || Math.hypot(f.x - this.me.x, f.z - this.me.z) > 6.5) return null;
    this.from.x = f.x - this.me.x; this.from.z = f.z - this.me.z;
    return this.from;
  }
  private readonly from = { x: 0, z: 0 };
  /** Whom the last blow of ours felled: the view watches them go down. */
  falls: Mob | null = null;

  get style(): Style { return this.kit?.style ?? 'sword'; }
  /** The hero stands on their own feet: no saddle, sail, water or beast's body, where the old ways of striking hold. */
  private feet = false;
  /** It has all it needs to fight, on its own feet or not. */
  get able() { return !!this.kit; }
  get ready() { return this.feet && this.able; }
  /** Whether what the last blow did to the hero leaves in their hands what they hold back: a light one does. */
  get steadfast() { return this.ready && (!this.me.reaction || this.me.reaction.kind === 'flinch'); }
  /** It ends someone: how far through, 0 to 1 at the blow and on to 2 at the end; 0 while it does not. */
  get ending() { const { move: m, ms } = this.me; return m?.clip !== 'finish' ? 0 : ms < m.live[0][0] ? Math.max(0.01, ms / m.live[0][0]) : 1 + (ms - m.live[0][0]) / (m.end - m.live[0][0]); }
  /** What its hands are at that is no blow of the new fight: a spell, a dig, a throw, a swing from the saddle. */
  deed: Deed | null = null;
  /** The body does `name`, a clip of the hero's (motion/packs/hero-life, hero-cast), once, or for `ms` where it is a loop. */
  act(name: string, ms = 0, rate = 1) { const at = worldNow(); this.deed = { name, at, until: ms ? at + ms : 0, rate }; }
  /** What the body is about while its feet are not on the ground to fight: 'swim', 'hang', 'climb', 'ride', or nothing. */
  doing = '';
  /** The height of the water it swims in where that is no open sea: a flooded room's. */
  pool: number | null = null;
  grounded = true;
  /** The moving body that carries it, a giant's shell. */
  shell: RigidBody | null = null;
  /** How fast it rises, m/s. */
  rises = 0;
  /** On its own feet, or off them: whatever it was about is let go. */
  afoot(on: boolean) { if (!on) this.drop = false;
    if (on === this.feet) return;
    this.feet = on;
    if (on) return;
    const { me } = this;
    me.move = me.reaction = null; me.guard.up = false; me.held = me.slide.x = me.slide.z = 0;
    this.want = null; this.target = me.target = this.looked = null; this.open = null; this.front = null; this.runsAt = Infinity;
    if (this.cut) { this.cut = null; bladeThrough(worldNow()); this.books?.over(); }
    // The guard's button may still be down (a pad and a mouse say so once): it goes up again on the feet, and is no fresh one then.
    this.charging = this.meant = false; this.wears = null; this.guardAsked = -1e9;
    this.near.length = 0; this.foes.clear();
  }
  /** The fighter who stands for `e`, if it is near. */
  foeOf(e: { id?: unknown }) { return this.foes.get(e.id as number)?.f ?? this.greats.find((g) => g.f.id === e.id)?.f ?? null; }
  /** The nearest who means harm, for the head to follow. */
  target: Fighter | null = null;
  /** The player is seen from behind (fightView.ts): the body turns to whom it fights, wherever the eye looks. */
  behind = false;
  /** The way the body faces for whoever watches it, as a camera's yaw: at whom it fights, from behind; else where its player looks. */
  facing(look: number) { return this.ready && this.behind ? wrap(this.me.yaw - Math.PI) : look; }
  /** The way the player walks, body yaw; null while they stand. */
  private going: number | null = null;

  /** A press: the blow goes now, or as soon as the one before it lets go. */
  press(act: Act) { if (act === 'heavy') { this.meant = false; this.holds = this.stage || 1; } const { move: m, ms } = this.me; this.want = { act, at: this.clock, after: m?.live.length && ms >= m.live[0][0] - 80 ? m : null }; this.busy = this.fought = this.clock; }
  /** The button is still down long enough to mean it: the weapon goes back for a great one. */
  charge(on: boolean) { this.charging = on; }
  /** How far the great blow that is held for has come, 0 to 3; the one that was let go last; and how much of all it can hold is in it, 0 to 1. */
  get stage() { const { move: m, ms } = this.me; return m?.clip === 'charge' ? stageOf(ms) : 0; }
  private holds: Stage = 1;
  get filled() { const { move: m, ms } = this.me; return m?.clip === 'charge' ? filled(ms) : 0; }
  private reached = 0;
  /** No hand is at the controls: nothing that was held is held on to. */
  forget() { this.guard(false); this.charging = this.meant = false; }
  /** The hand let go before the great blow was ready: a weapon drawn back still comes round. */
  letGo() { if (this.meant || this.me.move?.clip === 'charge') this.press('early'); this.meant = false; }
  /** The great blow is asked for by a button of its own: let go however early, it still swings. */
  mean() { this.meant = true; }
  private meant = false;
  guard(on: boolean) {
    if (on === this.guardHeld) return;
    this.guardHeld = on;
    if (!on) return;
    this.busy = this.guardAsked = this.fought = this.clock;
    if (this.me.move?.clip === 'parry') this.me.move = null; // raised anew for the next of them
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
    this.meant = false;
    begin(me, m, null);
    this.dodging = DODGE_MS;
    this.want = null;
    this.busy = this.clock;
    fightLine.hear?.dodge();
  }
  /** A dodge that a blow went past. */
  slipped(e: { id?: unknown }) {
    const f = this.foeOf(e), { me } = this;
    if (!f) return;
    const at = { x: me.x, y: me.y + 1.1, z: me.z };
    tell({ blow: { damage: 0, force: 3, poise: 0, kind: 'claw', by: f.id, to: me.id, at, dir: { x: 0, y: 0, z: 1 }, move: '' }, answer: 'dodged', by: f, to: me, hold: 0, reaction: null });
    this.shake.kick({ fov: 7, z: 0.03 });
    // For a breath nobody moves but the hero.
    const till = performance.now() + SLIPS_MS;
    for (const k of this.foes.values()) if (k.harm && !k.f.dead && Math.hypot(k.f.x - me.x, k.f.z - me.z) < 8) k.e.heldUntil = Math.max(k.e.heldUntil ?? 0, till);
    // What comes next finds them open.
    this.open = { until: this.clock + 1.1, move: 'counter', who: f };
  }
  /** The guard as a friend's page is told it: 0 down, 1 up, 2 so freshly up that it turns a blow. */
  get guarding(): 0 | 1 | 2 { const { up, since } = this.me.guard; return !up ? 0 : since <= PARRY_MS ? 2 : 1; }
  /** A blow of a friendly battle reached the player, and `answer` is what the battle's own rules made of it (net/duel.ts): the body, the sound and
   *  the view do as they do at any other. False while there is no fight to show it. */
  sparred(from: Place, share: number, heavy: boolean, answer: 'parry' | 'guard' | null): boolean {
    if (!this.ready) return false;
    const { me, stranger: f } = this, p = 'x' in from ? from : { x: from[0], z: from[2] };
    f.x = p.x; f.y = me.y; f.z = p.z; f.reaction = null; f.move = null;
    // The word comes a moment after the guard it speaks of.
    if (answer) { me.guard.up = true; me.guard.since = answer === 'parry' ? 0 : 1e4; me.yaw = Math.atan2(f.x - me.x, f.z - me.z); } else if (me.guard.up) me.guard.since = 1e4;
    this.struck(null, f, share, 1, heavy ? 'heavy' : 'yes');
    fightHurts.stood = false;
    return true;
  }
  /** A friend turned this player's blow away: it leaves them open for `ms`. */
  turnedAway(ms: number) {
    if (!this.ready) return;
    this.want = null;
    this.charging = this.meant = false;
    react(this.me, 'reel', { x: 0, y: 0, z: -1 }, ms);
    this.shake.kick({ z: 0.05, pitch: 0.02 });
  }
  /** Knocked off their feet, and not up again: a roll is the quick way. */
  get lies() { return this.me.reaction?.kind === 'knockdown'; }
  /** A parry or a slipped blow has left someone open: the next light blow is the great answer to it. */
  get opening() { return !!this.open && this.clock < this.open.until && !this.open.who.dead; }
  private open: { until: number; move: string; who: Fighter } | null = null;

  /** A blow reaches the player at last (store damagePlayer), from whomever. Says how much of it gets through, 0 to 1; null for what is no blow. */
  readonly receive = (damage: number, source: string, from: Place | null, key: string | number, full: number): number | null => {
    if (!this.ready || !from || SEEPS.has(source)) return null;
    if (this.me.move?.clip === 'finish') return 0;
    const id = typeof key === 'string' && source === 'melee' && key.startsWith('mob:') ? Number(key.slice(4)) : NaN;
    for (const e of mobsQuery.entities as Iterable<Mob>) if (e.id === id) return this.struck(e, this.meet(e), damage, full, undefined, weighs(e));
    for (const g of this.greats) {
      const turns = g.answersFor(source);
      if (turns) return this.struck(null, g.f, damage, full, turns === 'yes' ? 'yes' : 'heavy', turns === 'throws' ? 'throws' : null, from);
    }
    const { stranger: f, me } = this, p = 'x' in from ? from : { x: from[0], z: from[2] };
    // What bursts where they stand comes from ahead of them.
    f.x = p.x; f.y = me.y; f.z = p.z; f.reaction = null; f.move = null;
    if (Math.hypot(f.x - me.x, f.z - me.z) < 0.3) { f.x = me.x + Math.sin(me.yaw); f.z = me.z + Math.cos(me.yaw); }
    // A stamp that shakes an island: a guard breaks some of it, and no blade ever turns it.
    this.raise();
    if (!LIGHT.has(source)) this.me.guard.since = Math.max(this.me.guard.since, PARRY_MS + 1);
    return this.struck(null, f, damage, full, LIGHT.has(source) ? 'yes' : 'heavy', source === 'slam' ? 'throws' : null);
  };
  private readonly stranger = makeFighter('stranger', 1);
  private struck(e: Mob | null, f: Fighter, damage: number, full: number, guard?: 'yes' | 'heavy', weight: Weight = null, from?: Place): number {
    const { me, kit } = this;
    if (!kit) return 1;
    // Nobody is struck while they lie there.
    if (me.reaction?.kind === 'knockdown') { fightHurts.stood = true; return 0; }
    const throws = weight === 'throws', share = damage / Math.max(1, full), force = throws ? 5 : share >= 0.2 ? 4 : weight || share >= 0.09 ? 3 : 2;
    // One as long as a house strikes from where its blow comes from, not from the limb that is nearest.
    if (from) { const p = 'x' in from ? from : { x: from[0], z: from[2] }; f.x = p.x; f.z = p.z; }
    const dx = me.x - f.x, dz = me.z - f.z, d = Math.hypot(dx, dz) || 1;
    // Claws come round from one side and the other.
    const side = (this.blows++ & 1 ? 1 : -1) * 0.7, dir = { x: (dx / d) * 0.7 + (dz / d) * side, y: -0.15, z: (dz / d) * 0.7 - (dx / d) * side };
    const n = Math.hypot(dir.x, dir.y, dir.z); dir.x /= n; dir.y /= n; dir.z /= n;
    const hit: Meeting = { ms: 0, at: { x: me.x - (dx / d) * 0.34, y: me.y + 1.2, z: me.z - (dz / d) * 0.34 }, dir, along: 0, part: 'body' };
    const move: Move = { ...BLOW, blow: { damage: 1, force, poise: 25, kind: 'claw', push: 0.35 + force * 0.12, least: throws ? 'knockdown' : force > 3 || weight ? 'stagger' : 'flinch', guard: guard ?? (force > 3 ? 'heavy' : 'yes') } };
    let through = 1;
    f.move = move;
    // A guard asked for since the last frame counts: pressed just as the blow lands is as well timed as it gets.
    this.raise();
    // No blow throws one who stands as tall as a house, or flies as a dragon.
    const steady = this.clock < this.steady || form.tall > 1.5 || form.dragon > 0.5;
    if (steady) { me.poise = 0; move.blow.least = 'flinch'; }
    const l = strike(f, me, move, hit, { poise: () => (steady ? 1e9 : 75), hurt: () => null }, { to: this.bend, by: e ? bendOf(e) : this.great(f)?.bend }, kit.moves.parry);
    this.busy = this.fought = this.clock;
    if (me.reaction && me.reaction.kind !== 'flinch' && !steady) this.steady = this.clock + 2.4;
    const g = this.great(f);
    if (l.answer === 'dodged') { fightHurts.stood = true; if (e || g) this.slipped(e ?? g!.f); return 0; }
    if (l.answer === 'parried') {
      through = 0;
      fightHurts.stood = true;
      GameMethods.powers?.parried(e, f);
      this.shake.kick({ z: -0.05, fov: -4.5, roll: 0.03, pitch: 0.012 });
      if (e) {
        e.staggerUntil = Math.max(e.staggerUntil ?? 0, worldNow() + 1700);
        e.windupUntil = 0;
        this.spend(e, f);
      }
      g?.parried();
      if (e || g) this.open = { until: this.clock + 1.6, move: 'riposte', who: f };
    } else if (l.answer === 'guarded') {
      through = 0.15;
      fightHurts.stood = true;
      if (kit.moves.guardHit) begin(me, kit.moves.guardHit, null);
      const w = behind(f);
      this.shake.kick({ z: -0.05 * w, pitch: 0.012 * w, roll: (w - 1) * 0.02 });
    } else {
      if (l.answer === 'guardBroke') { through = 0.5; if (kit.moves.guardBreak) { begin(me, kit.moves.guardBreak, null); me.reaction = { kind: 'stagger', ms: 0, for: kit.moves.guardBreak.end }; } }
      this.shake.hurt(inView(me.yaw, dir), force);
      if (me.move?.clip !== 'charge') { this.want = null; this.charging = this.meant = false; } // a light one leaves it all in the blade
    }
    return through;
  }
  private blows = 0;

  /** One frame. (x, y, z) is where the soles are, `yaw` the way the view looks, (vx, vz) how the player walks; it answers how far the fight takes them. */
  step(dt: number, at: { x: number; y: number; z: number }, yaw: number, pitch: number, vx: number, vz: number, slow = 1) {
    const { me, kit, out } = this, end = this.ending;
    // The last blow of a fight is seen: time drags as it comes, and longer once it has gone through.
    if (end) slow *= end < 0.55 ? 1 : end < 1 ? 0.6 : end < 1.45 ? 0.32 : 0.8;
    // A frame a second long is no second of the player's: what waits for them, a press or the next cut of a string, is counted in frames then.
    this.clock += Math.min(dt, 0.1);
    this.pitch = pitch; this.look = yaw;
    me.poise = Math.max(0, me.poise - dt * 18);
    this.airborne = this.grounded ? 0 : this.airborne + dt;
    this.ran = vx * Math.sin(yaw) + vz * Math.cos(yaw) > RUNS_MPS && this.grounded ? this.ran + dt : Math.max(0, this.ran - dt * 3);
    me.x = at.x; me.y = at.y; me.z = at.z;
    me.tilt = this.tilt(at, pitch);
    out.x = out.z = 0; out.walk = 1; out.yaw = 0;
    if (!kit) return out;
    this.gather(at);
    this.decide(kit);
    // While a blow is on its way the body turns to whom it is for, a little: the eye stays the player's. A guard turns to whoever strikes next.
    this.going = Math.hypot(vx, vz) > 0.5 ? Math.atan2(vx, vz) : null;
    const t = this.guardHeld && this.comer() || this.target, faced = this.behind && t && Math.hypot(t.x - at.x, t.z - at.z) < 5 ? Math.atan2(t.x - at.x, t.z - at.z) : yaw;
    if (!me.move?.live.length || me.ms >= me.move.next) me.yaw = faced;
    const c = Math.cos(me.yaw), s = Math.sin(me.yaw);
    me.vx = vx * c - vz * s; me.vz = vx * s + vz * c;
    const m = me.move, x0 = me.x, z0 = me.z, dodge = this.dodging > 0;
    if (!m) { me.vx = me.vz = 0; }
    if (dodge) this.dodging = Math.max(0, this.dodging - dt * 1000);
    // A leap's blow waits over the head for the ground, or for one who is up there too, and the weapon's weight brings the hero down.
    const plunges = m?.clip === 'fall' && me.ms < m.live[0][0];
    this.drop = plunges && !this.grounded && me.ms > 90;
    if (plunges && !this.grounded && this.airborne < 2.5 && me.ms + dt * 1000 > m.live[0][0] - 12) slow = 0;
    // What reaches past the blade goes first, as the edge comes live: a hammer's quake has struck whom the hammer then meets.
    if (m && !this.swung && m.live.length && me.held < dt * 1000 && me.ms + dt * 1400 * slow >= m.live[0][0]) {
      this.swung = true;
      if (m.held) this.shake.unleash(m.held);
      this.foresee(m);
      if (m.clip === 'fall' && this.grounded) this.quake(m, this.from_ - at.y);
      this.books?.over();
      this.cut = m;
      this.runsAt = Infinity;
      if (this.books?.swung(m)) {
        for (const f of this.near) me.met.add(f.id);
        bladeThrough(worldNow());
        if (m.held) GameMethods.powers?.unleashed(m.held, me, { x: Math.sin(me.yaw), z: Math.cos(me.yaw) });
      }
      else if (m.clip === 'charged') this.runsAt = furthest(m, kit.style === 'hammer');
    }
    const wasMs = me.ms;
    stepFighter(me, dt, this.near, this.landed, slow);
    const { stage } = this;
    if (stage > this.reached) this.shake.gathers(stage);
    this.reached = stage;
    if (m && m === me.move && this.feel && !this.scraped && !me.back && !me.met.size && me.ms > wasMs && m.clip !== 'finish') {
      const met = scrape(m, wasMs, me.ms, me, this.feel);
      if (met) {
        this.scraped = true;
        // It catches there a moment, unless there is someone to strike beyond.
        if (!me.target) hold(me, met.of === 'earth' ? 30 : 55, 0.12);
        this.shake.land(inView(me.yaw, { x: -met.out.x, y: 0.1, z: -met.out.z }), Math.min(3, m.blow.force) * 0.55);
        this.grazed?.(met, m);
      }
    }
    // Rolled out of, it runs on no further: what the hero is about now is not that blow.
    if (me.move !== this.cut) this.runsAt = Infinity; else if (m && me.ms >= this.runsAt) this.runOn(m);
    if (this.front) this.runFront(this.front, dt);
    // Whoever it was begun on is ended by it, wherever they sank to meanwhile.
    const f = me.move, w = me.target;
    if (f?.clip === 'finish' && w && !w.dead && !me.met.has(w.id) && me.ms >= f.live[f.live.length - 1][1]) {
      me.met.add(w.id);
      const far = Math.hypot(w.x - me.x, w.z - me.z) || 1;
      this.landed(me, w, { ms: me.ms, at: { x: w.x, y: w.y + w.shape[0].b[1], z: w.z }, dir: { x: ((w.x - me.x) / far) * 0.8, y: -0.6, z: ((w.z - me.z) / far) * 0.8 }, along: 0.7, part: 'body' });
    }
    if (this.cut && (me.move !== this.cut || me.ms > this.cut.live[this.cut.live.length - 1][1])) {
      bladeThrough(worldNow());
      if (!this.front) { this.cut = null; this.books?.over(); }
    }
    // Through the player's own eyes no blow turns the body by more than a shoulder's width.
    if (!this.behind) me.yaw = yaw + Math.max(-0.45, Math.min(0.45, wrap(me.yaw - yaw)));
    // The controller moves a dodge itself.
    if (!dodge) { out.x = me.x - x0; out.z = me.z - z0; }
    out.walk = me.held > 0 ? 0 : m && !dodge ? (m.clip === 'charge' ? 0.45 : m.live.length && me.ms < m.out ? 0.18 : 0.6) : me.guard.up ? 0.5 : 1;
    if (me.reaction) out.walk = Math.min(out.walk, this.lies ? 0 : 0.4);
    for (const { f, e } of this.foes.values()) this.spend(e, f);
    this.wears = me.guard.up && !m ? 'guard' : null;
    return out;
  }

  /** Not out on their feet from a blow, or no longer. */
  private get free() { const r = this.me.reaction; return !r || r.ms > (r.kind === 'flinch' ? 160 : r.kind === 'stagger' || r.kind === 'reel' ? 620 : 1e9); }
  /** The guard that is held goes up, if nothing the hero is about keeps it down. */
  private raise() {
    const { me } = this, m = me.move;
    if (!this.guardHeld || me.guard.up || this.dodging || !this.free || m?.clip === 'parry') return;
    if (m?.live.length && !(me.ms < m.live[0][0] - 40 && this.guardAsked > this.cutAt) && me.ms < m.out) return;
    me.guard.up = true; me.guard.since = (this.clock - this.guardAsked) * 1000; me.reaction = null;
    if (m?.live.length || m?.clip === 'charge') me.move = null;
  }
  /** Whose blow is on its way and comes first, for a guard to turn to. */
  private comer(): Fighter | null {
    const { me } = this, now = worldNow();
    let first: Fighter | null = null, least = Infinity;
    for (const { f, e, harm } of this.foes.values()) {
      const at = e.windupUntil ?? 0;
      if (harm && !f.dead && at > now && at < least && Math.hypot(f.x - me.x, f.z - me.z) < 5) { least = at; first = f; }
    }
    return first;
  }

  /** What comes next, of what was asked. */
  private decide(kit: Kit) {
    const { me, clock, free } = this, m = me.move;
    // A guard goes up the moment it may, and drops for a blow.
    this.raise();
    if (!this.guardHeld) me.guard.up = false;
    // A great blow was held for: it waits for the hammer that is still coming down.
    if (this.want && this.want.act !== 'heavy' && clock - this.want.at > KEEP_MS / 1000 && !(this.want.after && (this.want.after === m || !m && free))) this.want = null; // one asked for in a swing that sprang back goes when it has
    const { want } = this;
    if (want && free) {
      const may = !m || !m.live.length && (m.clip === 'charge' || me.ms >= m.next) || m.live.length > 0 && me.ms >= m.next;
      if (may) { this.want = null; this.swing(kit, want.act); return; }
    }
    // Held on past the light one: back it goes, and waits for the hand to let go.
    if (this.charging && free && !this.guardHeld && kit.moves.charge && (!m || m.live.length > 0 && me.ms >= m.next)) { begin(me, kit.moves.charge, null); this.step_ = 0; }
    if (!this.charging && !this.want && m?.clip === 'charge') me.move = null;
  }

  private swing(kit: Kit, act: Act) {
    const { me, clock } = this, n = lightsOf(kit.style);
    let name: string, who = this.best();
    // Held up there by a power, one fights as on the ground.
    if (this.airborne > 0.12 && kit.moves.fall && !GameMethods.powers?.floats()) { name = 'fall'; this.step_ = 0; this.from_ = me.y; } else if (act === 'heavy') { name = this.holds > 1 && kit.moves[`charged${this.holds}`] ? `charged${this.holds}` : 'charged'; this.step_ = 0; } else if (act === 'early') { name = kit.moves.heavy ? 'heavy' : `light${n}`; this.step_ = 0; } else if (this.open && this.opening) {
      name = this.open.move; who = this.open.who; this.step_ = 0;
    } else {
      this.step_ = clock < this.stringUntil ? (this.step_ % n) + 1 : 1;
      name = `light${this.step_}`;
      // At a run the first cut is one long leap behind the point, for whoever is not already in arm's reach.
      if (this.step_ === 1 && this.ran > 0.3 && kit.moves.dash && !(who && Math.hypot(who.x - me.x, who.z - me.z) < 1.9)) name = 'dash';
    }
    this.open = null;
    // One who reels and has little left is ended there and then. A small one has nothing a blade could come down on.
    const last = who && act !== 'heavy' && name !== 'fall' ? this.foes.get(who.id as number)?.e : null, end = kit.moves.finish;
    const tall = who ? who.shape[1].b[1] : 0;
    if (last && end && who && worldNow() < (last.staggerUntil ?? 0) && tall > 1.1 && tall < 2.6 && Math.hypot(who.x - me.x, who.z - me.z) < 3.2 && this.books?.ends?.(last, end.blow.damage) && this.reaches(last)) {
      name = 'finish'; this.step_ = 0;
      last.staggerUntil = Math.max(last.staggerUntil ?? 0, worldNow() + end.live[0][0] + 700);
      if (who.reaction) who.reaction.for = 1e4;
    }
    const m = kit.moves[name];
    if (!m) return;
    me.guard.up = false; me.reaction = null;
    this.swung = false; this.scraped = false; this.cutAt = clock;
    // From behind a blow goes at whom it is for, or the way the player walks.
    if (this.behind) me.yaw = who ? Math.atan2(who.x - me.x, who.z - me.z) : this.books?.toward?.(me, this.going ?? this.look, this.going === null ? 3.2 : 1.7) ?? this.going ?? this.look;
    begin(me, m, who);
    noteSwing(this.step_ || 3, act === 'heavy'); // a friend sees the blow that goes, when it goes: a great answer as the string's last
    this.stringUntil = clock + (m.end + STRING_MS) / 1000;
    this.busy = clock;
    this.books?.takes?.();
    const weight = m.held === 3 ? 'full' : m.held ? 'charged' : m.blow.force >= 4 ? 'heavy' : 'light';
    const lead = Math.max(0, (m.live[0]?.[0] ?? 0) - 70);
    setTimeout(() => { if (me.move === m) fightLine.hear?.swing(kit.style, weight, null, null, bladeBurns()); }, lead);
    if (weight !== 'light' || this.step_ === n) fightLine.hear?.effort(weight === 'light' ? 'light' : 'great');
  }

  /** How far a swing leans up or down: to the middle of whom it is for (a low one from where the lunge ends), else a good part of where the eye looks. */
  private tilt(at: Vec3, pitch: number) {
    const t = this.me.move?.live.length ? this.me.target : null;
    if (!t || t.dead) return Math.max(-0.6, Math.min(0.6, pitch * 0.7));
    const mid = t.y + t.up + (t.aim ?? (t.shape[0].a[1] + t.shape[1].b[1]) * 0.55) - at.y - SHOULDER_M, far = Math.max(0.9, Math.hypot(t.x - at.x, t.z - at.z) - (mid < 0 ? 0.8 : 0));
    return Math.max(-0.7, Math.min(0.5, Math.atan2(mid + 0.12, far)));
  }

  /** Whom a blow is meant for: near, and nearest the middle of the view. */
  private best(): Fighter | null {
    const { me } = this, way = this.behind ? this.going ?? this.look : me.yaw, wide = this.behind ? this.going === null ? 3.2 : 1.7 : 0.95;
    let best: Fighter | null = null, least = Infinity;
    for (const f of this.near) {
      if (f.dead) continue;
      const dx = f.x - me.x, dz = f.z - me.z, d = Math.hypot(dx, dz) - f.shape[0].r, off = Math.abs(wrap(Math.atan2(dx, dz) - way));
      // Nobody who means no harm is struck for standing near: only where the player looks right at them, and no foe is to be had.
      const k = this.foes.get(f.id as number), harm = k?.harm ?? !!this.great(f);
      if (k?.harm && !this.within(k)) continue;
      if (d > 4.2 || off > wide || !harm && (d > 2.2 || Math.abs(wrap(Math.atan2(dx, dz) - this.look)) > 0.35)) continue;
      const cost = d + off * (this.behind ? 1.5 : 2.6) + (harm ? 0 : 100);
      if (cost < least && (!k || this.reaches(k.e))) { least = cost; best = f; }
    }
    return best;
  }

  /** Whom the picture is about: the one last fought while they stand near, else the nearest, and no quick changes of mind. */
  focus(): Fighter | null {
    const { me, looked: was, target: t } = this, far = (f: Fighter) => Math.hypot(f.x - me.x, f.z - me.z);
    const last = me.target && !me.target.dead && this.clock - this.busy < 2.5 && far(me.target) < 5 ? me.target : null;
    if (last) this.looked = last;
    else if (!was || was.dead || !this.near.includes(was) || !this.great(was) && !this.within(this.foes.get(was.id as number)) || far(was) > 5.5 || t && t !== was && far(t) < far(was) - 1.2) this.looked = t;
    return this.looked;
  }
  private looked: Fighter | null = null;
  private front: (Runs & { m: Move; x: number; y: number; z: number; way: { x: number; z: number }; gone: number; met: Set<Fighter['id']> }) | null = null;
  /** When this move's blow runs on past its blade, ms; nothing where it does not. */
  private runsAt = Infinity;
  /** No floor and no wall parts the hero from this one. Asked four times a second, and a tree that passes between them for a moment is no wall. */
  private within(k: Foe | undefined): boolean {
    const { clock } = this;
    if (!k) return false;
    if (clock - k.asked > 0.25) { k.asked = clock; if (this.reaches(k.e)) k.open = clock; }
    return clock - k.open < 0.8;
  }
  /** Everyone near but `who`, on the hero's own floor. The player's own stand aside by themselves (render/CharacterBody.tsx). */
  *others(who: Fighter | null) {
    for (const f of this.near) { const e = this.foes.get(f.id as number)?.e; if (f !== who && Math.abs(f.y - this.me.y) < 2.2 && !e?.isAlly && !e?.isCompanion) yield f; }
  }

  /** Someone to fight is within `far` metres, before the eye and not behind a wall. */
  faces(far: number): boolean {
    const { me } = this;
    for (const { f, e, harm } of this.foes.values()) {
      if (!harm || f.dead || Math.abs(f.y - me.y) > 1.8 || Math.hypot(f.x - me.x, f.z - me.z) - f.shape[0].r > far) continue;
      if (Math.abs(wrap(Math.atan2(f.x - me.x, f.z - me.z) - this.look)) < (this.behind ? 1.4 : 1) && this.reaches(e)) return true;
    }
    for (const { f } of this.greats) if (this.near.includes(f) && Math.hypot(f.x - me.x, f.z - me.z) - f.shape[0].r <= far && Math.abs(wrap(Math.atan2(f.x - me.x, f.z - me.z) - this.look)) < (this.behind ? 1.4 : 1)) return true;
    return false;
  }

  /** A press is a blow now, wherever the ground is: a sword that dug at each step a monster was out of its reach made a pit where neither could strike the other. */
  fights(floor = false): boolean {
    if (!this.ready) return false;
    if (this.faces(ARM_M) || this.throws() || this.meets(floor)) this.metAt = this.clock;
    return this.clock - this.metAt < AFTER_S;
  }
  private metAt = -1e9;

  /** One who means harm is a few steps off, before the eye and in the open; or closer, whatever stands between, where the press would only dig
   *  the `floor`: a wall with somebody behind it is there to be dug through. Who looks down at their feet digs. */
  private meets(floor: boolean): boolean {
    if (this.pitch < -0.9) return false;
    const { me } = this;
    for (const e of mobsQuery.entities as Iterable<Mob>) {
      const dx = e.position.x - me.x, dz = e.position.z - me.z;
      const d = Math.hypot(dx, dz), wide = d > 4.5 ? 0.8 : this.behind ? 1.4 : 1; // from over the shoulder, one at the hero's feet stands well off the way the eye looks
      if (d < NEAR_M && e.health > 0 && isHostile(e) && Math.abs(e.position.y - me.y) < 4 && Math.abs(wrap(Math.atan2(dx, dz) - this.look)) < wide && (floor && d < 4.5 || (this.books?.sees?.(e, me) ?? true))) return true;
    }
    return false;
  }

  /** A weapon that is thrown has someone to throw it at, out where the eye looks. */
  private throws(): boolean {
    if (this.kit?.style !== 'axe' || this.pitch < -0.45) return false; // at one's own feet one digs
    const { me } = this;
    for (const e of mobsQuery.entities as Iterable<Mob>) {
      const dx = e.position.x - me.x, dz = e.position.z - me.z, d = Math.hypot(dx, dz);
      if (d < THROW_M && Math.abs(e.position.y - me.y) < 4 && isHostile(e) && e.health > 0 && Math.abs(wrap(Math.atan2(dx, dz) - this.look)) < 0.3 && this.reaches(e)) return true;
    }
    return false;
  }

  /** The monsters near enough to matter, as fighters. */
  private gather(at: Vec3) {
    const { foes, near, clock } = this;
    // What runs on past the blade goes further than anyone is fought.
    const reach = this.front || this.runsAt < Infinity ? RUNS_M : REACH_M;
    near.length = 0;
    let close = Infinity;
    this.target = null;
    for (const e of mobsQuery.entities as Iterable<Mob>) {
      const dx = e.position.x - at.x, dz = e.position.z - at.z;
      if (Math.abs(dx) > reach || Math.abs(dz) > reach || Math.abs(e.position.y - at.y) > 5) continue;
      const k = this.known(e), { f } = k, d = Math.hypot(dx, dz);
      if (!f.dead) near.push(f);
      if (!f.dead && k.harm && d < close && this.within(k)) { close = d; this.target = f; }
    }
    for (const g of this.greats) {
      const { move: m } = this.me;
      if (!g.stands(at as Vec3, this.look, !!m?.live.length && this.me.target === g.f && this.me.ms < m.out)) continue;
      near.push(g.f);
      const d = Math.max(0, Math.hypot(g.f.x - at.x, g.f.z - at.z) - g.f.shape[0].r);
      if (d < close) { close = d; this.target = g.f; }
    }
    if (this.target && close < 6 && (this.target.move || close < 4)) this.busy = Math.max(this.busy, clock - 2.5);
    for (const [id, k] of foes) {
      if (k.seen !== clock) { foes.delete(id); continue; }
      // One thrown up comes down.
      const { toss } = k.e;
      if (toss && toss !== k.fell && worldNow() - toss.at >= toss.ms) { k.fell = toss; if (toss.h > 0.12) thud({ at: { x: k.f.x, y: k.f.y, z: k.f.z }, weight: Math.min(2.5, 0.5 + toss.h + k.f.shape[1].b[1] * 0.3), loud: true }); }
    }
  }
  /** Everyone a friend's blade could meet within `far` metres of `at` (friendFight.ts). */
  *bodiesNear(at: Vec3, far: number) {
    for (const e of mobsQuery.entities as Iterable<Mob>) {
      if (Math.abs(e.position.x - at.x) > far || Math.abs(e.position.z - at.z) > far || Math.abs(e.position.y - at.y) > 5) continue;
      const { f } = this.known(e);
      if (!f.dead && f.side === 1) yield f;
    }
    for (const { f } of this.greats) if (!f.dead && this.near.includes(f)) yield f; // as it stands before this player
  }
  /** Whether nothing solid stands between whoever is at `from` and `f`. */
  clearTo(f: Fighter, from: Vec3) { const k = this.foes.get(f.id as number); return !k || (this.books?.reaches?.(k.e, from) ?? true); }
  private known(e: Mob): Foe {
    let k = this.foes.get(e.id as number);
    if (!k) {
      const [w, h, d] = bodySizeOf(e), wide = Math.min(w, d) * 0.5 + Math.max(w, d) * 0.5, tall = h * (h > 1.2 ? 1.2 : 1.5);
      k = { f: makeFighter(e.id as number, 1, { shape: person(tall, wide), material: materialOf(e.type), mass: 1 }), e, seen: 0, harm: false, asked: -1e9, open: -1e9 };
      this.foes.set(e.id as number, k);
    }
    const { f } = k;
    k.e = e; k.seen = this.clock; k.harm = isHostile(e);
    f.x = e.position.x; f.z = e.position.z; f.y = e.position.y - 0.55; f.yaw = e.rotation || 0;
    f.dead = !(e.health > 0) || !!e.dyingUntil;
    f.side = canPlayerDamage(e) && (k.harm || this.me.target === f) ? 1 : 0; // a blade passes a friend by, and an ox on its way to a husk
    return k;
  }
  private meet(e: Mob) { return this.known(e).f; }

  /** Whom the blade is about to meet, as everyone stands now: what else this blow throws them by, its quake, a gust or a crescent, waits for that. */
  private foresee(m: Move) {
    const { me } = this, last = m.live[m.live.length - 1][1], within = this.near.filter((f) => Math.hypot(f.x - me.x, f.z - me.z) < 5);
    const f: Fighter = { ...me, met: new Set(), slide: { x: 0, z: 0 }, guard: { ...me.guard }, reaction: null, held: 0 };
    while (within.length && f.move === m && f.ms < last) stepFighter(f, 1 / 60, within, (_, who) => { const k = this.foes.get(who.id as number); if (k) bladeDue(k.e); });
  }

  /** The blade is as far out as it goes, or in the ground: what is left of the blow runs on without it. */
  private runOn(m: Move) {
    const { me } = this, way = { x: Math.sin(me.yaw), z: Math.cos(me.yaw) }, [, , y, z, , , dz] = m.path.reduce((a, k) => (Math.abs(k[0] - this.runsAt) < Math.abs(a[0] - this.runsAt) ? k : a));
    this.runsAt = Infinity;
    if (m.held) GameMethods.powers?.unleashed(m.held, me, way);
    const out = Math.max(0.6, z + dz * m.edge[1]), at = { x: me.x + way.x * out, y: me.y, z: me.z + way.z * out }, runs = this.books?.runs?.(m, { ...at, y: me.y + y }, way, me.y) ?? (m.held && m.held > 1 ? sent(m.held as 2 | 3, this.style) : null);
    if (!runs) return;
    if (runs.ring) { fightLine.hear?.fall(5, [at.x, at.y, at.z]); this.shake.quake(1.5); }
    this.front = { ...runs, m, ...at, way, gone: 0, met: new Set(me.met) };
  }

  private runFront(r: NonNullable<PlayerFight['front']>, dt: number) {
    const { me } = this, { held } = me;
    r.gone += (r.pace ?? RUNS_ON[r.ring ? 'ring' : 'line']) * dt;
    for (const f of this.near) {
      if (f.dead || f.side === me.side || r.met.has(f.id) || me.met.has(f.id) || Math.abs(f.y - r.y) > 1.7) continue;
      const dx = f.x - r.x, dz = f.z - r.z, on = r.ring ? Math.hypot(dx, dz) : dx * r.way.x + dz * r.way.z, off = r.ring ? 0 : Math.abs(dx * r.way.z - dz * r.way.x), wide = f.shape[0].r;
      if (on - wide > Math.min(r.gone, r.far) || on < -0.6 || off - wide > r.wide / 2) continue;
      r.met.add(f.id);
      if (me.move === r.m) me.met.add(f.id); // the blade that is still coming round does not strike them again
      const d = Math.hypot(dx, dz) || 1, w = r.ring ? { x: dx / d, z: dz / d } : r.way, up = r.ring ? 0.45 : 0.12, h = f.y + f.shape[0].b[1];
      this.landed(me, f, { ms: me.ms, at: { x: f.x - w.x * wide, y: h, z: f.z - w.z * wide }, dir: { x: w.x * (1 - up * up), y: up, z: w.z * (1 - up * up) }, along: 1, part: 'body' }, { ...r.m, blow: { ...r.m.blow, damage: r.m.blow.damage * r.share, force: 4, kind: r.ring ? 'blunt' : r.m.blow.kind } }, r.toss);
    }
    me.held = held; // the blade is not in these: the hand goes on
    if (r.gone >= r.far) this.front = null;
  }

  /** Our edge met `foe`, or what ran on from it did. */
  private readonly landed = (by: Fighter, foe: Fighter, hit: Meeting, move: Move | null = by.move, toss = 0) => {
    const k = this.foes.get(foe.id as number), { books } = this, g = this.great(foe);
    if (g && move) {
      const l = strike(by, foe, move, hit, { poise: () => 1e9, hurt: (blow) => g.hurt?.(blow.damage, blow, move) ?? null }, { to: g.bend });
      g.heldUntil = performance.now() + l.hold;
      this.shake.land(inView(by.yaw, l.blow.dir), l.answer === 'killed' ? 5 : l.blow.force);
      this.busy = this.clock;
      return;
    }
    if (!k || !move || !books) return;
    const { e } = k, bend = bendOf(e);
    if (!this.reaches(e)) return; // a wall stands between
    bend.tall = foe.shape[1].b[1] * 1.08;
    const l = strike(by, foe, move, hit, { poise: () => 1e9, hurt: (blow) => books.hurt(e, blow.damage, blow, move) }, { to: bend });
    e.heldUntil = performance.now() + l.hold;
    e.hitDirection = new Vector3(l.blow.dir.x, l.blow.dir.y, l.blow.dir.z);
    if (l.answer === 'killed') {
      const dx = foe.x - by.x, dz = foe.z - by.z, d = Math.hypot(dx, dz) || 1;
      this.falls = e;
      e.felled = { dir: { ...l.blow.dir }, away: { x: dx / d, y: 0, z: dz / d }, at: { ...l.blow.at }, force: l.blow.force };
      this.counts(e, l.blow.at, l.blow.dir);
    }
    // What was thrown at them before the blade was there goes with it now, where it is the greater.
    const t = bladeMet(e);
    if (t && Math.hypot(t.x, t.z) > Math.hypot(foe.slide.x, foe.slide.z)) { foe.slide.x = t.x; foe.slide.z = t.z; toss = Math.max(toss, t.toss); }
    // The great ones take whoever they meet off their feet.
    this.spend(e, foe, Math.max(toss, l.blow.force >= 5 ? 0.75 : move.blow.least === 'knockdown' ? 0.55 : 0), true);
    this.shake.land(inView(by.yaw, l.blow.dir), l.answer === 'killed' ? Math.min(5, l.blow.force + 1) : l.answer === 'immune' ? 2 : l.blow.force);
    this.busy = this.clock;
  };

  /** A blow of ours that no blade landed struck `e`, from (x, z): it is felt all the same. */
  readonly felt = (e: Mob, from: { x: number; z: number }) => {
    const f = this.known(e).f, dx = f.x - from.x, dz = f.z - from.z, d = Math.hypot(dx, dz) || 1, force = this.me.move?.blow.force ?? 4;
    const dir = { x: (dx / d) * 0.92, y: 0.38, z: (dz / d) * 0.92 }, at = { x: f.x - (dx / d) * f.shape[0].r, y: f.y + f.shape[0].b[1], z: f.z - (dz / d) * f.shape[0].r };
    const bend = bendOf(e), dead = !(e.health > 0);
    bend.tall = f.shape[1].b[1] * 1.08;
    bend.strike(inBody(f, dir), { x: 0, y: at.y - f.y, z: 0.2 }, force);
    e.heldUntil = performance.now() + 90;
    e.hitDirection = new Vector3(dir.x, dir.y, dir.z);
    if (dead) { e.felled = { dir, away: { x: dx / d, y: 0, z: dz / d }, at, force }; this.counts(e, at, dir); }
    tell({ blow: { damage: 1, force, poise: 0, kind: 'blunt', by: this.me.id, to: f.id, at, dir, move: '' }, answer: dead ? 'killed' : 'hit', by: this.me, to: f, hold: 90, reaction: null });
    this.shake.land(inView(this.me.yaw, dir), force);
  };

  /** Told of the blow that ends a fight: three or more have fallen, and nobody is left who means harm. */
  ends: ((at: Vec3, dir: Vec3) => void) | null = null;
  private fell = 0; private fellAt = -1e9;
  private counts(e: Mob, at: Vec3, dir: Vec3) {
    this.fell = this.clock - this.fellAt < 20 ? this.fell + 1 : 1;
    this.fellAt = this.clock;
    if (this.fell < 3) return;
    for (const o of mobsQuery.entities as Iterable<Mob>) if (o !== e && o.health > 0 && isHostile(o) && !o.passive && Math.hypot(o.position.x - at.x, o.position.z - at.z) < 20 && Math.abs(o.position.y - at.y) < 6) return;
    this.fell = 0;
    this.ends?.(at, dir);
  }

  /** And one struck a great body at `at`, from `from`. */
  feltByGreat(at: Vec3, from: Vec3, force: Force) {
    const g = this.greats[0], dx = at.x - from.x, dz = at.z - from.z, d = Math.hypot(dx, dz) || 1, dir = { x: (dx / d) * 0.95, y: 0.3, z: (dz / d) * 0.95 };
    if (!g) return;
    g.bend?.strike(inBody(g.f, dir), { x: 0, y: at.y - g.f.y, z: 0.4 }, force * 0.5);
    tell({ blow: { damage: 1, force, poise: 0, kind: 'edge', by: this.me.id, to: g.f.id, at, dir, move: '' }, answer: 'hit', by: this.me, to: g.f, hold: 60, reaction: null });
    this.shake.land(inView(this.me.yaw, dir), force * 0.7);
  }

  /** A leap's blow has struck the ground, `fell` metres down: whoever stands near is thrown off their balance. */
  private quake(m: Move, fell: number) {
    const { me } = this, big = Math.min(1, 0.35 + Math.max(0, fell) * 0.12), at = { x: me.x + Math.sin(me.yaw) * 0.9, y: me.y, z: me.z + Math.cos(me.yaw) * 0.9 };
    thud({ at, weight: Math.min(3, m.blow.force * 0.5 * (0.6 + big)), loud: true, ...(big > 0.42 && { rolls: 0.8 + big * 2.6 }) });
    this.shake.quake(0.6 + big);
    for (const { f, e, harm } of this.foes.values()) {
      const far = Math.hypot(f.x - at.x, f.z - at.z);
      if (!harm || f.dead || far > 2.6 || Math.abs(f.y - me.y) > 1 || !this.reaches(e)) continue;
      f.slide.x += ((f.x - me.x) / (far || 1)) * 0.9 * big; f.slide.z += ((f.z - me.z) / (far || 1)) * 0.9 * big;
      this.spend(e, f, 0.35 * big);
      if (big > 0.6 && !e.remote) e.staggerUntil = Math.max(e.staggerUntil ?? 0, worldNow() + 700);
    }
  }

  /** No wall stands between the hero and this one. */
  private reaches(e: Mob) { return this.books?.reaches?.(e, this.me) ?? true; }

  /** Hands what drove a monster back to the game's own slide, against its walls and floors. `blow`: it was one, and is told to whoever runs it. */
  private spend(e: Mob, f: Fighter, toss = 0, blow = false) {
    const { x, z } = f.slide, far = Math.hypot(x, z);
    if (far < 0.02) return;
    f.slide.x = f.slide.z = 0;
    if (e.gripped) return; // it hangs or flies: powers/bodies.ts moves it
    if (e.remote && !blow) return; // its owner moves it
    slideMob(e, x, z, far, worldNow(), toss);
    if (e.slide && far > 0.9) e.slide.hard = true;
  }
}


/** What a blow does to whoever it meets, besides the hurt: it stops them in their tracks, or takes them off their feet. */
type Weight = 'stops' | 'throws' | null;
/** By the move it comes from: a body thrown at the player stops them, and a big one bowls them over; a quick claw only stings. */
function weighs(e: Mob): Weight {
  const m = kindOf(e.type).moves[e.act ?? ''];
  if (!m) return null;
  return m.how === 'dash' && sizeOf(e.type) > 1.5 ? 'throws' : m.how === 'dash' && sizeOf(e.type) > 0.9 || (m.hurt ?? 1) >= 1.5 ? 'stops' : null;
}

/** The way `dir` goes as a view that looks along `yaw` has it: x right, y up, z ahead. */
function inView(yaw: number, dir: Vec3): Vec3 {
  const b = inBody({ x: 0, y: 0, z: 0, yaw }, dir);
  return { x: -b.x, y: b.y, z: b.z };
}
const BLOW: Move = { id: 'mob.blow', clip: '', live: [[0, 1]], next: 1, out: 1, end: 1, step: [[0, 0]], turn: 0, path: [[0, -0.3, 1.2, 0.5, 0, 0, 1]], edge: [0, 0.1], blow: { damage: 1, force: 2, poise: 20, kind: 'claw' } };

const bends = new WeakMap<Partial<Omit<Mob, 'id'>>, Bend>();
/** How `e` gives way to blows: its drawn body lays this over whatever it is doing. */
export function bendOf(e: Mob): Bend { let b = bends.get(e); if (!b) { b = new Bend(); bends.set(e, b); } return b; }
export const bendIf = (e: Partial<Omit<Mob, 'id'>> | null | undefined) => (e ? bends.get(e) : undefined);

const told = new Set<(l: Landed) => void>();
/** Tells the lights and the sounds of something no edge did. */
function tell(l: Landed) { for (const h of told) h(l); }
/** Everything that lands, whoever struck. */
export function onBlow(f: (l: Landed) => void) { told.add(f); const off = onLanded(f); return () => { told.delete(f); off(); }; }

export const playerFight = new PlayerFight();
fightHurts.receive = playerFight.receive;
export { PARRY_MS };
