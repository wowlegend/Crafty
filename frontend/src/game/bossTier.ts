// bossTier.ts — THE DRAGON RETURNS (QUEUE C3). Spec: docs/superpowers/specs/2026-09-22-crafty-boss-tiers-design.md.
//
// Tier n = Shadow Dragons slain so far. Tier 0 is the original fight, unchanged, and its kill is still the
// game's win (bossSystem's kill beat, win latch LAST). Each later tier waits at the Blight Heart until the
// player has survived RETURN_NIGHTS more nights AND gained LEVEL_STEP more levels, then fights harder and pays
// more. A tier dimension over the existing encounter — derived from BOSS_CONFIG, never a second copy of it.
//
// Pure: no React, no store. bossSystem, BossEntity, BossHealthBar and the persistence read it.
import { BOSS_CONFIG, BOSS_LOOT, type BossPhase, type Loot } from './bossConfig.ts';
import type { DragonMove } from './dragonMoves.ts';
import { shrineWard, SHRINE_WARD_HP } from './frontier.ts';

/** Nights after a kill before the next tier can wake. */
export const RETURN_NIGHTS = 3;
/** The first fight's level gate (bossSystem's arrival rule) and the extra levels each return demands. */
export const BOSS_BASE_LEVEL = 5;
export const LEVEL_STEP = 4;
/** Per-tier growth. Speed is capped: a dragon faster than the player can turn is not a fight. */
const HEALTH_PER_TIER = 0.5;
const DAMAGE_PER_TIER = 0.2;
const SPEED_PER_TIER = 0.06;
export const SPEED_CAP = 1.3;

export const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

const tierOf = (t: number) => (Number.isFinite(t) && t > 0 ? Math.floor(t) : 0);

/** The name suffix for a tier: '' for the original, then 'Risen', 'Risen II', 'Risen III', ... */
export function tierLabel(tier: number) {
  const n = tierOf(tier);
  if (n === 0) return '';
  if (n === 1) return 'Risen';
  return `Risen ${ROMAN[n] || n}`;
}

/** The dragon's name at `tier` as a dictionary key with its vars (i18n/strings.js boss.*), translated where it shows:
 *  its notices and its bar. */
export function bossNameKey(tier: number): { key: 'boss.dragon' | 'boss.dragonRisen' | 'boss.dragonRisenN'; vars?: { roman: string | number; n: number } } {
  const n = tierOf(tier);
  if (n >= 2) return { key: 'boss.dragonRisenN', vars: { roman: ROMAN[n] || n, n } };
  return { key: n === 1 ? 'boss.dragonRisen' : 'boss.dragon' };
}

/** The moves beyond the core three (game/dragonMoves.js CORE_MOVES) a tier knows, so a lit shrine can take one away
 *  (tricks.filter); the move machine adds what each return learns (game/dragonMoves.js LEARNED). */
const BASE_TRICKS = ['fireball', 'lava', 'summon'] as const satisfies readonly DragonMove[];
export type Trick = (typeof BASE_TRICKS)[number];
/** The tricks the lit shrines take, in order: the first takes the skeletons it calls, the second the lava, the third the
 *  fireball, which leaves the core three (bite, dive, roar). */
export const WARD_STRIPS: readonly Trick[] = ['summon', 'lava', 'fireball'];

/** A tier's tricks under `shrinesLit` lit shrines. */
function tricksUnder(shrinesLit: number): Trick[] {
  const gone = WARD_STRIPS.slice(0, shrineWard(shrinesLit));
  return BASE_TRICKS.filter((m) => !gone.includes(m));
}

/** A hit on the dragon under the ward: it lands as if the dragon had SHRINE_WARD_HP less health per lit shrine. A ward
 *  on the hits and not on the max keeps every saved health, bar and phase threshold the tier's own, so a shrine lit
 *  between two visits to a fight already begun needs no rescale of the health the save holds. */
export function wardedDamage(dealt: number, shrinesLit: number | undefined) {
  const n = shrineWard(shrinesLit);
  return n === 0 ? dealt : dealt / (1 - SHRINE_WARD_HP * n);
}

/** A hit's damage at `tier`: the base at tier 0, DAMAGE_PER_TIER more for each return. Every hit the dragon lands
 *  scales by this, the phases' bites and roar and the fireball's and lava's fixed numbers alike, so a returning dragon
 *  is harder in all its moves, not only the near ones. */
export function tierDamage(base: number, tier: number) {
  const n = tierOf(tier);
  return n === 0 ? base : Math.round(base * (1 + DAMAGE_PER_TIER * n));
}

export interface BossStats { tier: number; name: string; health: number; xpReward: number; phases: BossPhase[]; loot: Loot[]; tricks: Trick[] }
/** Everything that differs between tiers, derived from BOSS_CONFIG. Tier 0 is the config itself. `shrinesLit` (a count,
 *  in an options object so a positional index from .map is never a ward) takes away tricks (WARD_STRIPS). */
export function bossTierStats(tier: number, { shrinesLit = 0 }: { shrinesLit?: number } = {}): BossStats {
  const n = tierOf(tier);
  if (n === 0) {
    return {
      tier: 0, name: BOSS_CONFIG.name, health: BOSS_CONFIG.health, xpReward: BOSS_CONFIG.xpReward,
      phases: BOSS_CONFIG.phases.map((p) => ({ ...p })), loot: BOSS_LOOT.map(([i, q]) => [i, q]),
      tricks: tricksUnder(shrinesLit),
    };
  }
  const speedMult = Math.min(SPEED_CAP, 1 + SPEED_PER_TIER * n);
  return {
    tier: n,
    name: `${BOSS_CONFIG.name} ${tierLabel(n)}`,
    health: Math.round(BOSS_CONFIG.health * (1 + HEALTH_PER_TIER * n)),
    xpReward: Math.round(BOSS_CONFIG.xpReward * (1 + n)),
    phases: BOSS_CONFIG.phases.map((p) => ({
      ...p, speed: p.speed * speedMult, damage: tierDamage(p.damage, n),
    })),
    // The crown is the first kill's trophy; a returning dragon pays in scales, more each time.
    loot: [['Dragon Scale', 2 + n]],
    tricks: tricksUnder(shrinesLit),
  };
}

const isFiniteNumber = (n: unknown): n is number => Number.isFinite(n);
/**
 * May a slain dragon wake again? Only for tier >= 1 (the first fight is bossSystem's level-5 arrival), and
 * only once BOTH the nights and the levels are due. Any non-finite input answers no.
 */
export function bossCanReturn({ tier, killNight, nightCount, level }: { tier?: number; killNight?: unknown; nightCount?: unknown; level?: unknown } = {}) {
  const n = tierOf(tier ?? 0);
  if (n === 0) return false;
  if (!isFiniteNumber(killNight) || !isFiniteNumber(nightCount) || !isFiniteNumber(level)) return false;
  return nightCount >= killNight + RETURN_NIGHTS && level >= BOSS_BASE_LEVEL + LEVEL_STEP * n;
}
