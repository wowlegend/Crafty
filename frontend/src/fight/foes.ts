// foes.ts: who is near the hero: each monster in reach as one who can be fought, blade to body, and which of them it is about.
import type { Mob } from '../ecs/entity.ts';
import { mobsQuery } from '../ecs/world.ts';
import { materialOf } from '../audio/bodies.ts';
import { canPlayerDamage, isHostile } from '../combat/targeting.ts';
import { bossCombat } from '../game/bossCombat.ts';
import { ARROW_SPEED } from '../game/enemyProjectiles.ts';
import { kindOf } from '../game/mobMoves.ts';
import { bodySizeOf, slideMob } from '../game/mobSlide.ts';
import { worldNow } from '../game/worldClock.ts';
import type { Great } from './dragonFoe.ts';
import { makeFighter, person, wrap, type Fighter } from './fighter.ts';
import type { Hero } from './hero.ts';
import { thud } from './thuds.ts';
import type { Vec3 } from './types.ts';

/** An axe goes for whoever is this near and looked at. */
const THROW_M = 12;
/** At arm's length a press is a blow; and so it is with one in plain sight this near. */
const ARM_M = 3.4, NEAR_M = 7;
/** With nobody to fight about, a blow goes for the animal this near before the hero, radians wide: snails and small clouds ran round a boy of ten, who
 *  dug a hole at every miss (playtest, 1 Jan 2027). */
const PREY_M = 3, PREY_WIDE = 0.9;
/** And for so long after: the hand that felled the last one has often begun another. */
const AFTER_S = 1.2;

/** The dragon's own are to be guarded from this far off. */
const DRAGON_M = 45;
const shots = new Map<string, number>();
/** How far a monster of this kind shoots or throws, 0 for one that does neither. */
function shotOf(type: string): number {
  let far = shots.get(type);
  if (far === undefined) shots.set(type, far = Math.max(0, ...Object.values(kindOf(type).moves).filter((m) => m.how === 'shoot' || m.how === 'lob').map((m) => m.to)));
  return far;
}

interface Foe { f: Fighter; e: Mob; seen: number; /** The toss whose end was told. */ fell?: Mob['toss']; /** It means harm: only such a one is fought unasked. */ harm: boolean; /** When a way to it was last looked for, and last found, on the fight's clock. */ asked: number; open: number }

export class Foes {
  private readonly hero: Hero;
  readonly all = new Map<number, Foe>();
  /** Those of them who stand, and the great ones a blade could meet now. */
  readonly near: Fighter[] = [];
  /** Whom the hero cannot walk through (shoulders.ts): those who mean harm and stand on their own feet. Friends, animals and the village are in nobody's way. */
  readonly solid: Fighter[] = [];
  /** Those who are fought and are no monsters of the field (dragonFoe.ts). */
  readonly greats: Great[] = [];
  /** The nearest who means harm, for the head to follow. */
  target: Fighter | null = null;
  private looked: Fighter | null = null;
  /** When a press was last a blow. */
  private metAt = -1e9;
  private readonly from = { x: 0, z: 0 };
  constructor(hero: Hero) { this.hero = hero; }

  great(f: Fighter | null) { return f && this.greats.find((g) => g.f === f); }
  /** Nobody is near. */
  clear() { this.target = this.looked = null; this.near.length = this.solid.length = 0; this.all.clear(); }

  /** Where whom they fight stands from the hero, for the view to stay with (follow.ts): null while they fight nobody. */
  opponent(): { x: number; z: number } | null {
    const { me, clock, fought, ending } = this.hero;
    if (clock - fought > 2.8 || ending) return null;
    const f = this.focus();
    if (!f || f.dead || Math.hypot(f.x - me.x, f.z - me.z) > 6.5) return null;
    this.from.x = f.x - me.x; this.from.z = f.z - me.z;
    return this.from;
  }

  /** The fighter who stands for `e`, if it is near. */
  foeOf(e: { id?: unknown }) { return this.all.get(e.id as number)?.f ?? this.greats.find((g) => g.f.id === e.id)?.f ?? null; }

