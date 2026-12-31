// ourBlows.ts: the player's edge has met somebody: the harm by the game's books, how long it holds the two, how the one who was struck gives way,
// flies or falls, and what the view feels of it.
import { Vector3 } from 'three';
import type { Mob } from '../ecs/entity.ts';
import { mobsQuery } from '../ecs/world.ts';
import { isHostile } from '../combat/targeting.ts';
import { bladeMet } from '../game/mobSlide.ts';
import { worldNow } from '../game/worldClock.ts';
import { bendOf } from './bend.ts';
import type { Meeting } from './contact.ts';
import { inBody, inView, type Fighter } from './fighter.ts';
import type { Foes } from './foes.ts';
import type { Hero } from './hero.ts';
import { strike, tell } from './strike.ts';
import { thud } from './thuds.ts';
import type { Force, Move, Vec3 } from './types.ts';

type Felled = NonNullable<Mob['felled']>;
/** How long after a blow the word that it felled somebody may come, seconds. */
const WORD_S = 1;
/** Nothing is left of it. One that another browser runs is never brought under 1 here (systems/CombatSystem.tsx): its word on that is on its way. */
export const spent = (e: Mob) => !(e.health > (e.remote ? 1 : 0));

export class OurBlows {
  private readonly hero: Hero;
  private readonly foes: Foes;
  /** Whom the last blow of ours felled: the view watches them go down. */
  falls: Mob | null = null;
  /** Told of the blow that ends a fight: three or more have fallen, and nobody is left who means harm. */
  ends: ((at: Vec3, dir: Vec3) => void) | null = null;
  private fell = 0;
  private fellAt = -1e9;
  /** The last blow of ours on each one that another browser runs: whether it fell of it is that one's to say. */
  private readonly waits = new WeakMap<Mob, { felled: Felled; watched: boolean; x: number; z: number; clock: number }>();
  constructor(hero: Hero, foes: Foes) { this.hero = hero; this.foes = foes; }

  /** Our edge met `foe`, or what ran on from it did. */
  readonly landed = (by: Fighter, foe: Fighter, hit: Meeting, move: Move | null = by.move, toss = 0) => {
    const { hero, foes } = this, { books, clock } = hero, k = foes.all.get(foe.id as number), g = foes.great(foe);
    if (g && move) {
      if (!foes.clearTo(foe, by, hit.at)) return; // a wall stands between
      const l = strike(by, foe, move, hit, { poise: () => 1e9, hurt: (blow) => g.hurt?.(blow.damage, blow, move) ?? null }, { to: g.bend });
      g.heldUntil = performance.now() + l.hold;
      hero.shake.land(inView(by.yaw, l.blow.dir), l.answer === 'killed' ? 5 : l.blow.force);
      hero.busy = clock;
      return;
    }
    if (!k || !move || !books) return;
    const { e } = k, bend = bendOf(e);
    if (!foes.reaches(e)) return; // a wall stands between
    bend.tall = foe.shape[1].b[1] * 1.08;
    const l = strike(by, foe, move, hit, { poise: () => 1e9, hurt: (blow) => books.hurt(e, blow.damage, blow, move) }, { to: bend });
    e.heldUntil = performance.now() + l.hold;
    e.hitDirection = new Vector3(l.blow.dir.x, l.blow.dir.y, l.blow.dir.z);
    if (l.answer === 'killed' || e.remote) {
      const dx = foe.x - by.x, dz = foe.z - by.z, d = Math.hypot(dx, dz) || 1;
      this.fells(e, { dir: { ...l.blow.dir }, away: { x: dx / d, y: 0, z: dz / d }, at: { ...l.blow.at }, force: l.blow.force }, true);
    }
    // What was thrown at them before the blade was there goes with it now, where it is the greater.
    const t = bladeMet(e);
    if (t && Math.hypot(t.x, t.z) > Math.hypot(foe.slide.x, foe.slide.z)) { foe.slide.x = t.x; foe.slide.z = t.z; toss = Math.max(toss, t.toss); }
    // The great ones take whoever they meet off their feet.
    foes.spend(e, foe, Math.max(toss, l.blow.force >= 5 ? 0.75 : move.blow.least === 'knockdown' ? 0.55 : 0), true);
    hero.shake.land(inView(by.yaw, l.blow.dir), l.answer === 'killed' ? Math.min(5, l.blow.force + 1) : l.answer === 'immune' ? 2 : l.blow.force);
    hero.busy = clock;
  };

