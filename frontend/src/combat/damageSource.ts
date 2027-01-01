// damageSource.ts: who dealt some damage, and whether the player's hands did it this instant. A burn of theirs is their kill, and pays them, but it does not
// shake their screen or stop the world: 'player-dot'.
import type { DamageSource } from '../GameMethods.ts';

/** Whether it pays the player: XP, quests, the ember bar. */
export function isPlayerSource(source: DamageSource | null | undefined) {
  return source === 'player' || source === 'player-dot' || source === 'player-blade';
}

/** Whether it is felt as theirs: the hitstop, the shake, the ring. */
export function isDirectPlayerHit(source: DamageSource | null | undefined) {
  return source === 'player';
}

/** Was it a blow of the player's own, thrown now? A blade's (fight/ourBlows.ts) shows and sounds its own contact, so it is no direct hit
 *  for the feel above, and wears poise, breaks ice and is cried out at all the same. */
export function isPlayersBlow(source: DamageSource | null | undefined) {
  return source === 'player' || source === 'player-blade';
}

/** As the kill bus tells it: 'player', 'ally' or 'hazard'. */
export function attributionSource(source: DamageSource): DamageSource {
  return isPlayerSource(source) ? 'player' : source;
}

/** Whether the blow struck this moment is that of a second player at this browser, by the creature they play, and no creature's own (pets/playedCreature.ts). */
export const byHand = { on: false };
