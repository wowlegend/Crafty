// hand.ts: what the hand asks for, and what the hero begins of it: the next cut of a string, a blow held for, the answer to an opening, the end of
// one who reels. A press waits a moment for its turn; begun, it is the body's own affair (fighter.ts) and its edge's (edge.ts).
import { GameMethods } from '../GameMethods.ts';
import { fightLine } from '../audio/fightLine.ts';
import { cancelHeavy, isHeavyHeld } from '../game/heavyAttack.ts';
import { noteSwing } from '../game/playerDeeds.ts';
import { worldNow } from '../game/worldClock.ts';
import { bladeBurns } from '../powers/caster.ts';
import type { Stage } from './charge.ts';
import type { Edge } from './edge.ts';
import { begin } from './fighter.ts';
import type { Foes } from './foes.ts';
import type { Hero } from './hero.ts';
import type { Kit } from './heroKit.ts';
import { lightsOf } from './moves/shapes.ts';
import type { Move } from './types.ts';

/** A tap, a full hold, and a hold let go before it was full: that one is the string's last and biggest cut. */
export type Act = 'light' | 'heavy' | 'early';
/** A press waits this long for its turn. */
const KEEP_MS = 320;
const STRING_MS = 420;

export class Hand {
  private readonly hero: Hero;
  private readonly foes: Foes;
  private readonly edge: Edge;
  /** Which cut of its string the hand is at, 0 for a blow that is none; and until when the next one follows on it. */
  private nth = 0;
  private stringUntil = 0;
  private want: { act: Act; at: number; /** Made as this blow landed, or was turned away: it waits for its end, however long that is held. */ after: Move | null } | null = null;
  private charging = false;
  /** How far the great blow had come that was let go last. */
  private holds: Stage = 1;
  private meant = false;
  constructor(hero: Hero, foes: Foes, edge: Edge) { this.hero = hero; this.foes = foes; this.edge = edge; }

  /** Whatever it asked for is off. */
  drops() { this.want = null; this.charging = this.meant = false; }
  /** A roll: what waited for its turn is off, though the button may still be down for a great one. */
  rolls() { this.want = null; this.meant = false; }

  /** A press: the blow goes now, or as soon as the one before it lets go. */
  press(act: Act) {
    const { hero } = this, { move: m, ms } = hero.me;
    if (act === 'heavy') { this.meant = false; this.holds = hero.stage || 1; }
    // The answer to a blow turned away waits out the hold the two are in, however soon it is asked for.
    this.want = { act, at: hero.clock, after: m && (m.clip === 'parry' || m.live.length && ms >= m.live[0][0] - 80) ? m : null };
    hero.busy = hero.fought = hero.clock;
  }

  /** The button is still down long enough to mean it: the weapon goes back for a great one. */
  charge(on: boolean) { this.charging = on; }

  /** No hand is at the controls: nothing that was held is held on to. */
  forget() { this.hero.waits(); this.charging = this.meant = false; }

  /** The hand let go before the great blow was ready: a weapon drawn back still comes round. */
  letGo() { if (this.meant || this.hero.me.move?.clip === 'charge') this.press('early'); this.meant = false; }

  /** The great blow is asked for by a button of its own: let go however early, it still swings. */
  mean() { this.meant = true; }

  /** The guard goes up if it may. One that goes up over a great blow puts that away, whoever still has the button down. */
  raises() {
    if (!this.hero.raise() || !isHeavyHeld()) return;
    cancelHeavy();
    this.charging = this.meant = false;
  }

