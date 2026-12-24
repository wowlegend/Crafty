// hurtFeel.ts: how long a blow the player takes holds the world still, by the share of their health it cost.
import { HITSTOP } from './trauma.ts';

/** From this share of full health a hit is a heavy one, and from this a great one. */
const HURT_TIERS = { heavy: 0.12, crit: 0.25 } as const;

/** Ms. A blow that armour took whole holds nothing. */
export function hurtStopMs(damage: number, maxHealth: number): number {
  if (damage <= 0) return 0;
  const frac = damage / maxHealth;
  if (frac >= HURT_TIERS.crit) return HITSTOP.crit;
  if (frac >= HURT_TIERS.heavy) return HITSTOP.heavy;
  return HITSTOP.light;
}

/** Whether a hit has come since the one stamped `seenT`: the player's frame asks, and does not subscribe. */
export const isNewHit = (seenT: number | null | undefined, hit: { readonly t: number }): boolean => hit.t > 0 && hit.t !== seenT;
