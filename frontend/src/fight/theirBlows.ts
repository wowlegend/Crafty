// theirBlows.ts: a blow reaches the player, from a monster, a great one, a friend in a friendly battle or out of the air. Whether it is slipped,
// turned, held or taken, how much of it gets through, and what it does to the hero and to whoever struck it.
import { answered } from '../game/greatOnes.ts';
import { GameMethods } from '../GameMethods.ts';
import { sizeOf } from '../audio/bodies.ts';
import type { Mob } from '../ecs/entity.ts';
import { mobsQuery } from '../ecs/world.ts';
import { kindFor } from '../game/traits.ts';
import { worldNow } from '../game/worldClock.ts';
import { form } from '../powers/form.ts';
import type { Place } from '../types/place.ts';
import { bendOf } from './bend.ts';
import type { Meeting } from './contact.ts';
import { begin, inView, makeFighter, type Fighter } from './fighter.ts';
import type { Foes } from './foes.ts';
import type { Hand } from './hand.ts';
import type { Hero } from './hero.ts';
import { fightHurts } from './hurts.ts';
import { behind, react, strike, tell, PARRY_MS } from './strike.ts';
import type { Move } from './types.ts';

/** How long those about the hero stand still as a blow is slipped at the last moment, ms. */
const SLIPS_MS = 320;
/** What is no blow: it seeps in, and no guard keeps it out. */
const SEEPS = new Set(['fire', 'Burning Lava AOE', 'Shadow Dragon Fire', 'Thorns', 'rift']);
/** What a raised guard turns or stops: all else that is no monster's own arm is too great for it. */
const LIGHT = new Set(['projectile', 'lob']);
const BLOW: Move = { id: 'mob.blow', clip: '', live: [[0, 1]], next: 1, out: 1, end: 1, step: [[0, 0]], turn: 0, path: [[0, -0.3, 1.2, 0.5, 0, 0, 1]], edge: [0, 0.1], blow: { damage: 1, force: 2, poise: 20, kind: 'claw' } };

/** What a blow does to whoever it meets, besides the hurt: it stops them in their tracks, or takes them off their feet. */
type Weight = 'stops' | 'throws' | null;
/** By the move it comes from: a body thrown at the player stops them, and a big one bowls them over; a quick claw only stings. */
function weighs(e: Mob): Weight {
  const m = kindFor(e.type, e.trait).moves[e.act ?? ''];
  if (!m) return null;
  return m.how === 'dash' && sizeOf(e.type) > 1.5 ? 'throws' : m.how === 'dash' && sizeOf(e.type) > 0.9 || (m.hurt ?? 1) >= 1.5 ? 'stops' : null;
}

export class TheirBlows {
  private readonly hero: Hero;
  private readonly foes: Foes;
  private readonly hand: Hand;
  /** Who strikes and is nobody near: what bursts, a friend. */
  private readonly stranger = makeFighter('stranger', 1);
  /** Until then no blow throws the hero off their feet again: two foes who take turns would never let go. */
  private steady = -1e9;
  private blows = 0;
  private slippedAt = -1;
  constructor(hero: Hero, foes: Foes, hand: Hand) { this.hero = hero; this.foes = foes; this.hand = hand; }

  /** A dodge that a blow went past. `told`: the blow met the roll itself, and strike() has said so. */
  slipped(e: { id?: unknown }, told = false) {
    const { hero, foes } = this, { me } = hero, f = foes.foeOf(e);
    if (!f) return;
    if (this.slippedAt !== hero.clock) { // one roll, seen and heard once, however many strike together
      this.slippedAt = hero.clock;
      if (!told) tell({ blow: { damage: 0, force: 3, poise: 0, kind: 'claw', by: f.id, to: me.id, at: { x: me.x, y: me.y + 1.1, z: me.z }, dir: { x: 0, y: 0, z: 1 }, move: '' }, answer: 'dodged', by: f, to: me, hold: 0, reaction: null });
      hero.shake.kick({ fov: 7, z: 0.03 });
    }
    // For a breath nobody moves but the hero, and whoever is in the middle of a blow, which lands when its arm comes round. One that a friend's
    // browser moves would slide on over the grass.
    const till = performance.now() + SLIPS_MS, now = worldNow();
    for (const k of foes.all.values()) {
      if (!k.harm || k.f.dead || k.e.remote || k.e.rushing || (k.e.windupUntil ?? 0) > now || Math.hypot(k.f.x - me.x, k.f.z - me.z) > 8) continue;
      k.e.heldUntil = Math.max(k.e.heldUntil ?? 0, till);
      k.e.stillUntil = now + SLIPS_MS;
    }
    // What comes next finds them open.
    hero.open = { until: hero.clock + 1.1, move: 'counter', who: f };
  }

  /** A blow of a friendly battle reached the player, and `answer` is what the battle's own rules made of it (net/duel.ts): the body, the sound and
   *  the view do as they do at any other. False while there is no fight to show it. */
  sparred(from: Place, share: number, heavy: boolean, answer: 'parry' | 'guard' | null): boolean {
    const { hero, stranger: f } = this, { me } = hero, p = 'x' in from ? from : { x: from[0], z: from[2] };
    if (!hero.ready) return false;
    f.x = p.x; f.y = me.y; f.z = p.z; f.reaction = null; f.move = null;
    // The word comes a moment after the guard it speaks of.
    if (answer) { me.guard.up = true; me.guard.since = answer === 'parry' ? 0 : 1e4; me.yaw = Math.atan2(f.x - me.x, f.z - me.z); } else if (me.guard.up) me.guard.since = 1e4;
    this.struck(null, f, share, 1, heavy ? 'heavy' : 'yes');
    fightHurts.stood = false;
    return true;
  }