  /** What comes next, of what was asked. */
  step(kit: Kit) {
    const { hero } = this, { me, clock, free } = hero, m = me.move;
    // A guard goes up the moment it may, and drops for a blow.
    this.raises();
    if (!hero.guardHeld) me.guard.up = false;
    // A great blow was held for: it waits for the hammer that is still coming down.
    if (this.want && this.want.act !== 'heavy' && clock - this.want.at > KEEP_MS / 1000 && !(this.want.after && (this.want.after === m || !m && free))) this.want = null; // one asked for in a swing that sprang back goes when it has
    const { want } = this;
    if (want && free) {
      const may = !m || !m.live.length && (m.clip === 'charge' || me.ms >= m.next) || m.live.length > 0 && me.ms >= m.next;
      if (may) { this.want = null; this.swing(kit, want.act); return; }
    }
    // Held on past the light one: back it goes, and waits for the hand to let go.
    if (this.charging && free && !hero.guardHeld && kit.moves.charge && (!m || m.live.length > 0 && me.ms >= m.next)) { begin(me, kit.moves.charge, null); this.nth = 0; }
    if (!this.charging && !this.want && m?.clip === 'charge') me.move = null;
  }

  private swing(kit: Kit, act: Act) {
    const { hero, foes } = this, { me, clock, behind, going, look, books } = hero, n = lightsOf(kit.style);
    let name: string, who = foes.best();
    // Held up there by a power, one fights as on the ground.
    if (hero.airborne > 0.12 && kit.moves.fall && !GameMethods.powers?.floats()) { name = act === 'heavy' && kit.moves[`fall${this.holds}`] ? `fall${this.holds}` : 'fall'; this.nth = 0; }
    else if (act === 'heavy') { name = this.holds > 1 && kit.moves[`charged${this.holds}`] ? `charged${this.holds}` : 'charged'; this.nth = 0; }
    else if (act === 'early') { name = kit.moves.heavy ? 'heavy' : `light${n}`; this.nth = 0; }
    else if (hero.open && hero.opening) { name = hero.open.move; who = hero.open.who; this.nth = 0; }
    else {
      this.nth = clock < this.stringUntil ? (this.nth % n) + 1 : 1;
      name = `light${this.nth}`;
      // At a run the first cut is one long leap behind the point, for whoever is not already in arm's reach.
      if (this.nth === 1 && hero.ran > 0.3 && kit.moves.dash && !(who && Math.hypot(who.x - me.x, who.z - me.z) < 1.9)) name = 'dash';
    }
    hero.open = null;
    // One who reels and has little left is ended there and then. A small one has nothing a blade could come down on.
    const last = who && act !== 'heavy' && name !== 'fall' ? foes.all.get(who.id as number)?.e : null, end = kit.moves.finish;
    const tall = who ? who.shape[1].b[1] : 0;
    if (last && end && who && worldNow() < (last.staggerUntil ?? 0) && tall > 1.1 && tall < 2.6 && Math.hypot(who.x - me.x, who.z - me.z) < 3.2 && books?.ends?.(last, end.blow.damage) && foes.reaches(last)) {
      name = 'finish'; this.nth = 0;
      last.staggerUntil = Math.max(last.staggerUntil ?? 0, worldNow() + end.live[0][0] + 700);
      if (who.reaction) who.reaction.for = 1e4;
    }
    const m = kit.moves[name];
    if (!m) return;
    me.guard.up = false; me.reaction = null;
    this.edge.fresh(); hero.cutAt = clock;
    // From behind a blow goes at whom it is for, or the way the player walks.
    if (behind) me.yaw = who ? Math.atan2(who.x - me.x, who.z - me.z) : books?.toward?.(me, going ?? look, going === null ? 3.2 : 1.7) ?? going ?? look;
    if (m.lunge) hero.dodging = 0; // back out of the roll
    begin(me, m, who);
    noteSwing(this.nth || 3, act === 'heavy'); // a friend sees the blow that goes, when it goes: a great answer as the string's last
    this.stringUntil = clock + (m.end + STRING_MS) / 1000;
    hero.busy = clock;
    books?.takes?.();
    const weight = m.held === 3 ? 'full' : m.held ? 'charged' : m.blow.force >= 4 ? 'heavy' : 'light';
    const lead = Math.max(0, (m.live[0]?.[0] ?? 0) - 70);
    setTimeout(() => { if (me.move === m) fightLine.hear?.swing(kit.style, weight, null, null, bladeBurns()); }, lead);
    if (weight !== 'light' || this.nth === n) fightLine.hear?.effort(weight === 'light' ? 'light' : 'great');
  }
}
