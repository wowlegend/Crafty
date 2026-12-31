// relicPowers.ts: what the battle relics (game/relics.ts) do in a fight, where they come from, and where one just picked up
// goes. The arms' chunk owns it (arms/ArmsVfx.tsx starts and steps it on the world's clock). The Echo Bell is in strike.ts,
// at the blow it echoes, and the Glass Fang where damage is counted.
import * as THREE from 'three';
import type { EntityId, Mob } from '../ecs/entity.ts';
import type { GameState } from '../store/gameState.ts';
import type { Point, Triple } from '../types/place.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { GameMethods } from '../GameMethods.ts';
import { EVENTS, on } from '../game/eventBus.ts';
import { isHostile } from '../combat/targeting.ts';
import { playerBlow as blow } from '../combat/damage.js';
import { freezeMob } from '../game/frost.ts';
import { bodyRadius, slideMob } from '../game/mobSlide.ts';
import { whoStruck } from '../game/whoStruck.ts';
import { worldNow } from '../game/worldClock.ts';
import { weaponMoves } from '../game/weapons.ts';
import { ALL_RELICS, RELIC_MAX_TIER, isGift, isRelic, relicPlaces, relicTier, wornPower, wornRelics, type RelicName } from '../game/relics.ts';
import { startLordGifts, stepLordGifts } from './lordGifts.ts';
import { startSetPowers } from './setPowers.ts';
import { bossCombat, BOSS_TARGET_ID } from '../game/bossCombat.ts';
import { relicEffectText, TIER_NUMERAL } from '../ui/relicText.ts';
import { t, type Line, type Say } from '../i18n/i18n.ts';
import { itemName } from '../ui/menu/names.js';
import { EYE_HEIGHT_M } from '../combat/swingOrigin.ts';
import { leftAlone } from '../world/leftAlone.ts';
import { players } from '../net/players.ts';
import { inSession } from '../net/role.ts';
import { circling, reached, dragonOnLine, lightning, show, strikeLater, type Circling } from './armsWorld.ts';
import { stagger } from './strike.ts';

/** Of the player's health, percent. */
const LEECH = 8;
const STORM_M = 9;
const BURST_M = 4.5;
const WINTER_M = 8;
const BLADES_M = 2.4;
const BLADES_RAD_S = 3.1;
const TURN_MS = Math.PI * 2 / BLADES_RAD_S * 1000;
/** How near a blade cuts, and no body oftener than this. */
const CUTS_M = 0.75, CUTS_MS = 320;
/** What a relic nobody needs any more is worth. */
export const SPARE_COINS = 60;
/** The chance that a kill brings a relic, by who fell, and the kill by which one always has. */
const CHANCE: Record<string, number> = Object.freeze({ captain: 1, bloodlord: 0.4, ember: 0.4, brute: 0.12, any: 0.02 });
const FIRST_BY = 16;
const NEXT_BY = 35;

/** What anything won is called, the same way. */
export const thingSays = (t: Say, name: string) => itemName(t, name);
/** What a relic is called and does, for the places outside the arms that tell it as it is won (night/lords/hud.tsx, missions/rift/scene.tsx, missions/lanterns/hud.tsx). */
export const relicSays = (t: Say, name: string, tier: number): [string, string] => [itemName(t, name), relicEffectText(t, name, tier)];

type Blade = Point & { a: number };
/** The blades of light about the player, and those about friends, for ArmsVfx to draw. */
export const blades: Blade[] = [], theirBlades: Blade[] = [];
let turn = 0;
const cutAt = new Map<EntityId, number>();
/** Kills since the last relic; null until the first of this visit. Whoever has never had one has gone without since their first kill ever, however short their
 *  sittings: the save counts those. */
let dry: number | null = null;

const body = () => useGameStore.getState().playerRigidBodyRef?.current?.translation?.() ?? null;
const hostile = (p: Point, r: number, up?: number) => [...reached(p.x, p.y, p.z, r, up)].filter((e) => isHostile(e));
const far = (e: Mob, p: Point) => Math.hypot(e.position.x - p.x, e.position.z - p.z);

function storm(s: GameState, n: number) {
  const p = body();
  if (!p) return;
  const near = hostile(p, STORM_M, 5).sort((a, b) => far(a, p) - far(b, p)).slice(0, n);
  const hurt = Math.round(blow(s) * 0.7);
  // Down out of the sky: from the player's own body it would fill their view.
  const bolt = (to: Point) => lightning({ x: to.x + 1.5, y: to.y + 11, z: to.z - 1 }, { x: to.x, y: to.y + 0.4, z: to.z }, 2, 380);
  for (const e of near) {
    bolt(e.position);
    GameMethods.damageMob?.(e.id, hurt, 'lightning', 'player-dot');
    if (e.health > 0) stagger(e, 450);
    if (e.health > 0 && s.riftPowers?.blizzard) freezeMob(e, worldNow(), 1500);
  }
  const dragon = near.length < n && dragonOnLine(p.x, p.y, p.z, 0, 0, 0, STORM_M);
  if (dragon) { bolt(bossCombat.position); GameMethods.damageMob?.(BOSS_TARGET_ID, hurt, 'lightning', 'player-dot'); }
  if (near.length || dragon) s.playSpatialSound?.('thunder', [p.x, p.y, p.z], 1.5, 40);
}

