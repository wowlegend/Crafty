// dragon.ts: the dragon's fight. The store owns it, and dragon/encounter.ts reads it here and keeps no copy, so a load is the fight that
// shows. The phase is not here: it follows from the health (game/bossPersistence.ts).
import type { DamageSource } from '../GameMethods.ts';
import { BOSS_CONFIG } from '../game/bossConfig.ts';
import type { Triple } from '../types/place.ts';
import type { Published, SetState, Slice } from './gameState.ts';

export interface DragonFields {
  /** A friend's spell, for show: it flies and bursts and harms nothing. */
  /** `mine` false: a friend's blow, already worth what their own gear makes it. */
  damageBoss: Published<(amount: number, source?: DamageSource, mine?: boolean) => void>;
  suspendBossEncounter: Published<() => void>;
  getBossPosition: Published<() => Triple | null>;
  lookbookSpawnDragon: Published<(options?: { position?: Triple | number[] }) => unknown>;
}
export interface DragonTakes {
  /** The whole of it; the tier and the night of the kill only when given, so no other write moves them. */
  setBossEncounter: [now: { health: number; active: boolean; defeated: boolean; tier?: number; killNight?: number }];
}

export const dragon = (set: SetState) => ({
  // Written with the rest of the fight, by setBossEncounter and by a load, never alone.
  bossActive: false,
  // Whether the player at this browser is in it: the bar, the music, the sky and the shake ask this, or a friend a kilometre off would have the fight
  // over their own game. This page's alone, and dragon/encounter.ts keeps it.
  dragonHere: false,
  bossHealth: BOSS_CONFIG.health,
  bossDefeated: false,
  // How many are slain so far, which is how strong the next one is (game/bossTier.ts), and the night of the last, which its return counts from.
  bossTier: 0,
  bossKillNight: 0,
  setBossEncounter: ({ health, active, defeated, tier, killNight }) => set({
    bossHealth: health, bossActive: !!active, bossDefeated: !!defeated,
    ...(Number.isFinite(tier) ? { bossTier: tier } : {}),
    ...(Number.isFinite(killNight) ? { bossKillNight: killNight } : {}),
  }),
  // Slain, it stays drawn through the slow motion, after its fight has ended (dragon/Dragon.tsx).
  dragonDying: false,
  dragonCalled: false,

  // The boss system's, null until it mounts.
  damageBoss: null,
  // Gives the fight up where the dragon's download never came (dragon/loader.ts).
  suspendBossEncounter: null,
  getBossPosition: null,
  // For the lookbook alone.
  lookbookSpawnDragon: null,
}) satisfies Slice;
