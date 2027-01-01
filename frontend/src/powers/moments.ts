// moments.ts: what the player does, and which of the powers they wear answers it: the blade coming down, whom it meets, a spell
// thrown, a dodge, a parry, a wound, a kill. The game calls these through GameMethods.powers (arms/strike.ts, player/dodge.ts);
// what each rune does is in runes/, and here is only the rule every blade follows with none.
import type { Mob } from '../ecs/entity.ts';
import type { BossCombat } from '../game/bossCombat.ts';
import { wornAdds } from '../game/relics.ts';
import { worldNow } from '../game/worldClock.ts';
import { again, dropBodies, fling, isLoose } from './bodies.ts';
import type { Heart } from './runes.ts';
import { awake, awakeMs, build, wears, woken } from './build.ts';
import { MANA, bladeHolds, emptyBlade, feed, lightBlade } from './caster.ts';
import { dropCarry } from './carry.ts';
import { breakIt, grow, lightUp, mayHold, melt, onOpenGround, world } from './deeds.ts';
import type { Cast } from './elements.ts';
import { clearFields } from './fields.ts';
import { BOND_DEEDS } from './bondDeeds.ts';
import { CURSE_DEEDS } from './curseDeeds.ts';
import { FAMILIES, PLACES, familyOf, placeOf, runeOf, type Family, type Place, type Rune } from './runes.ts';
import { S, me, shake, type Blow, type Deed } from './runes/kit.ts';
import type { Quarry } from './spells.ts';
import { many } from './runes/many.ts';
import { pull } from './runes/pull.ts';
import { air, crescent, steel, swingGreat } from './runes/steel.ts';
import { weave } from './runes/weave.ts';
import { stepSeeds, wild } from './runes/wild.ts';
import { show, WAKING } from './stage.ts';
import type { Way } from './states.ts';
import type { Flat } from '../types/place.ts';
import { sound } from './weight.ts';
import { HEARTS_DO, becomesBeast } from './hearts.ts';
import { teach } from './lessons.ts';
import { clearForm, stepForm } from './titan.ts';
import { dropWard, stepWard } from './ward.ts';
import { WONDER_DEEDS, clearLeft, stepLeft, stepSmall } from './wonders.ts';
import { EVENTS, emit } from '../game/eventBus.ts';
import { GameMethods } from '../GameMethods.ts';
import { AWAKENS } from '../motion/casts.ts';
import { dismount, riding } from '../pets/ride.ts';
import { notifyDenied } from '../store/denyToast.js';

const DEEDS: Record<Family, Record<Place, Deed>> = { steel, weave, pull, wild, many };
/** The rune worn in a place, and how great it is. */
const worn = (p: Place): [Deed, number] | null => { const f = build.worn[p]; return f ? [DEEDS[f][p], wears(f, p)] : null; };
/** Every rune that answers `k`, whatever its place. */
function each<K extends keyof Deed>(k: K, call: (f: NonNullable<Deed[K]>, n: number) => void) {
  for (const p of PLACES) { const w = worn(p), f = w?.[0][k]; if (w && f) call(f as NonNullable<Deed[K]>, w[1]); }
  // A relic's rune answers too; over the same rune worn, it makes that one greater (build.ts wears).
  for (const [r, n] of build.relics) if (build.worn[placeOf(r)] !== familyOf(r)) { const f = DEEDS[familyOf(r)][placeOf(r)][k]; if (f) call(f as NonNullable<Deed[K]>, n); }
  for (const [w, n] of build.wonders) { const f = WONDER_DEEDS[w][k]; if (f) call(f as NonNullable<Deed[K]>, n); }
  for (const b of build.bonds) { const f = BOND_DEEDS[b][k]; if (f) call(f as NonNullable<Deed[K]>, 1); }
  for (const c of build.curses) { const f = CURSE_DEEDS[c]?.[k]; if (f) call(f as NonNullable<Deed[K]>, 1); }
  const h = woken() ? HEARTS_DO[awake.heart!]?.[k] : undefined;
  if (h) call(h as NonNullable<Deed[K]>, 3);
}