  /** A blow of ours that no blade landed struck `e`, from (x, z): it is felt all the same. */
  readonly felt = (e: Mob, from: { x: number; z: number }) => {
    const { hero, foes } = this, { me } = hero, { f } = foes.known(e), dx = f.x - from.x, dz = f.z - from.z, d = Math.hypot(dx, dz) || 1, force = me.move?.blow.force ?? 4;
    const dir = { x: (dx / d) * 0.92, y: 0.38, z: (dz / d) * 0.92 }, at = { x: f.x - (dx / d) * f.shape[0].r, y: f.y + f.shape[0].b[1], z: f.z - (dz / d) * f.shape[0].r };
    const bend = bendOf(e), dead = spent(e);
    bend.tall = f.shape[1].b[1] * 1.08;
    bend.strike(inBody(f, dir), { x: 0, y: at.y - f.y, z: 0.2 }, force);
    e.heldUntil = performance.now() + 90;
    e.hitDirection = new Vector3(dir.x, dir.y, dir.z);
    if (dead || e.remote) this.fells(e, { dir, away: { x: dx / d, y: 0, z: dz / d }, at, force }, false);
    tell({ blow: { damage: 1, force, poise: 0, kind: 'blunt', by: me.id, to: f.id, at, dir, move: '' }, answer: dead ? 'killed' : 'hit', by: me, to: f, hold: 90, reaction: null });
    hero.shake.land(inView(me.yaw, dir), force);
  };

  /** It goes down as the blow threw it: at once, or once the browser that runs it says that it fell (`fallen`). */
  private fells(e: Mob, felled: Felled, watched: boolean) {
    if (e.remote) { this.waits.set(e, { felled, watched, x: e.position.x, z: e.position.z, clock: this.hero.clock }); return; }
    if (watched) this.falls = e;
    e.felled = felled;
    this.counts(e, felled.at, felled.dir);
  }

  /** The browser that runs `e` says that it fell: of our blow, if that was a moment ago. */
  fallen(e: Mob) {
    const w = this.waits.get(e);
    if (!w || this.hero.clock - w.clock > WORD_S) return;
    if (w.watched) this.falls = e;
    // It was moved on a little meanwhile, and the place the blow struck with it.
    e.felled = { ...w.felled, at: { x: w.felled.at.x + e.position.x - w.x, y: w.felled.at.y, z: w.felled.at.z + e.position.z - w.z } };
    this.counts(e, e.felled.at, e.felled.dir);
  }

  private counts(e: Mob, at: Vec3, dir: Vec3) {
    const { clock } = this.hero;
    this.fell = clock - this.fellAt < 20 ? this.fell + 1 : 1;
    this.fellAt = clock;
    if (this.fell < 3 || this.foes.greats.some((g) => g.fights)) return;
    for (const o of mobsQuery.entities as Iterable<Mob>) if (o !== e && o.health > 0 && isHostile(o) && !o.passive && Math.hypot(o.position.x - at.x, o.position.z - at.z) < 20 && Math.abs(o.position.y - at.y) < 6) return;
    this.fell = 0;
    this.ends?.(at, dir);
  }

  /** And one struck a great body at `at`, from `from`. */
  feltByGreat(at: Vec3, from: Vec3, force: Force) {
    const { hero, foes } = this, { me } = hero, g = foes.greats[0], dx = at.x - from.x, dz = at.z - from.z, d = Math.hypot(dx, dz) || 1, dir = { x: (dx / d) * 0.95, y: 0.3, z: (dz / d) * 0.95 };
    if (!g) return;
    g.bend?.strike(inBody(g.f, dir), { x: 0, y: at.y - g.f.y, z: 0.4 }, force * 0.5);
    tell({ blow: { damage: 1, force, poise: 0, kind: 'edge', by: me.id, to: g.f.id, at, dir, move: '' }, answer: 'hit', by: me, to: g.f, hold: 60, reaction: null });
    hero.shake.land(inView(me.yaw, dir), force * 0.7);
  }

  /** A leap's blow has struck the ground, `fell` metres down: whoever stands near is thrown off their balance. */
  quake(m: Move, fell: number) {
    const { hero, foes } = this, { me } = hero, big = Math.min(1, 0.35 + Math.max(0, fell) * 0.12), at = { x: me.x + Math.sin(me.yaw) * 0.9, y: me.y, z: me.z + Math.cos(me.yaw) * 0.9 };
    thud({ at, weight: Math.min(3, m.blow.force * 0.5 * (0.6 + big)), loud: true, ...(big > 0.42 && { rolls: 0.8 + big * 2.6 }) });
    hero.shake.quake(0.6 + big);
    for (const { f, e, harm } of foes.all.values()) {
      const far = Math.hypot(f.x - at.x, f.z - at.z);
      if (!harm || f.dead || far > 2.6 || Math.abs(f.y - me.y) > 1 || !foes.reaches(e)) continue;
      f.slide.x += ((f.x - me.x) / (far || 1)) * 0.9 * big; f.slide.z += ((f.z - me.z) / (far || 1)) * 0.9 * big;
      foes.spend(e, f, 0.35 * big);
      if (big > 0.6 && !e.remote) e.staggerUntil = Math.max(e.staggerUntil ?? 0, worldNow() + 700);
    }
  }
}
