// watch.ts: the dragon's fight as the page reads it from its start: whether it is on, how strong it is, how far it has come. What moves it on is
// encounter.ts, which comes once the world is seen (Keeper.tsx): the lair is minutes away.
import type { Triple } from '../types/place.ts';
import { den } from '../game/bossCombat.ts';
import { bossTierStats } from '../game/bossTier.ts';
import { phaseForHealth } from '../game/bossPersistence.ts';
import { shrineWard } from '../game/frontier.ts';
import { leadsWorld } from '../net/role.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { blightHeartSite } from '../world/blightHeart.ts';

/** Where it woke; null before its first fight. */
export const wokeAt: { current: Triple | null } = { current: null };
export function wakeAt(pos: Triple) { wokeAt.current = pos; den.x = pos[0]; den.z = pos[2]; }

/** Where it wakes: high over the lair. */
export function overLair(): Triple {
  const lair = blightHeartSite();
  const ground = useGameStore.getState().getMobGroundLevel?.(lair.x, lair.z) ?? NaN;
  return [lair.x, Number.isFinite(ground) ? ground + 15 : 35, lair.z];
}

export function useDragonFight() {
  const bossActive = useGameStore((s) => s.bossActive), bossTier = useGameStore((s) => s.bossTier || 0);
  const bossMaxHealth = bossTierStats(bossTier).health;
  // Never the health itself: App holds this hook, and would redraw at every blow. The dragon and its bar read it where they draw it.
  const bossPhase = useGameStore((s) => phaseForHealth(s.bossHealth, bossMaxHealth));
  // The lit shrines that ward it (game/frontier.ts): its hits land harder and the bar says why.
  const shrinesLit = useGameStore((s) => shrineWard(s.litShrines?.length));
  // On a friend's screen it is drawn from here until the leader's first word on where it is (net/dragonFeed.js).
  if (bossActive && !wokeAt.current && !leadsWorld()) wakeAt(overLair());
  return { bossActive, bossMaxHealth, bossPositionRef: wokeAt, bossPhase, bossTier, shrinesLit };
}