const answers = (r: Rune) => build.worn[placeOf(r)] === familyOf(r) || build.relics.some(([o]) => o === r);
/** `change` what is worn: a rune taken off ends what it has under way, the Riser's flight or the orbs, for nothing else will. */
export function dress(change: () => void) {
  const was = FAMILIES.flatMap((f) => PLACES.map((p) => runeOf(f, p))).filter(answers), { bonds, curses, wonders } = build;
  change();
  for (const b of bonds) if (!build.bonds.includes(b)) BOND_DEEDS[b].clear?.();
  for (const c of curses) if (!build.curses.includes(c)) CURSE_DEEDS[c]?.clear?.();
  for (const [w] of wonders) if (!build.wonders.some(([o]) => o === w)) WONDER_DEEDS[w].clear?.();
  for (const r of was) if (!answers(r)) DEEDS[familyOf(r)][placeOf(r)].clear?.();
}

/** The blow under way. A thrown axe takes its own with it (arms/strike.ts), since another may begin before it is back. */
let now_: Blow | null = null;

/** The blade comes down, before anyone is met. True when a power has taken the blow for its own. */
export function down(b: Blow): boolean {
  now_ = b;
  if (woken('blade')) crescent(b, b.heavy ? 3.4 : 2.7, b.heavy ? 1.5 : 1);
  // No rune is quicker than a giant's arm. What circles or waits in the blade goes with every blow, whoever has taken it.
  let taken = woken('giant') && !!HEARTS_DO.giant!.down!(b, 3, false);
  each('down', (f, n) => { if (f(b, n, taken)) taken = true; });
  if (taken) now_ = null;
  return taken;
}
/** It meets `e`, before the wound. */
export function meets(e: Mob, way: Way, b = now_) {
  if (!b) return;
  if (!b.heavy && bladeHolds() === 'fire') melt(e);
  // Before the break, so a rune can still see what it held.
  if (b.heavy) each('meets', (f, n) => f(e, way, b, false, n));
  if (!b.heavy || !breakIt(e, { ...way, y: 0.12 })) return;
  if (!b.burst) emit(EVENTS.verbUsed, 'break');
  b.burst = true;
  each('meets', (f, n) => f(e, way, b, true, n));
}
/** And after it. */
export function met(e: Mob, way: Way, b = now_) {
  if (!b || !mayHold(e) || e.dyingUntil) return;
  if (!b.heavy) {
    // One that hangs is sent off; among those thrown up with you, or drawn in, it hangs on.
    if (isLoose(e)) { if (air.on || build.worn.blow === 'pull') again(e, 850, way.x, way.z); else fling(e, { x: way.x, z: way.z, y: 0.15 }, 'player', 1); }
    grow(e);
    const el = bladeHolds();
    if (el) lightUp(e, el, 'player', b.finisher ? 0.8 : 0.5);
  }
  each('met', (f, n) => f(e, way, b, n));
}
/** The swing is over; `landed` when it met something. */
export function done(landed: boolean, b = now_) {
  if (b === now_) now_ = null;
  if (!b) return;
  if (landed) feed(b.burst ? MANA.burst : MANA.swing);
  each('done', (f, n) => f(b, landed, n));
  if (landed && b.burst && !woken('blade')) emptyBlade();
}

/** A quick spell is thrown: true when a rune throws it in its own way. */
export function thrown(el: Cast): boolean {
  if (woken()) HEARTS_DO[awake.heart!]?.thrown?.(el, 3);
  for (const b of build.bonds) BOND_DEEDS[b].thrown?.(el, 1);
  const w = worn('spell');
  return !!w?.[0].thrown?.(el, w[1]);
}
/** Whether a rune takes this great spell for its own. Most want `somebody` to fall on. */
export function replaces(el: Cast, somebody: boolean) { const f = worn('great')?.[0]; return !!f?.replaces?.(el) && (somebody || !!f.alone?.(el)); }
export function sent(el: Cast, on: Quarry | null) { const w = worn('great'); w?.[0].sent?.(el, on, w[1]); }
/** A heavy met the dragon. */
export function onDragon() { each('onDragon', (f, n) => f(n)); }
/** The storm step has struck. */
export function arrived() { const n = wears('steel', 'great'); if (n) swingGreat('storm', n); }

