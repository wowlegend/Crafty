// states.ts: the three rules. Whatever holds an element passes it on by touch; two that meet react; a breaking blow bursts
// out what a body holds. What a body holds is plain fields on it (ecs/entity.ts, world clock), so a friend's browser, the
// drawing and the monsters' minds read it as they read a stagger.
//
// It decides and nothing else: who is near, how a wound is dealt, what is drawn and heard is `world`, which powers/deeds.ts
// gives it in the game and a test gives it in a test.
import type { Mob } from '../ecs/entity.ts';
import type { Point } from '../types/place.ts';
import { isMighty } from '../game/eliteRank.ts';
import { FIRM_MS, chillMighty, iceShareOf } from '../game/frost.ts';
import { bornOf, yields, type Element } from './elements.ts';

/** Who is behind it: a world's fire pays nobody. */
export type By = 'player' | 'friend' | 'ally' | 'world';
export interface Way { x: number; z: number; y?: number }
/** How a wound lands: `force` as in a blow (1 a knife, 5 a hammer), `from` where it comes from, `quiet` a tick of something, `arm` a blow of
 *  the body or the weapon itself, which a shield takes as steel, whatever element the blade holds. */
export interface Hurt { el: Element | null; by: By; arm?: boolean; force?: number; from?: Point; toss?: number; quiet?: boolean; stagger?: number }
export type Meeting = 'steam' | 'thaw' | 'ice' | 'run' | 'blast' | 'burst:fire' | 'burst:frost' | 'burst:storm' | 'burst:void' | 'burst:water';

export interface World {
  now(): number;
  /** The caster's own light blow: every number here is a share of it. */
  blow(by: By): number;
  /** The hostile bodies within `r` metres of `e` that no wall hides from it, the nearest first. */
  near(e: Mob, r: number): Mob[];
  hurt(e: Mob, damage: number, how: Hurt): void;
  /** Do it `ms` from now on the world's clock. */
  later(ms: number, act: () => void): void;
  /** Something met: the picture, the sound and the find. `to` is where a bolt ends. */
  show(what: Meeting | 'bolt' | 'catch' | 'grow' | 'freeze' | 'lift' | 'soak', at: Mob | Point, info?: { r?: number; to?: Mob; size?: number; el?: Element; by?: By }): void;
  /** Take it off its feet and let it hang; false for what cannot be. */
  lift(e: Mob, ms: number, by: By): boolean;
  /** Send a hanging one the way of the blow, through everyone. */
  fling(e: Mob, way: Way, by: By, size: number): void;
  /** Leave an element on the ground. */
  ground(el: Element, at: Point, r: number, ms: number, by: By): void;
}

export const BURN_MS = 6500, CHARGE_MS = 9000, WET_MS = 14000, ICE_MS = 3200, HANG_MS = 2700;
const SLOW_MS = 2600;
/** One that has just steamed dry stays dry in the others' steam for this long, or a wet pack would wet each other for ever and never burn. */
const DRY_MS = 2000;
/** How long the water of melted ice stands what only licks at it, and the very flame that melted it. */
const THAWED_MS = 2600, THAWS_MS = 300;
/** Each step of a chain comes this long after the last, so the eye can follow it. */
export const STEP_MS = 130;
/** The most bodies one run of lightning reaches, and how far it leaps. */
const RUN_MAX = 8, RUN_M = 9;