  /** Whom the picture is about: the one last fought while they stand near, else the nearest, and no quick changes of mind. */
  focus(): Fighter | null {
    const { looked: was, target: t } = this, { me } = this.hero, far = (f: Fighter) => Math.hypot(f.x - me.x, f.z - me.z);
    const last = me.target && !me.target.dead && this.hero.clock - this.hero.busy < 2.5 && far(me.target) < 5 ? me.target : null;
    if (last) this.looked = last;
    else if (!was || was.dead || !this.near.includes(was) || !this.great(was) && !this.within(this.all.get(was.id as number)) || far(was) > 5.5 || t && t !== was && far(t) < far(was) - 1.2) this.looked = t;
    return this.looked;
  }

  /** No floor and no wall parts the hero from this one. Asked four times a second, and a tree that passes between them for a moment is no wall. */
  within(k: Foe | undefined): boolean {
    const { clock } = this.hero;
    if (!k) return false;
    if (clock - k.asked > 0.25) { k.asked = clock; if (this.reaches(k.e)) k.open = clock; }
    return clock - k.open < 0.8;
  }

  /** Everyone near but `who`, on the hero's own floor. The player's own stand aside by themselves (render/CharacterBody.tsx). */
  *others(who: Fighter | null) {
    for (const f of this.near) { const e = this.all.get(f.id as number)?.e; if (f !== who && Math.abs(f.y - this.hero.me.y) < 2.2 && !e?.isAlly && !e?.isCompanion) yield f; }
  }

  /** Someone to fight is within `far` metres, before the eye and not behind a wall. */
  faces(far: number): boolean {
    const { me, look, behind } = this.hero, wide = behind ? 1.4 : 1;
    for (const { f, e, harm } of this.all.values()) {
      if (!harm || f.dead || Math.abs(f.y - me.y) > 1.8 || Math.hypot(f.x - me.x, f.z - me.z) - f.shape[0].r > far) continue;
      if (Math.abs(wrap(Math.atan2(f.x - me.x, f.z - me.z) - look)) < wide && this.reaches(e)) return true;
    }
    for (const { f } of this.greats) if (this.near.includes(f) && Math.hypot(f.x - me.x, f.z - me.z) - f.shape[0].r <= far && Math.abs(wrap(Math.atan2(f.x - me.x, f.z - me.z) - look)) < wide) return true;
    return false;
  }

  /** A press is a blow now, wherever the ground is: a sword that dug at each step a monster was out of its reach made a pit where neither could strike the other. */
  fights(floor = false): boolean {
    if (!this.hero.ready) return false;
    if (this.faces(ARM_M) || this.throws() || this.meets(floor) || floor && this.prey()) this.metAt = this.hero.clock;
    return this.hero.clock - this.metAt < AFTER_S;
  }

  /** One who means harm is a few steps off, before the eye and in the open; or closer, whatever stands between, where the press would only dig
   *  the `floor`: a wall with somebody behind it is there to be dug through. Who looks down at their feet digs. */
  private meets(floor: boolean): boolean {
    const { me, pitch, look, behind, books } = this.hero;
    if (pitch < -0.9) return false;
    for (const e of mobsQuery.entities as Iterable<Mob>) {
      const dx = e.position.x - me.x, dz = e.position.z - me.z;
      const d = Math.hypot(dx, dz), wide = d > 4.5 ? 0.8 : behind ? 1.4 : 1; // from over the shoulder, one at the hero's feet stands well off the way the eye looks
      if (d < NEAR_M && e.health > 0 && isHostile(e) && Math.abs(e.position.y - me.y) < 4 && Math.abs(wrap(Math.atan2(dx, dz) - look)) < wide && (floor && d < 4.5 || (books?.sees?.(e, me) ?? true))) return true;
    }
    return false;
  }

