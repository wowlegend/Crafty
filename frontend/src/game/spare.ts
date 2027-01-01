// spare.ts: a creature the player could bind is beaten before it is dead. Every one that was wanted used to die of the blow meant to weaken it, of a
// burn or of the player's own pets (playtest, 24 Dec 2026: "I'm too strong to catch anything"). Once in its life the hit that would kill it leaves
// it lying at one health for some seconds; whoever wants its hide strikes again. Pure.
import type { EntityId, Mob } from '../ecs/entity.ts';
import type { DamageSource } from '../GameMethods.ts';
import { isPlayerSource, isPlayersBlow } from '../combat/damageSource.ts';
import { canBind } from './allegiance.ts';

/** How long it lies there, ms; and how long nothing hurts it, so that the end of a flurry does not finish it. */
export const BEATEN_MS = 7000, SAFE_MS = 1300;

/** When the player last reached for a creature, world ms, and which stood in their aim: their pets leave that one to them, however strong it still
 *  is, and it is beaten before it is dead whatever it is ("there needs to be a STOP button for pets", playtest, 31 Dec 2026). */
export const reached: { at: number; id: EntityId | null } = { at: -Infinity, id: null };
export const REACH_MS = 15_000;
export const isAskedFor = (e: Pick<Mob, 'id'>, now: number): boolean => e.id === reached.id && now - reached.at < REACH_MS;

/** Which ones a friend reached for, and when this page heard of it: a boy's wolf died under his father's sword while he held the thread on it (playtest, 1 Jan 2027). */
const theirs = new Map<EntityId, number>();
export function friendAsks(id: EntityId, now: number) {
  for (const [k, at] of theirs) if (now - at > REACH_MS) theirs.delete(k);
  theirs.set(id, now);
}
const isFriends = (e: Pick<Mob, 'id'>, now: number): boolean => now - (theirs.get(e.id) ?? -Infinity) < REACH_MS;

export const isBeaten = (e: Pick<Mob, 'beatenUntil'>, now: number): boolean => now < (e.beatenUntil ?? 0);
/** Whether the squad and what flies by itself leave `e` alone: the thread is on it (`held`), it was asked for, or it lies there for the taking. */
export const isSpared = (e: Pick<Mob, 'id' | 'beatenUntil'>, now: number, held: EntityId | null): boolean => e.id === held || isAskedFor(e, now) || isFriends(e, now) || isBeaten(e, now);

/** What of `damage` one that lies beaten takes: a blow that is meant for it, once the flurry is over. A friend's is meant unless it only `seeps`. Where somebody has asked for it,
 *  only the blow of whoever did is. */
export const onBeaten = (e: Mob, damage: number, source: DamageSource, now: number, seeps = false): number =>
  ((isPlayersBlow(source) && (isAskedFor(e, now) || !isFriends(e, now)) || source === 'friend' && !seeps && (isFriends(e, now) || !isAskedFor(e, now))) && now > e.beatenUntil! - BEATEN_MS + SAFE_MS ? damage : 0);

/** What of `damage` is dealt to `e`, which is marked beaten here when it would have died: once in its life, and as often as it must be while somebody asks for it. `wanted`, whether
 *  whoever struck it would have it, is asked only then. */
export function spared(e: Mob, damage: number, source: DamageSource, now: number, wanted: () => boolean, seeps = false): number {
  if (isBeaten(e, now)) return onBeaten(e, damage, source, now, seeps);
  const asked = isAskedFor(e, now) || isFriends(e, now);
  if (e.beatenUntil !== undefined && !asked || e.health - damage > 0 || !canBind(e) || !(isPlayerSource(source) || source === 'ally' || source === 'friend') || !(asked || wanted())) return damage;
  e.beatenUntil = now + BEATEN_MS;
  e.staggerUntil = Math.max(e.staggerUntil ?? 0, e.beatenUntil);
  e.burnUntil = 0;
  return Math.max(0, e.health - 1);
}
