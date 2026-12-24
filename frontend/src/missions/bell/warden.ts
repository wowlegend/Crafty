// warden.ts — the Silt Warden's rules, pure: a brute under a crust of coral no blade marks. The Toll cracks the crust off;
// it grows back. Between its blows it stamps, and a low wave runs out across the hall's floor for the player to jump.
import type { Mob } from '../../ecs/entity.ts';
import type { Flat } from '../../types/place.ts';
import { madeFor, type Reads } from '../../night/might.ts';
import type { Player } from '../../net/players.ts';
import { strength } from '../rematch.ts';

export const WARDEN = Object.freeze({
  wakeMs: 3200, // from the great bell to its rising, while the water leaves
  openMs: 8500, // how long it stays open once cracked
  firstStampMs: 5000, stampEveryMs: 7000, stampWarnMs: 1100,
  waveMps: 8, waveReach: 15, twiceMs: 1700,
  /** How many light blows of whoever is here it lasts; what its plainest blow costs them, and its wave, times that. */
  blows: 190, share: 0.13, waveHurt: 1.1,
});

/** What the spawned brute wears. Its health grows with the player, so it is a fight at any level; called back for the
 *  `again`th time (missions/rematch.ts) it is stronger still. */
export function wardenTag(s: Reads, here: readonly Player[], now: number, again = 0): Partial<Mob> {
  const by = strength(again), { health, damage } = madeFor(s, here, { blows: WARDEN.blows * by.health, share: WARDEN.share * by.damage }, 'bell');
  return { great: 'bell', warden: true, again, damage, crusted: true, crustBackAt: 0, stampAt: now + WARDEN.firstStampMs, warnAt: 0, waveAt: 0, health, maxHealth: health, npcName: 'Silt Warden', nameKey: 'rematch.bell' };
}

/** The Toll reached it: whether that cracked a crust it was wearing. */
export function crackCrust(e: Mob, now: number): boolean {
  if (!e.crusted) return false;
  e.crusted = false;
  e.crustBackAt = now + WARDEN.openMs;
  e.warnAt = 0;
  e.stampAt = Math.max(e.stampAt ?? 0, now + 4000);
  return true;
}

/** Its few-times-a-second step on the world's leader: the crust growing back, and the stamp, told for `stampWarnMs` before
 *  it lands. The wave is written on the Warden itself (waveAt, waveX, waveZ), so every friend's browser runs the same one. */
export function wardenFrame(e: Mob, { now, targets }: { now: number; targets: readonly (Flat & { alive?: boolean })[] }) {
  if (!e.crusted && now >= (e.crustBackAt ?? 0)) e.crusted = true;
  const near = targets.some((p) => p.alive && Math.hypot(p.x - e.position.x, p.z - e.position.z) < WARDEN.waveReach);
  if (!near) { e.warnAt = 0; return; }
  if (!e.warnAt) {
    if (now >= (e.stampAt ?? 0)) e.warnAt = now;
    return;
  }
  if ((e.staggerUntil || 0) > now) { e.warnAt = 0; e.stampAt = now + 3000; return; }
  if (now - e.warnAt < WARDEN.stampWarnMs) return;
  // From its second half on (systems/secondAct.ts) one stamp is two, and the second comes as the player lands from the first.
  const twice = !!e.missionAct2 && !e.missionAgain;
  Object.assign(e, { warnAt: 0, stampAt: twice ? now + WARDEN.twiceMs - WARDEN.stampWarnMs : now + WARDEN.stampEveryMs, missionAgain: twice, waveAt: now, waveX: e.position.x, waveZ: e.position.z });
}