let rolling = false;
/** Every frame, whether the player is in a dodge, and which way it goes. */
export function dodging(on: boolean, way?: Flat) {
  if (on === rolling) { if (on) each('rolling', (f, n) => f(n)); return; }
  rolling = on;
  if (on) each('rolls', (f, n) => f(n, way)); else each('rolled', (f, n) => f(n));
}
export function parried(by: Mob | null, from?: Flat | null) {
  const el = bladeHolds();
  if (by && el) lightUp(by, el);
  each('parried', (f, n) => f(by, n, from));
}
export function hurt(by: Mob | BossCombat | null, amount: number) { each('hurt', (f, n) => f(by, amount, n)); }
/** Something fell that the player had a hand in. */
export function killed(e: Mob) { each('killed', (f, n) => f(e, n)); }

/** The Heart is full, and wakes; full again while one is awake, that one goes on. */
export function awaken(): boolean {
  const s = S(), heart = woken() ? awake.heart! : build.heart, { ship } = GameMethods, on = woken(), beast = !on && (becomesBeast(heart) || (s.beastFormActive && !!GameMethods.roar));
  if (beast && s.beastFormActive) return GameMethods.roar!(); // and out of it again
  // Both hands are on her wheel, or her gun: nothing a Heart gives could be used there.
  if (ship?.steering()) { notifyDenied(s.shipState === 'gun' ? 'at-gun' : 'at-wheel'); return false; }
  if ((s.ember ?? 0) < 100) { notifyDenied('no-ember'); return false; }
  if (beast && ship?.aboard()) { notifyDenied('on-deck'); return false; }
  // None of the three is anybody's rider.
  if ((beast || heart === 'dragon' || heart === 'giant') && riding()) dismount();
  if (beast) return GameMethods.roar!();
  s.spendEmber?.(100);
  wake(heart, awakeMs(heart) + wornAdds(s, 'roarSec') * 1000); // Ember Fang's
  if (!on) teach(heart);
  return true;
}
/** `heart` is awake from now for `ms`, or for so much longer, whether it was paid for or is a gift. */
export function wake(heart: Heart, ms: number) {
  const s = S(), on = woken(heart);
  if (!on && woken()) rest();
  if (on) awake.until += ms; else Object.assign(awake, { heart, from: worldNow(), until: worldNow() + ms });
  const b = me(), el = bladeHolds() ?? 'storm';
  if (b) {
    const at = { x: b.x, y: b.y - 0.85, z: b.z };
    show('arrive', el, at, WAKING.ms, WAKING.m);
    show('ring', el, at, 800, 8);
    show('flash', el, { ...at, y: b.y }, 200, 2.4);
    sound('thunder', at, 0.8, 60);
    sound('rune', at, 0.6, 40);
    for (const e of onOpenGround(at, 7)) world.hurt(e, world.blow('player') * 0.6, { el, by: 'player', force: 4, from: at, toss: 1.5, stagger: 1200 });
  }
  shake(2.6);
  GameMethods.castPose?.(AWAKENS);
  s.triggerBloomSpike?.(200);
  lightBlade(el, awake.until - worldNow());
  if (!on) HEARTS_DO[heart]?.wakes?.();
}
/** The Heart that is awake sleeps again. */
function rest() { HEARTS_DO[awake.heart!]?.clear?.(); awake.heart = null; emptyBlade(); }
export const floats = () => air.on && !air.slam;

/** One frame of what the moments left under way. */
export function stepMoments(dt: number) {
  each('step', (f, n) => f(dt, n));
  stepForm(dt);
  stepWard();
  stepSeeds();
  stepLeft(dt);
  stepSmall();
  if (awake.heart && worldNow() >= awake.until) rest();
}
export function clearMoments() {
  for (const f of Object.values(DEEDS)) for (const p of PLACES) f[p].clear?.();
  for (const d of [...Object.values(BOND_DEEDS), ...Object.values(CURSE_DEEDS)]) d.clear?.();
  if (awake.heart) HEARTS_DO[awake.heart]?.clear?.();
  for (const d of Object.values(WONDER_DEEDS)) d.clear?.();
  clearFields();
  clearLeft();
  dropCarry();
  dropBodies();
  clearForm();
  dropWard();
  awake.heart = null;
  rolling = false;
  now_ = null;
}
export type { Blow };
