// bossPersistence.ts: the fight with the Shadow Dragon as a save keeps it. A load brings back its health, whether it is slain, and its tier. The
// phase follows from the health, and is given at once so that the fight does not announce a phase the player passed before they left. The dragon
// itself is never in the air after a load: it waits at its lair.
import { BOSS_CONFIG } from './bossConfig.ts';
import { bossTierStats, bossCanReturn } from './bossTier.ts';

const MAX_PHASE = BOSS_CONFIG.phases.length - 1;

/** A finite number or the fallback: a damaged save must not become health. */
const num = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
/** A non-negative integer or the fallback (tier, kill night). */
const nat = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : fallback);

/** The phase for a health; always one there is. */
export function phaseForHealth(health: number, maxHealth: number): number {
  const max = num(maxHealth, 0);
  if (max <= 0) return 0; // a zero max would make every percent Infinity or NaN
  const pct = num(health, max) / max;
  if (Number.isNaN(pct)) return 0;
  for (let i = MAX_PHASE; i >= 0; i--) {
    if (pct <= BOSS_CONFIG.phases[i].hpPercent) return i;
  }
  return 0;
}

/** The encounter a save loads as. `called`: its stone called the dragon back (missions/rematch.ts). */
interface Loaded { active: boolean; health: number; defeated: boolean; phase: number; tier: number; killNight: number; called?: boolean }

/** What the store holds of the encounter. */
interface Encounter { bossActive?: boolean; bossHealth?: number; bossDefeated?: boolean; bossTier?: number; bossKillNight?: number; nightCount?: number; dragonCalled?: boolean }

/** What a save keeps of the fight. A NaN is caught here: it would be written as null and come back as a dragon with no health. */
export function serializeBossState({ bossActive, bossHealth, bossDefeated, bossTier, bossKillNight, nightCount, dragonCalled }: Encounter = {}) {
  const tier = nat(bossTier, 0);
  return {
    health: num(bossHealth, bossTierStats(tier).health),
    active: !!bossActive,
    defeated: !!bossDefeated,
    tier, // dragons slain so far, which is how strong the next one is
    // The night of the last kill, which its return counts from. Junk is written as tonight: 0 would have a slain dragon back at once.
    killNight: nat(bossKillNight, tier >= 1 ? nat(nightCount, 0) : 0),
    // A dragon its stone called (missions/rematch.ts) fights before its return is due: the load is told so.
    ...(dragonCalled && !bossDefeated ? { called: true } : {}),
  };
}

/**
 * The fight as a save brings it back. A save from before tiers has none: a won one counts as one kill, tonight. One with tiers is believed: a
 * won game may be in a return fight, if that return was due by the save's own nights and level.
 */
export function hydrateBossState(read: unknown, { maxHealth, gameWon = false, nightCount = 0, level }: { maxHealth?: number; gameWon?: boolean; nightCount?: number; level?: number } = {}): Loaded {
  const saved = !!read && typeof read === 'object' ? read as { readonly [field: string]: unknown } : null;
  const tiered = !!saved && typeof saved.tier === 'number' && Number.isFinite(saved.tier);
  let tier = tiered ? nat(saved.tier, 0) : (gameWon || saved?.defeated ? 1 : 0);
  if (gameWon && tier < 1) tier = 1; // a won game has slain at least one dragon
  // A kill night the save cannot vouch for (pre-tier, or corrupt) counts the return from tonight.
  const tonight = tier >= 1 ? nat(nightCount, 0) : 0;
  const killNight = tiered ? nat(saved.killNight, tonight) : tonight;
  const max = num(maxHealth, bossTierStats(tier).health);
  const untouched = { active: false, health: max, defeated: false, phase: phaseForHealth(max, max), tier, killNight };
  const slain = { active: false, health: 0, defeated: true, phase: phaseForHealth(0, max), tier, killNight };

    // A won save that shows no slain tier outranks what it says of the fight, or `active` would raise the dragon in a beaten game at every load.
  if (gameWon && (!tiered || nat(saved.tier, 0) < 1)) return slain;

  // From before the fight was saved.
  if (!saved) return untouched;

  if (saved.defeated) return slain;

  // A return fight that was not due by the save's own nights and level cannot be: it is what a lost picture once left of a slain dragon.
  if (tier >= 1 && saved.called !== true && !bossCanReturn({ tier, killNight, nightCount, level })) return slain;

  const health = Math.min(Math.max(num(saved.health, max), 0), max);

  // Dead, yet neither slain nor won: an old fault could leave a save so. As it is, it could not be killed; slain, the game could not be won.
  // So the fight begins anew.
  if (health <= 0) return untouched;

  // It waits at its lair whatever the save says of `active`: a fight that is on with no dragon left the music and the black sky up.
  return { active: false, health, defeated: false, phase: phaseForHealth(health, max), tier, killNight, ...(saved.called === true ? { called: true } : {}) };
}

/** Whether a loaded game was already in this fight, so that the next arrival goes on with it and plays no entrance: a dragon hurt and not slain. */
export function enteredBefore({ bossHealth, bossDefeated, bossTier }: Encounter = {}): boolean {
  if (bossDefeated) return false;
  return num(bossHealth, Infinity) < bossTierStats(nat(bossTier, 0)).health;
}
