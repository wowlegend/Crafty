// traitFight.ts: what a trait or a mark (game/traits.ts) does in the fight, on the page that runs the monster or strikes it: what gets through a shield or
// a plate, a mender's mending, thorns, a storm's answer, and the two that one splits into.
import type { Mob } from '../ecs/entity.ts';
import { mobsQuery } from '../ecs/world.ts';
import type { DamageKind, DamageSource, Judged } from '../GameMethods.ts';
import { isPlayersBlow, isPlayerSource } from '../combat/damageSource.ts';
import { playerFight } from '../fight/playerFight.ts';
import { castHazard } from '../game/mobHazards.ts';
import { facesBlow, GREAT_BLOWS, plateOpen, pounceOf, TRAIT } from '../game/traits.ts';
import { worldNow } from '../game/worldClock.ts';
import { me, players } from '../net/players.ts';
import { leadsWorld } from '../net/role.ts';
import { later, show } from '../powers/stage.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import type { Line } from '../i18n/i18n.ts';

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
  S().addNotification?.(`trait.${what}.how` as Line, 'info');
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
  e.trait = null;
  e.staggerUntil = Math.max(e.staggerUntil ?? 0, now + TRAIT.staggerMs);
  e.windupUntil = 0;
  show('shards', 'frost', at(e, 0.6), 800, 2.2);
  sound('freezeShatter', e, 1.25, 34);
}

/** What of `damage` gets through what `e` wears, before it is anything else's business. 0 is nothing at all. `how` is told whether it broke a shield. One
 *  that was struck on another page (`told`) has been judged there, by where its player stands and how hard they strike: only the breaking is done here. */
export function throughTrait(e: Mob, damage: number, type: DamageKind, source: DamageSource, light: number, how: Judged = {}, told = false): number {
  const now = worldNow(), mine = isPlayerSource(source) || source === 'friend';
  if (!mine || e.isAlly) return damage;
  const great = damage + 0.5 >= light * GREAT_BLOWS, spell = type !== 'physical'; // it was rounded on its way here
  if (told) {
    if (e.trait === 'ward' && (how.great ?? (great && !spell))) breaks(e, now);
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

const struckBy = new WeakMap<Mob, number>();
/** One of a storm's was struck: now and then the sky answers, where the one who struck it stands. */
export function answersStorm(e: Mob, source: DamageSource) {
  if (e.affix !== 'storm' || e.remote || !isPlayersBlow(source) && source !== 'friend') return;
  const now = worldNow();
  if (now - (struckBy.get(e) ?? -Infinity) < TRAIT.stormMs) return;
  struckBy.set(e, now);
  let near = null as { x: number; y: number; z: number } | null, least = 12;
  for (const p of players()) { const d = Math.hypot(p.x - e.position.x, p.z - e.position.z); if (p.alive && d < least) { least = d; near = p; } }
  if (!near) return;
  const spot = { x: near.x, y: near.y - 1.6, z: near.z };
  castHazard({ kind: 'slam', ...spot, r: TRAIT.stormM, warnMs: TRAIT.stormWarnMs, damage: Math.round(e.damage * 1.3), owner: e.id });
  later(TRAIT.stormWarnMs - 60, () => { if (e.dyingUntil || !(e.health > 0)) return; show('bolt', 'storm', { x: spot.x, y: spot.y + 9, z: spot.z }, 260, 1, spot); S().playSpatialSound?.('thunder', [spot.x, spot.y, spot.z], 1.5, 40); });
}

/** One that splits has fallen, whoever ran it: two small ones stand up out of it, by the leader's hand. Their ids. */
export function splits(e: Mob): number[] {
  if (e.affix !== 'split' || !leadsWorld()) return [];
  const two: number[] = [], { half } = TRAIT, full = Math.max(1, Math.round((e.maxHealth || 60) * half.hp));
  for (const side of [-1, 1]) {
    const x = e.position.x + Math.cos(e.rotation) * side * 0.9, z = e.position.z - Math.sin(e.rotation) * side * 0.9;
    const id = S().spawnMob?.(x, z, e.type, null, { source: 'mission', group: 'split', tag: {
      health: full, maxHealth: full, damage: Math.max(1, Math.round(e.damage * 0.6)), missionSize: half.size, isAggro: true, readyAt: worldNow() + 600, halfOf: true,
      ...(e.siegeRole ? { siegeRole: 'wave', hunts: true } : null), ...(e.holdKey ? { holdKey: e.holdKey } : null),
    } });
    if (id != null) two.push(id);
  }
  show('burst', 'void', at(e), 420, 1.8);
  sound('hurl', e, 1.3);
  return two;
}

let mendAt = 0;
/** A few times a second on whoever runs them: the menders mend, and a leap that answered a held blow is told of once. */
export function stepMenders() {
  const now = worldNow();
  if (now < mendAt && mendAt - now < 5000) return;
  mendAt = now + 200;
  for (const e of mobsQuery.entities) {
    if (e.trait === 'pounce' && (e.windupUntil ?? 0) > now && playerFight.me.move?.clip === 'charge' && e.act === pounceOf(e.type)) teach('pounce');
    if (e.trait !== 'mend' || e.remote || !e.isAggro || !(e.health > 0) || e.dyingUntil || (e.staggerUntil ?? 0) > now || now < (e.mendsAt ?? 0)) continue;
    let worst: Mob | null = null, share = 0.92;
    for (const o of mobsQuery.entities) {
      if (o === e || o.passive || o.isAlly || o.great || !(o.health > 0) || o.dyingUntil || o.trait === 'mend') continue;
      const has = o.health / (o.maxHealth || 1);
      if (has < share && Math.hypot(o.position.x - e.position.x, o.position.z - e.position.z) < TRAIT.mendM) { share = has; worst = o; }
    }
    if (!worst) continue;
    e.mendsAt = now + TRAIT.mendMs;
    worst.health = Math.min(worst.maxHealth, worst.health + Math.round(worst.maxHealth * TRAIT.mends));
    show('bolt', 'water', at(e, 1.4), 420, 0.8, at(worst, 0.5));
    show('ring', 'water', at(worst, -0.4), 700, 1.6);
    sound('rune', e, 1.35, 30);
    const p = me();
    if (Math.hypot(p.x - e.position.x, p.z - e.position.z) < 22) teach('mend');
  }
}
