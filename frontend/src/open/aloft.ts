// aloft.ts: what a player's void does to a monster this server runs: it hangs where it is, or is thrown, by the same rule as on a page
// (powers/bodies.ts). The page that lifted it says so (net/holdSync.ts); a server has no stage, so nothing is shown or heard here.
import type { Mob } from '../ecs/entity.ts';
import { mobsQuery } from '../ecs/world.ts';
import { playerBlow } from '../combat/damage.ts';
import { feetOf } from '../combat/blowPath.ts';
import { isHostile } from '../combat/targeting.ts';
import { isMighty } from '../game/eliteRank.ts';
import { slideMob } from '../game/mobSlide.ts';
import { worldNow } from '../game/worldClock.ts';
import { GameMethods } from '../GameMethods.ts';
import { fling, hang, stepBodies } from '../powers/bodies.ts';
import { KIND } from '../powers/elements.ts';
import type { World } from '../powers/states.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { spreadsTo } from '../world/onTheGround.ts';

/** How far over or under a place a body still counts as near it, metres (powers/deeds.ts nearest). */
const UP_M = 4.5;
const nothing = () => {};

const air: World = {
  now: worldNow,
  blow: () => playerBlow(useGameStore.getState()),
  near(who, r) {
    const at = who.position;
    const far = (e: Mob) => Math.hypot(e.position.x - at.x, e.position.z - at.z);
    return mobsQuery.entities.filter((e) => e !== who && isHostile(e) && !e.crusted && !e.isStatic && Math.abs(e.position.y - at.y) <= UP_M && far(e) <= r && spreadsTo({ x: at.x, y: feetOf(who), z: at.z }, e)).sort((a, b) => far(a) - far(b));
  },
  hurt(e, damage, { el, force = 1, stagger, from, quiet, toss = 0 }) {
    if (!(damage > 0) || !GameMethods.damageMob?.(e.id, Math.max(1, Math.round(damage)), el ? KIND[el] : 'physical', 'friend', quiet) || !(e.health > 0)) return;
    if (stagger) { e.staggerUntil = Math.max(e.staggerUntil ?? 0, worldNow() + stagger); e.windupUntil = 0; }
    if (from && !e.gripped) slideMob(e, e.position.x - from.x, e.position.z - from.z, 0.5 * force, worldNow(), toss);
  },
  later: (ms, act) => { setTimeout(act, ms); },
  lift: hang,
  fling,
  ground: nothing,
  show: nothing,
};

/** How long a wonder may make one small at most, ms, and from how far (powers/mirror.ts). */
const SMALL_MS = 12_000, SMALL_FROM_M = 16;
const small = new Set<Mob>();
/** A page told that its player made a monster small (powers/wonders.ts makeSmall): it hits as hard as it is large, and that is said where it is run. */
export function shrink([, id, tenths]: readonly number[], by: { x: number; z: number }) {
  const e = mobsQuery.entities.find((m) => m.id === id);
  if (!e || !(e.health > 0) || isMighty(e) || e.missionBoss || e.elite || e.missionSize || e.smallUntil || !(Math.hypot(e.position.x - by.x, e.position.z - by.z) < SMALL_FROM_M)) return;
  small.add(e);
  e.smallUntil = worldNow() + Math.min(SMALL_MS, Math.max(0, (tenths ?? 0) * 100));
}
const growBack = () => { const now = worldNow(); for (const e of small) if (now > (e.smallUntil ?? 0) || !(e.health > 0)) { small.delete(e); delete e.smallUntil; } };

/** What of the powers' door a server has an answer for (powers/PowersRig.tsx). */
export function openAir() {
  GameMethods.powers = {
    hung(e: Mob, ms: number) { hang(e, ms, 'friend'); },
    flung(e: Mob, way: { x: number; z: number }, size: number) { fling(e, { ...way, y: 0.12 }, 'friend', size); },
    body: () => null, tells: () => null, tellAgain: nothing, shows: nothing, forget: nothing,
  } as unknown as NonNullable<typeof GameMethods.powers>;
  return (dt: number) => { stepBodies(dt, air); growBack(); };
}