const holds = (until: number | undefined, now: number) => (until ?? 0) > now;
export const burning = (e: Mob, now: number) => holds(e.burnUntil, now) || (bornOf(e) === 'fire' && !holds(e.outUntil, now));
export const charged = (e: Mob, now: number) => holds(e.chargedUntil, now);
export const wet = (e: Mob, now: number) => holds(e.wetUntil, now);
export const iced = (e: Mob, now: number) => holds(e.frozenUntil, now);
export const hanging = (e: Mob, now: number) => holds(e.liftedUntil, now);
/** How cold it is, 0 to 1, for as long as it is slowed by it: `chill` itself stays, for the next touch of frost to add to. */
export const chilled = (e: Mob, now: number) => (now - (e.chillAt ?? -Infinity) < SLOW_MS ? e.chill ?? 0 : 0);
/** Whether a break would burst anything out of it. */
export const lit = (e: Mob, now: number) => burning(e, now) || charged(e, now) || iced(e, now) || hanging(e, now) || wet(e, now);
/** The size of what it holds, 1 to 3. */
export const sizeOf = (e: Mob) => Math.min(3, Math.max(1, e.stateSize ?? 1));
const sized = (e: Mob) => 0.7 + 0.3 * sizeOf(e);

/** What fills up to 1 before a big body takes the state; true when it is full. */
function fill(e: Mob, el: Element, amount: number, now: number): boolean {
  if (e.fillOf !== el || now - (e.fillAt ?? 0) > 5000) e.fill = 0;
  e.fillOf = el;
  e.fillAt = now;
  e.fill = (e.fill ?? 0) + amount * yields(e);
  if (e.fill < 0.99) return false;
  e.fill = 0;
  return true;
}

function begin(e: Mob, w: World, now: number, el: Element) {
  if (!lit(e, now)) e.stateSize = 1;
  w.show(el === 'water' ? 'soak' : 'catch', e, { el });
}

/** Freeze it: a common body goes solid, a mighty one slows and its balance cracks at the next break. */
function freeze(e: Mob, w: World, now: number) {
  e.chill = 0;
  if (holds(e.steadyUntil, now)) return false;
  if (!lit(e, now)) e.stateSize = 1;
  if (isMighty(e)) {
    chillMighty(e, now);
  } else {
    e.frozenUntil = Math.max(e.frozenUntil ?? 0, now + ICE_MS);
    e.staggerUntil = Math.max(e.staggerUntil ?? 0, e.frozenUntil);
    e.windupUntil = 0;
    e.knockback = null;
    e.iceShare = 0.5;
    e.steadyUntil = e.frozenUntil + FIRM_MS;
  }
  w.show('freeze', e, { size: sizeOf(e) });
  return true;
}

/** Lightning from wet body to wet body, weaker at each leap, each struck once. */
function run(e: Mob, w: World, by: By, share: number) {
  const seen = new Set<Mob>([e]);
  const hit = (m: Mob, n: number) => {
    const now = w.now();
    if (now - (m.ranAt ?? -Infinity) < 900) return;
    m.ranAt = now;
    w.show('run', m, { by });
    w.hurt(m, w.blow(by) * 1.25 * share * 0.86 ** n, { el: 'storm', by, force: 2, stagger: isMighty(m) ? 0 : 800 });
  };
  const leap = (from: Mob, n: number) => {
    if (seen.size >= RUN_MAX) return;
    // To two at once, so a crowd lights up like a web and not like a queue.
    const next = w.near(from, RUN_M).filter((m) => !seen.has(m) && wet(m, w.now())).slice(0, 2);
    for (const m of next) {
      if (seen.size >= RUN_MAX) return;
      seen.add(m);
      w.show('bolt', from, { to: m, size: 2, el: 'storm' });
      w.later(STEP_MS, () => { hit(m, n + 1); leap(m, n + 1); });
    }
  };
  hit(e, 0);
  leap(e, 0);
}

/** Fire and storm in one body: everything near is thrown. */
function blast(e: Mob, w: World, by: By) {
  e.burnUntil = 0;
  e.chargedUntil = 0;
  if (bornOf(e) === 'fire') e.outUntil = w.now() + 4000;
  const r = 4.6 + 0.8 * sizeOf(e);
  w.show('blast', e, { r, by });
  w.hurt(e, w.blow(by) * 2.2 * sized(e), { el: 'fire', by, force: 4, stagger: 1100 });
  for (const m of w.near(e, r)) {
    const far = Math.hypot(m.position.x - e.position.x, m.position.z - e.position.z) / r;
    w.hurt(m, w.blow(by) * 2 * sized(e) * (1 - 0.5 * far), { el: 'fire', by, force: 4, from: e.position, toss: 1.8, stagger: 900 });
  }
}