  /** A friend turned this player's blow away: it leaves them open for `ms`. */
  turnedAway(ms: number) {
    const { hero } = this;
    if (!hero.ready) return;
    this.hand.drops();
    react(hero.me, 'reel', { x: 0, y: 0, z: -1 }, ms);
    hero.shake.kick({ z: 0.05, pitch: 0.02 });
  }

  /** A blow reaches the player at last (store damagePlayer), from whomever. Says how much of it gets through, 0 to 1; null for what is no blow. */
  readonly receive = (damage: number, source: string, from: Place | null, key: string | number, full: number): number | null => {
    const { hero, foes, stranger: f } = this, { me } = hero;
    if (hero.ready && me.move?.clip === 'finish') return 0; // nor does fire
    if (!hero.ready || !from || SEEPS.has(source)) return null;
    if (!me.guard.up && GameMethods.powers?.slips()) { fightHurts.stood = true; return 0; }
    const id = typeof key === 'string' && source === 'melee' && key.startsWith('mob:') ? Number(key.slice(4)) : NaN;
    for (const e of mobsQuery.entities as Iterable<Mob>) if (e.id === id) return this.struck(e, foes.known(e).f, damage, full, undefined, weighs(e));
    for (const g of foes.greats) {
      const turns = g.answersFor(source);
      if (turns) return this.struck(null, g.f, damage, full, turns === 'yes' ? 'yes' : 'heavy', turns === 'throws' ? 'throws' : null, from);
    }
    const p = 'x' in from ? from : { x: from[0], z: from[2] };
    // What bursts where they stand comes from ahead of them.
    f.x = p.x; f.y = me.y; f.z = p.z; f.reaction = null; f.move = null;
    if (Math.hypot(f.x - me.x, f.z - me.z) < 0.3) { f.x = me.x + Math.sin(me.yaw); f.z = me.z + Math.cos(me.yaw); }
    // A stamp that shakes an island: a guard breaks some of it, and no blade ever turns it.
    this.hand.raises();
    if (!LIGHT.has(source)) me.guard.since = Math.max(me.guard.since, PARRY_MS + 1);
    return this.struck(null, f, damage, full, LIGHT.has(source) ? 'yes' : 'heavy', source === 'slam' ? 'throws' : null);
  };

  private struck(e: Mob | null, f: Fighter, damage: number, full: number, guard?: 'yes' | 'heavy', weight: Weight = null, from?: Place): number {
    const { hero, foes } = this, { me, kit } = hero;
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
    const hit: Meeting = { ms: 0, at: { x: me.x - (dx / d) * 0.34, y: me.y + 1.2, z: me.z - (dz / d) * 0.34 }, dir, part: 'body' };
    const move: Move = { ...BLOW, blow: { damage: 1, force, poise: 25, kind: 'claw', push: 0.35 + force * 0.12, least: throws ? 'knockdown' : force > 3 || weight ? 'stagger' : 'flinch', guard: guard ?? (force > 3 ? 'heavy' : 'yes') } };
    let through = 1;
    f.move = move;
    // A guard asked for since the last frame counts: pressed just as the blow lands is as well timed as it gets.
    this.hand.raises();
    // No blow throws one who stands as tall as a house, or flies as a dragon.
    const steady = hero.clock < this.steady || form.tall > 1.5 || form.dragon > 0.5;
    if (steady) { me.poise = 0; move.blow.least = 'flinch'; }
    const l = strike(f, me, move, hit, { poise: () => (steady ? 1e9 : 75), hurt: () => null }, { to: hero.bend, by: e ? bendOf(e) : foes.great(f)?.bend }, kit.moves.parry);
    hero.busy = hero.fought = hero.clock;
    if (me.reaction && me.reaction.kind !== 'flinch' && !steady) this.steady = hero.clock + 2.4;
    const g = foes.great(f);
    if (l.answer === 'dodged') { fightHurts.stood = true; if (e || g) this.slipped(e ?? g!.f, true); return 0; }
    if (l.answer === 'parried') {
      through = 0;
      fightHurts.stood = true;
      GameMethods.powers?.parried(e, f);
      GameMethods.gifts?.parried(f);
      hero.shake.kick({ z: -0.05, fov: -4.5, roll: 0.03, pitch: 0.012 });
      if (e) {
        if (e.great) answered(e, 'parry', worldNow()); else e.staggerUntil = Math.max(e.staggerUntil ?? 0, worldNow() + 1700);
        e.windupUntil = 0; e.parriedAt = worldNow();
        foes.spend(e, f);
      }
      g?.parried();
      if (e || g) hero.open = { until: hero.clock + 1.6, move: 'riposte', who: f };
    } else if (l.answer === 'guarded') {
      through = 0.15;
      fightHurts.stood = true;
      GameMethods.powers?.guarded(e);
      if (kit.moves.guardHit) begin(me, kit.moves.guardHit, null);
      const w = behind(f);
      hero.shake.kick({ z: -0.05 * w, pitch: 0.012 * w, roll: (w - 1) * 0.02 });
    } else {
      if (l.answer === 'guardBroke') { through = 0.5; if (kit.moves.guardBreak) { begin(me, kit.moves.guardBreak, null); me.reaction = { kind: 'stagger', ms: 0, for: kit.moves.guardBreak.end }; } }
      hero.shake.hurt(inView(me.yaw, dir), force);
      if (me.move?.clip !== 'charge') this.hand.drops(); // a light one leaves it all in the blade
    }
    return through;
  }
}