function winter(s: GameState, secs: number) {
  const p = body();
  if (!p) return;
  for (const e of hostile(p, WINTER_M, 5)) freezeMob(e, worldNow(), secs * 1000);
  show('nova', 900, { x: p.x, y: p.y - 0.8, z: p.z, r: WINTER_M });
  s.playSpatialSound?.('freeze', [p.x, p.y, p.z], 1.5, 40);
}

/** Its blast goes out a moment after it falls, so a pack goes off one after another. */
function burst(s: GameState, at: Triple, e: Mob, share: number) {
  const p = { x: at[0], y: at[1], z: at[2] };
  const hurt = Math.max(6, Math.round((e?.maxHealth || 80) * share / 100));
  show('quake', 520, { x: p.x, y: p.y - 0.5, z: p.z, r: BURST_M, color: '#FF8A3A', seed: Math.random() });
  s.triggerGPUSparks?.(new THREE.Vector3(p.x, p.y + 0.8, p.z), '#FF8A3A', 60, 'fireball');
  s.playSpatialSound?.('ignite', at, 1.3, 30);
  for (const o of hostile(p, BURST_M, 4)) {
    if (o === e) continue;
    strikeLater(o.id, hurt, 110 + far(o, p) * 25, 'fireball', 'player-dot');
    slideMob(o, o.position.x - p.x, o.position.z - p.z, 0.9, worldNow(), 0.4);
  }
}

function thorns(from: string, amount: number, times: number) {
  const e = whoStruck(String(from)), p = body();
  if (!e || !p) return;
  GameMethods.damageMob?.(e.id, Math.round(amount * times), 'physical', 'player-dot');
  if (e !== bossCombat) {
    if (e.health > 0) stagger(e as Mob, 700);
    slideMob(e as Mob, e.position.x - p.x, e.position.z - p.z, 1.2, worldNow(), 0.3);
  }
  const s = useGameStore.getState();
  if (s.riftPowers?.bloodthorn) s.healPlayer?.(Math.max(1, Math.round(amount * 0.6)));
}

// What lies in a chest is theirs too, but with friends in the world it may be anyone's.
const inChest = (s: GameState, name: RelicName) => [...(s.chests?.values?.() ?? [])].some((c) => (c?.inventory?.[name] ?? 0) > 0);
const owns = (s: GameState, name: RelicName) => wornRelics(s).some(([n]) => n === name) || (s.inventory?.blocks?.[name] ?? 0) > 0 || !inSession() && inChest(s, name);

/** The relic the next one is, for `roll` in 0 to 1: one they have not got, or else one that can still grow. */
export function pickRelic(s: GameState, roll: number): RelicName {
  // The snare's own only once there is a snare.
  const pool = (Object.keys(ALL_RELICS) as RelicName[]).filter((name) => !isGift(name) && (name !== 'Snare Knot' || s.binds)); // a lord's gift is a lord's
  const fresh = pool.filter((r) => !owns(s, r));
  const from = fresh.length ? fresh : pool.filter((r) => relicTier(s.relicTiers, r) < RELIC_MAX_TIER);
  const all = from.length ? from : pool;
  return all[Math.min(all.length - 1, Math.floor(roll * all.length))];
}

/** Does this kill, the `since`th without one, bring a relic? */
export function bringsRelic(type: string, entity: Pick<Mob, 'elite'>, since: number, hasOne: boolean, roll: number) {
  if (since >= (hasOne ? NEXT_BY : FIRST_BY)) return true;
  const c = CHANCE[entity?.elite || ''] ?? (type === 'moss_brute' ? CHANCE.brute : CHANCE.any);
  return roll < c;
}

/** Where relic `name` goes: on when nothing is worn, a second of one into the first, else the bag. */
export function takeRelic(name: string) {
  if (!isRelic(name)) return false;
  const s = useGameStore.getState();
  const say = (key: Line, vars = {}) => s.addNotification?.(key, 'reward', { vars: { relic: itemName(t, name), does: relicEffectText(t, name, relicTier(useGameStore.getState().relicTiers, name)), ...vars }, each: true });
  if (owns(s, name)) {
    const tier = relicTier(s.relicTiers, name) + 1;
    if (tier > RELIC_MAX_TIER) { s.addCoins?.(SPARE_COINS); say('relic.spare', { n: SPARE_COINS }); return true; }
    useGameStore.setState({ relicTiers: { ...s.relicTiers, [name]: tier } });
    say('relic.stronger', { tier: TIER_NUMERAL[tier] });
    return true;
  }
  s.addToInventory?.(name, 1);
  if (relicPlaces(s).every((p) => s.equipment?.[p])) say('relic.foundBag');
  else { s.equipItem?.('relic', name); say('relic.found'); }
  return true;
}