/** Steam from it: it hurts, hides who stands in it, and wets everything there. */
function steam(e: Mob, w: World, by: By, share: number, r = 3.2) {
  const now = w.now();
  e.steamedAt = now;
  w.show('steam', e, { r, by });
  w.hurt(e, w.blow(by) * share, { el: 'fire', by, force: 2 });
  for (const m of w.near(e, r)) if (!iced(m, now) && now - (m.steamedAt ?? -Infinity) > DRY_MS) soak(m, w);
}
const soak = (e: Mob, w: World) => { e.wetUntil = Math.max(e.wetUntil ?? 0, w.now() + WET_MS); w.show('soak', e); };

/**
 * `el` touches `e`, `amount` as a share of what a man's body takes in at once. What came of it: a meeting, 'lit' when it now
 * holds the element, or null.
 */
export function touch(e: Mob, el: Element, w: World, by: By = 'player', amount = 1): Meeting | 'lit' | null {
  const now = w.now();
  switch (el) {
    case 'fire': {
      if (iced(e, now)) {
        // The ice goes at once, as a break would burst it, and all that is left is water.
        burst(e, w, { x: 0, z: 0 }, by, 'thaw');
        soak(e, w);
        w.show('thaw', e, { r: 2.4, by });
        e.thawedAt = now;
        return 'thaw';
      }
      // What melted it does not dry it at once, nor the flames it leaves on the ground, or there would be nothing for lightning to run through.
      if (wet(e, now) && now - (e.thawedAt ?? -Infinity) < (amount < 1 ? THAWED_MS : THAWS_MS)) return null;
      if (wet(e, now)) { e.wetUntil = 0; steam(e, w, by, 0.9 * Math.min(1, amount), 2.4); return 'steam'; }
      e.chill = 0;
      if (charged(e, now)) { blast(e, w, by); return 'blast'; }
      if (burning(e, now)) {
        if (holds(e.burnUntil, now)) { e.burnUntil = now + BURN_MS; if ((e.burnBy ?? 'world') === 'world') e.burnBy = by; }
        return null;
      }
      if (!fill(e, el, amount, now)) return null;
      begin(e, w, now, el);
      e.burnUntil = now + BURN_MS;
      e.burnBy = by;
      return 'lit';
    }
    case 'frost': {
      if (iced(e, now)) return null;
      if (burning(e, now)) {
        e.burnUntil = 0;
        if (bornOf(e) === 'fire') { e.outUntil = now + 9000; e.iceShare = 1; }
        steam(e, w, by, 0.8);
        soak(e, w);
        return 'steam';
      }
      if (holds(e.steadyUntil, now)) return null;
      if (wet(e, now)) {
        e.wetUntil = 0;
        if (!freeze(e, w, now)) return null;
        w.show('ice', e, { by });
        return 'ice';
      }
      e.chill = Math.min(1, (now - (e.chillAt ?? 0) > 5000 ? 0 : e.chill ?? 0) + amount * yields(e));
      e.chillAt = now;
      e.spellSlowMult = 1 - 0.6 * e.chill;
      e.spellSlowUntil = now + SLOW_MS;
      if (e.chill < 0.99) { w.show('catch', e, { el, size: e.chill }); return null; }
      return freeze(e, w, now) ? 'lit' : null;
    }
    case 'storm': {
      if (wet(e, now)) { run(e, w, by, Math.min(1, amount)); return 'run'; }
      if (burning(e, now)) { blast(e, w, by); return 'blast'; }
      if (charged(e, now)) { e.chargedUntil = now + CHARGE_MS; return null; }
      if (!fill(e, el, amount, now)) return null;
      begin(e, w, now, el);
      e.chargedUntil = now + CHARGE_MS;
      return 'lit';
    }
    case 'void': {
      if (hanging(e, now) || holds(e.steadyUntil, now)) return null;
      if (!fill(e, el, amount, now)) return null;
      if (isMighty(e) || !w.lift(e, HANG_MS, by)) { w.show('lift', e, { size: 0 }); return null; }
      if (!lit(e, now)) e.stateSize = 1;
      e.liftedUntil = now + HANG_MS;
      e.steadyUntil = e.liftedUntil + FIRM_MS;
      w.show('lift', e);
      return 'lit';
    }
    case 'water': {
      if (iced(e, now)) return null;
      if (burning(e, now)) {
        e.burnUntil = 0;
        if (bornOf(e) === 'fire') e.outUntil = now + 6000;
        w.show('steam', e, { r: 1.6 });
      }
      const was = wet(e, now);
      e.wetUntil = Math.max(e.wetUntil ?? 0, now + WET_MS);
      if (!was) begin(e, w, now, el);
      if (charged(e, now)) { e.chargedUntil = 0; run(e, w, by, 1); return 'run'; }
      return 'lit';
    }
  }
}

