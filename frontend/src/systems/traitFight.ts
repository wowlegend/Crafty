// traitFight.ts: what a trait or a mark (game/traits.ts) does in the fight, on the page that runs the monster or strikes it: what gets through a shield or
// a plate, a mender's mending, thorns, a storm's answer, and the two that one splits into. What changes the fight and is not this player's own is in traitRules.ts.
import type { Mob } from '../ecs/entity.ts';
import { mobsQuery } from '../ecs/world.ts';
import type { DamageKind, DamageSource, Judged } from '../GameMethods.ts';
import { isPlayerSource } from '../combat/damageSource.ts';
import { playerFight } from '../fight/playerFight.ts';
import { facesBlow, plateOpen, pounceOf, TRAIT } from '../game/traits.ts';
import { worldNow } from '../game/worldClock.ts';
import { me } from '../net/players.ts';
import { later, show } from '../powers/stage.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { isTouchDevice } from '../input/touchDevice.ts';
import { padHeld } from '../input/pad.ts';
import type { Line } from '../i18n/i18n.ts';
import { breaksHere, breakShield, halvesOf, isGreat, mendable, mendAll, stormAnswers } from './traitRules.ts';

const S = () => useGameStore.getState();
const at = (e: Mob, up = 0.4) => ({ x: e.position.x, y: e.position.y + up, z: e.position.z });
const sound = (name: Parameters<ReturnType<typeof S>['playSpatialSound'] & object>[0], e: Mob, rate = 1, m = 26) => S().playSpatialSound?.(name, [e.position.x, e.position.y + 0.8, e.position.z], rate, m);

/** Said once to each player, the first time they strike in vain. */
const TOLD_KEY = 'crafty_traits_told';
const told = new Set<string>();
try { for (const k of (localStorage.getItem(TOLD_KEY) ?? '').split(',')) if (k) told.add(k); } catch { /* no storage: said once a visit */ }
function teach(what: 'ward' | 'pounce' | 'plate' | 'mend' | 'thorns') {
  if (told.has(what)) return;
  told.add(what);
  try { localStorage.setItem(TOLD_KEY, [...told].join(',')); } catch { /* said once a visit */ }
  const keyed = (key: string) => (isTouchDevice() && !padHeld() ? '' : { key: 'notice.keyHint' as Line, vars: { key } });
  S().addNotification?.(`trait.${what}.how` as Line, 'info', { vars: { guard: keyed('E'), roll: keyed('Shift') } });
}
const rang = new WeakMap<Mob, number>();
/** A blow rings on what covers it: heard, but no more often than it can be told apart. */
function rings(e: Mob, tint: 'frost' | 'steel') {
  const now = performance.now();
  if (now - (rang.get(e) ?? -Infinity) < 220) return;
  rang.set(e, now);
  sound('clang', e, tint === 'frost' ? 1.7 : 1.05);
  const p = me(), dx = p.x - e.position.x, dz = p.z - e.position.z, d = Math.hypot(dx, dz) || 1;
  show('ring', tint, { x: e.position.x + (dx / d) * 0.7, y: e.position.y + 0.5, z: e.position.z + (dz / d) * 0.7 }, 260, 0.9);
}

/** Broken: the shield is gone for good, and it stands there without it. */
function breaks(e: Mob, now: number) {
  breakShield(e, now);
  show('shards', 'frost', at(e, 0.6), 800, 2.2);
  sound('freezeShatter', e, 1.25, 34);
}

/** What of `damage` gets through what `e` wears, before it is anything else's business. 0 is nothing at all. `how` is told whether it broke a shield. One
 *  that was struck on another page (`told`) has been judged there, by where its player stands and how hard they strike: only the breaking is done here. */
export function throughTrait(e: Mob, damage: number, type: DamageKind, source: DamageSource, light: number, how: Judged = {}, told = false): number {
  const now = worldNow(), mine = isPlayerSource(source) || source === 'friend';
  if (!mine || e.isAlly) return damage;
  const great = isGreat(damage, light), spell = type !== 'physical';
  if (told) {
    if (breaksHere(e, damage, type, light, how)) breaks(e, now);
    return damage;
  }
  if (e.trait === 'ward') how.great = false;
  if (e.trait === 'ward' && facesBlow(e, me())) {
    if (spell) { rings(e, 'frost'); teach('ward'); return 0; }
    if (!great) { rings(e, 'frost'); teach('ward'); return damage * TRAIT.onShield; }
    how.great = true;
    breaks(e, now);
    return damage;
  }
  if (e.trait === 'plate') {
    if (plateOpen(e, now)) return damage * (spell ? 1.2 : TRAIT.open);
    rings(e, 'steel');
    teach('plate');
    return damage * TRAIT.onPlate;
  }
  if (e.affix === 'thorns' && source === 'player-blade' && !great) {
    const p = me();
    teach('thorns');
    if (Math.hypot(p.x - e.position.x, p.z - e.position.z) < 4) S().damagePlayer?.(Math.max(1, Math.round(S().maxHealth * TRAIT.thorns)), 'Thorns', null, `thorns:${e.id}`);
  }
  return damage;
}

/** One of a storm's was struck: now and then the sky answers, where the one who struck it stands. */
export function answersStorm(e: Mob, source: DamageSource) {
  const spot = stormAnswers(e, source);
  if (spot) later(TRAIT.stormWarnMs - 60, () => { if (e.dyingUntil || !(e.health > 0)) return; show('bolt', 'storm', { x: spot.x, y: spot.y + 9, z: spot.z }, 260, 1, spot); S().playSpatialSound?.('thunder', [spot.x, spot.y, spot.z], 1.5, 40); });
}

/** One that splits has fallen: its two stand up, and are seen to. Their ids. */
export function splits(e: Mob): number[] {
  const two = halvesOf(e);
  if (!two.length) return two;
  show('burst', 'void', at(e), 420, 1.8);
  sound('hurl', e, 1.3);
  return two;
}

function mends(e: Mob, whom: Mob) {
  show('bolt', 'water', at(e, 1.4), 420, 0.8, at(whom, 0.5));
  show('ring', 'water', at(whom, -0.4), 700, 1.6);
  sound('rune', e, 1.35, 30);
  const p = me();
  if (Math.hypot(p.x - e.position.x, p.z - e.position.z) < 22) teach('mend');
}
let mendAt = 0;
/** What the monsters that another page or a server runs had left when they were last looked at: their menders are seen by what they do. */
const had = new WeakMap<Mob, number>();
/** A few times a second: the menders mend, and a leap that answered a held blow is told of once. */
export function stepMenders() {
  const now = worldNow();
  if (now < mendAt && mendAt - now < 5000) return;
  mendAt = now + 200;
  mendAll(now, mends);
  for (const e of mobsQuery.entities) {
    if (e.trait === 'pounce' && (e.windupUntil ?? 0) > now && playerFight.me.move?.clip === 'charge' && e.act === pounceOf(e.type)) teach('pounce');
    if (!e.remote) continue;
    // One struck here a moment ago is only put right by its runner's count.
    const by = performance.now() - (e.lastHit || -Infinity) > 900 && e.health - (had.get(e) ?? e.health) > e.maxHealth * TRAIT.mends * 0.5 && mobsQuery.entities.find((o) => o.remote && o.trait === 'mend' && o.isAggro && mendable(e, o));
    had.set(e, e.health);
    if (by) mends(by, e);
  }
}