  /** A weapon that is thrown has someone to throw it at, out where the eye looks. */
  private throws(): boolean {
    const { me, kit, pitch, look } = this.hero;
    if (kit?.style !== 'axe' || pitch < -0.45) return false; // at one's own feet one digs
    for (const e of mobsQuery.entities as Iterable<Mob>) {
      const dx = e.position.x - me.x, dz = e.position.z - me.z, d = Math.hypot(dx, dz);
      if (d < THROW_M && Math.abs(e.position.y - me.y) < 4 && isHostile(e) && e.health > 0 && Math.abs(wrap(Math.atan2(dx, dz) - look)) < 0.3 && this.reaches(e)) return true;
    }
    return false;
  }

  /** The monsters near enough to matter, as fighters. */
  gather(at: Vec3, reach: number) {
    const { all, near, solid, hero } = this, { clock, me } = hero;
    near.length = solid.length = 0;
    let close = Infinity;
    this.target = null;
    for (const e of mobsQuery.entities as Iterable<Mob>) {
      const dx = e.position.x - at.x, dz = e.position.z - at.z;
      if (Math.abs(dx) > reach || Math.abs(dz) > reach || Math.abs(e.position.y - at.y) > 5) continue;
      const k = this.known(e), { f } = k, d = Math.hypot(dx, dz);
      if (!f.dead) near.push(f);
      if (!f.dead && k.harm && !e.rushing && !e.gripped) solid.push(f);
      if (!f.dead && k.harm && d < close && this.within(k)) { close = d; this.target = f; }
    }
    for (const g of this.greats) {
      const { move: m } = me;
      if (!g.stands(at, hero.look, !!m?.live.length && me.target === g.f && me.ms < m.out)) continue;
      near.push(g.f);
      const d = Math.max(0, Math.hypot(g.f.x - at.x, g.f.z - at.z) - g.f.shape[0].r);
      if (d < close) { close = d; this.target = g.f; }
    }
    if (this.target && close < 6 && (this.target.move || close < 4)) hero.busy = Math.max(hero.busy, clock - 2.5);
    for (const [id, k] of all) {
      if (k.seen !== clock) { all.delete(id); continue; }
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

  /** Whether nothing solid stands between whoever is at `from` and `f`, whom their edge met at `met`. */
  clearTo(f: Fighter, from: Vec3, met: Vec3) {
    const k = this.all.get(f.id as number), { books } = this.hero;
    return (k ? books?.reaches?.(k.e, from) : this.great(f) && books?.reachesGreat?.(from, met)) ?? true;
  }

  known(e: Mob): Foe {
    let k = this.all.get(e.id as number);
    if (!k) {
      const [w, h, d] = bodySizeOf(e), wide = Math.min(w, d) * 0.5 + Math.max(w, d) * 0.5, tall = h * (h > 1.2 ? 1.2 : 1.5);
      k = { f: makeFighter(e.id as number, 1, { shape: person(tall, wide), material: materialOf(e.type), mass: 1 }), e, seen: 0, fell: e.toss && worldNow() - e.toss.at >= e.toss.ms ? e.toss : undefined, harm: false, asked: -1e9, open: -1e9 }; // one who came down before they were near is not told of now
      this.all.set(e.id as number, k);
    }
    const { f } = k;
    k.e = e; k.seen = this.hero.clock; k.harm = isHostile(e);
    f.x = e.position.x; f.z = e.position.z; f.y = e.position.y - 0.55; f.yaw = e.rotation || 0;
    f.dead = !(e.health > 0) || !!e.dyingUntil;
    f.side = canPlayerDamage(e) && (k.harm || this.hero.me.target === f) ? 1 : 0; // a blade passes a friend by, and an ox on its way to a husk
    return k;
  }

  /** Who in sight shoots or throws at the hero from further off than arms reach: whoever draws or whose arrow is on its way, else, unless only those are `coming`, the nearest. */
  shooter(coming = false): Mob | null {
    const { me, books } = this.hero, now = worldNow();
    let first: Mob | null = null, least = Infinity;
    for (const e of mobsQuery.entities as Iterable<Mob>) {
      const far = shotOf(e.type), d = Math.hypot(e.position.x - me.x, e.position.z - me.z), comes = (e.windupUntil ?? 0) > now || now - (e.lastAttackTime ?? -Infinity) < (d / ARROW_SPEED) * 1000, cost = d - (comes ? 100 : 0);
      if (far && (comes || !coming) && d < far + 1 && cost < least && e.isAggro && e.health > 0 && isHostile(e) && Math.abs(e.position.y - me.y) < 12 && (books?.sees?.(e, me) ?? true)) { first = e; least = cost; }
    }
    return first;
  }
  /** What a hand with one button for the guard and the building goes by: whether anybody could strike or shoot the hero now. */
  threatens(): boolean {
    if (this.target) return true;
    const { me } = this.hero, { position: b, active, health } = bossCombat;
    return active && health > 0 && Math.hypot(b.x - me.x, b.z - me.z) < DRAGON_M || !!this.shooter();
  }

  /** Whose blow is on its way and comes first, for a guard to turn to. */
  comer(): Fighter | null {
    const { me } = this.hero, now = worldNow();
    let first: Fighter | null = null, least = Infinity;
    for (const { f, e, harm } of this.all.values()) {
      const at = e.windupUntil ?? 0;
      if (harm && !f.dead && at > now && at < least && Math.hypot(f.x - me.x, f.z - me.z) < 5) { least = at; first = f; }
    }
    return first;
  }

  /** Whom a blow is meant for: near, and nearest the middle of the view. */
  best(): Fighter | null {
    const { me, behind, going, look } = this.hero, way = behind ? going ?? look : me.yaw, wide = behind ? going === null ? 3.2 : 1.7 : 0.95;
    const most = 4.2 + (this.hero.kit?.more ?? 0);
    const prey = this.prey();
    let best: Fighter | null = null, least = Infinity;
    for (const f of this.near) {
      if (f.dead) continue;
      const dx = f.x - me.x, dz = f.z - me.z, d = Math.hypot(dx, dz) - f.shape[0].r, off = Math.abs(wrap(Math.atan2(dx, dz) - way));
      // Nobody who means no harm is struck for standing near while a foe is: only where the player looks right at them, and none is to be had.
      const k = this.all.get(f.id as number), harm = k?.harm ?? !!this.great(f);
      if (k?.harm && !this.within(k)) continue;
      if (d > most || off > wide || !harm && f !== prey && (d > 2.2 || Math.abs(wrap(Math.atan2(dx, dz) - look)) > 0.35)) continue;
      const cost = d + off * (behind ? 1.5 : 2.6) + (harm ? 0 : 100);
      if (cost < least && (!k || this.reaches(k.e))) { least = cost; best = f; }
    }
    return best;
  }

  /** The animal a blow would be for, where nobody who means harm is near. Who looks down at their feet digs. */
  private prey(): Fighter | null {
    const { me, look, behind, pitch } = this.hero;
    let best: Fighter | null = null, least = PREY_M;
    if (this.target || !behind || pitch < -0.9) return null;
    for (const { f, e, harm } of this.all.values()) {
      const dx = f.x - me.x, dz = f.z - me.z, d = Math.hypot(dx, dz) - f.shape[0].r;
      if (!harm && !f.dead && canPlayerDamage(e) && d < least && Math.abs(f.y - me.y) < 1.8 && Math.abs(wrap(Math.atan2(dx, dz) - look)) < PREY_WIDE && this.reaches(e)) { least = d; best = f; }
    }
    return best;
  }

  /** No wall stands between the hero and this one. */
  reaches(e: Mob) { return this.hero.books?.reaches?.(e, this.hero.me) ?? true; }

  /** Hands what drove a monster back to the game's own slide, against its walls and floors. `blow`: it was one, and is told to whoever runs it. */
  spend(e: Mob, f: Fighter, toss = 0, blow = false) {
    const { x, z } = f.slide, far = Math.hypot(x, z);
    if (far < 0.02) return;
    f.slide.x = f.slide.z = 0;
    if (e.gripped) return; // it hangs or flies: powers/bodies.ts moves it
    if (e.remote && !blow) return; // its owner moves it
    slideMob(e, x, z, far, worldNow(), toss);
    if (e.slide && far > 0.9) e.slide.hard = true;
  }
}