/** A light blow on it: what it holds grows, and a charge leaps to the nearest one. */
export function struck(e: Mob, w: World, by: By = 'player') {
  const now = w.now();
  if (charged(e, now)) {
    const next = w.near(e, 7.5)[0];
    if (next) {
      w.show('bolt', e, { to: next, size: sizeOf(e), el: 'storm' });
      w.later(60, () => { w.hurt(next, w.blow(by) * 0.4, { el: 'storm', by, force: 1 }); touch(next, 'storm', w, by, 0.5); });
    }
  }
  if (!lit(e, now) || sizeOf(e) >= 3 || now - (e.grownAt ?? 0) < 90) return;
  e.grownAt = now;
  e.stateSize = sizeOf(e) + 1;
  if (holds(e.burnUntil, now)) e.burnUntil = Math.max(e.burnUntil!, now + BURN_MS * 0.7);
  if (charged(e, now)) e.chargedUntil = Math.max(e.chargedUntil!, now + CHARGE_MS * 0.7);
  w.show('grow', e, { size: e.stateSize });
}

/**
 * A breaking blow on it, the way of `way`: everything it holds goes out onto everything near, and it holds nothing after.
 * One that a burst reaches and that holds the same breaks too, a step later, so a crowd goes one after another. The
 * bursts there were.
 */