/** Begin listening; returns the stop. */
export function startRelics() {
  GameMethods.takeRelic = takeRelic;
  const offs = [
    startLordGifts(),
    startSetPowers(),
    on(EVENTS.verbUsed, (verb) => {
      const s = useGameStore.getState();
      const n = verb === 'dodge' ? wornPower(s, 'storm') : verb === 'perfectDodge' ? wornPower(s, 'winter') : 0;
      if (n) (verb === 'dodge' ? storm : winter)(s, n);
    }),
    on(EVENTS.mobKill, (type, at, source, entity) => {
      if (source !== 'player' || !at || !entity || entity.passive) return;
      const s = useGameStore.getState();
      // Gravecleaver drinks of every kill of theirs, and the Blood Cup beside it.
      const blood = wornPower(s, 'blood') + (weaponMoves(s.equipment?.weapon).art === 'leech' ? LEECH : 0), share = wornPower(s, 'burst');
      if (blood) s.healPlayer?.(Math.round(s.maxHealth * blood / 100));
      if (share) burst(s, at, entity, share);
      const all = Object.keys(ALL_RELICS) as RelicName[], has = all.some((r) => owns(s, r));
      dry = (dry ?? (has || all.some((r) => inChest(s, r)) ? 0 : s.questState?.stats?.kills ?? 0)) + 1;
      if (!bringsRelic(type, entity, dry, has, Math.random())) return;
      dry = 0;
      GameMethods.spawnLootDrop?.(pickRelic(s, Math.random()), 0, at);
      s.playSpatialSound?.('rune', at, 0.8, 30);
    }),
    on(EVENTS.playerHurt, (from, amount) => {
      const n = wornPower(useGameStore.getState(), 'thorns');
      if (n) thorns(from, amount, n);
    }),
  ];
  return () => { for (const off of offs) off(); delete GameMethods.takeRelic; };
}

const reach = (c: Circling) => (c.wide ? BLADES_M * 1.5 : BLADES_M);
/** Lays the blades of `c` round the middle of a body at `p`. */
function circle(out: Blade[], p: Point, c: Circling) {
  for (let i = 0; i < c.n; i++) {
    const a = turn + (i / c.n) * Math.PI * 2;
    out.push({ x: p.x + Math.cos(a) * reach(c), y: p.y + 0.1 + Math.sin(turn * 1.7 + i) * 0.12, z: p.z + Math.sin(a) * reach(c), a });
  }
}

/** One frame, `dt` world seconds: the Ghost Blades go round. */
export function stepRelics(dt: number) {
  const s = useGameStore.getState(), { own, theirs } = circling;
  stepLordGifts(s, dt);
  own.n = s.isAlive ? wornPower(s, 'blades') : 0;
  own.wide = !!s.riftPowers?.bladestorm;
  const { n } = own, p = n ? body() : null, wide = reach(own);
  blades.length = theirBlades.length = 0;
  turn += dt * BLADES_RAD_S;
  if (theirs.size) for (const q of players()) { const c = q.self || !q.alive ? undefined : theirs.get(q.id); if (c) circle(theirBlades, { x: q.x, y: q.y - EYE_HEIGHT_M, z: q.z }, c); }
  if (!p) return;
  circle(blades, p, own);
  if (dt <= 0) return;
  const now = worldNow(), hurt = Math.max(3, Math.round(blow(s) * (s.riftPowers?.bladestorm ? 0.9 : 0.4)));
  // The dragon is so great that one is always in it: each cuts it once a turn, as it does a monster.
  if (now - (cutAt.get(BOSS_TARGET_ID) ?? -Infinity) >= Math.max(CUTS_MS, TURN_MS / n) && blades.some((b) => dragonOnLine(b.x, b.y, b.z, 0, 0, 0, CUTS_M))) {
    cutAt.set(BOSS_TARGET_ID, now);
    GameMethods.damageMob?.(BOSS_TARGET_ID, hurt, 'arcane', 'player-dot');
  }
  const near = hostile(p, wide + 0.7, 2.5);
  if (!near.length) { if (cutAt.size > 40) cutAt.clear(); return; }
  for (const e of near) {
    if (leftAlone(e)) continue; // they go round by themselves
    if (now - (cutAt.get(e.id) ?? -Infinity) < CUTS_MS) continue;
    if (!blades.some((b) => Math.hypot(e.position.x - b.x, e.position.z - b.z) < CUTS_M + bodyRadius(e))) continue;
    cutAt.set(e.id, now);
    GameMethods.damageMob?.(e.id, hurt, 'arcane', 'player-dot');
  }
}

export function resetRelics() {
  blades.length = theirBlades.length = 0;
  cutAt.clear();
  dry = null;
}