export function burst(e: Mob, w: World, way: Way, by: By = 'player', how: 'break' | 'thaw' = 'break', seen = new Set<Mob>()): Meeting[] {
  const now = w.now();
  const out: Meeting[] = [];
  seen.add(e);
  const size = sized(e), n = sizeOf(e), blow = w.blow(by), at = e.position;
  const onward = (m: Mob, same: (m: Mob, now: number) => boolean) => {
    if (seen.has(m) || !same(m, w.now())) return false;
    seen.add(m);
    w.later(STEP_MS, () => { if (same(m, w.now())) burst(m, w, { x: m.position.x - at.x, z: m.position.z - at.z }, by, 'break', seen); });
    return true;
  };
  const frozen = iced(e, now), fire = burning(e, now), bolt = charged(e, now), up = hanging(e, now), water = wet(e, now);

  if (frozen) {
    out.push('burst:frost');
    const r = 3.6 + 0.9 * n;
    e.frozenUntil = 0;
    e.staggerUntil = 0;
    w.show('burst:frost', e, { r, size: n, by });
    const share = iceShareOf(e);
    e.iceShare = undefined;
    w.hurt(e, (e.maxHealth || 60) * share * (0.8 + 0.2 * n) + blow * 0.6, { el: 'frost', by, force: 4 });
    if (e.health <= 0) e.inPieces = true; // the shards are the body
    for (const m of w.near(e, r)) {
      if (onward(m, iced)) continue;
      w.later(STEP_MS * 0.6, () => { w.hurt(m, blow * 0.9 * size, { el: 'frost', by, force: 2, from: at }); if (how === 'break') touch(m, 'frost', w, by, 0.6); });
    }
  }
  if (bolt) {
    out.push('burst:storm');
    e.chargedUntil = 0;
    w.show('burst:storm', e, { size: n, by });
    w.hurt(e, blow * 0.9 * size, { el: 'storm', by, force: 3, stagger: 900 });
    for (const m of w.near(e, 8 + n).slice(0, 1 + 2 * n)) {
      w.show('bolt', e, { to: m, size: n, el: 'storm' });
      if (onward(m, charged)) continue;
      w.later(STEP_MS * 0.7, () => {
        if (wet(m, w.now())) { touch(m, 'storm', w, by); return; }
        if (burning(m, w.now())) { touch(m, 'storm', w, by); return; }
        w.hurt(m, blow * 0.95 * size, { el: 'storm', by, force: 2, stagger: isMighty(m) ? 0 : 700 });
      });
    }
  }
  if (fire && !out.includes('burst:storm')) {
    out.push('burst:fire');
    const r = 3.4 + 0.9 * n;
    e.burnUntil = 0;
    if (bornOf(e) === 'fire') e.outUntil = now + 2500;
    w.show('burst:fire', e, { r, size: n, by });
    w.hurt(e, blow * 1.0 * size, { el: 'fire', by, force: 3 });
    w.ground('fire', at, 1.6 + 0.3 * n, 3500, by);
    for (const m of w.near(e, r)) {
      if (onward(m, (b, t) => burning(b, t) && bornOf(b) !== 'fire')) continue;
      w.later(STEP_MS * 0.5, () => { w.hurt(m, blow * 0.85 * size, { el: 'fire', by, force: 3, from: at }); touch(m, 'fire', w, by); });
    }
  }
  if (water && !frozen) {
    out.push('burst:water');
    e.wetUntil = 0;
    w.show('burst:water', e, { r: 3.4, by });
    for (const m of w.near(e, 3.4)) touch(m, 'water', w, by);
  }
  if (up) {
    out.push('burst:void');
    e.liftedUntil = 0;
    w.show('burst:void', e, { size: n, by });
    w.fling(e, way, by, n);
  }
  if (holds(e.crackedUntil, now)) { e.crackedUntil = 0; e.pressed = (e.pressed ?? 0) + 1e6; e.pressedAt = now; }
  if (out.length) e.stateSize = 1;
  return out;
}

/** What it holds as it walks: called a few times a second, `dt` world seconds since the last. */
export function smoulder(e: Mob, w: World, dt: number) {
  const now = w.now();
  // A friend's fire wounds on the friend's screen, and the world's where the monster is run.
  if (holds(e.burnUntil, now) && bornOf(e) !== 'fire' && e.burnBy !== 'friend' && !(e.remote && (e.burnBy ?? 'world') === 'world')) w.hurt(e, w.blow(e.burnBy ?? 'world') * 0.22 * sizeOf(e) * dt, { el: 'fire', by: e.burnBy ?? 'world', quiet: true });
  // Rule one, on legs: what burns lights what it brushes against. An Emberhusk's own fire does not: it burnt its pack to death on the way to
  // the player, who was paid nothing for it. Where it is run and nowhere else, or two screens would each set it off.
  if (!e.remote && holds(e.burnUntil, now)) for (const m of w.near(e, 1.7)) if (!burning(m, now) && !iced(m, now)) {
    // Caught here from a friend's fire, no friend's screen counts it: it is the world's.
    if (touch(m, 'fire', w, e.burnBy ?? 'world', 0.35) === 'lit' && m.burnBy === 'friend') m.burnBy = 'world';
  }
}
