// bossConfig.ts — the Shadow Dragon boss config (extracted from AdvancedGameFeatures S3-M4 p4).
// Pure data; consumed by dragon/encounter.ts (the hook), ui/BossHealthBar, and dragon/Dragon.tsx.
import type { ItemName } from '../data/items.ts';

export interface BossPhase { hpPercent: number; speed: number; damage: number; color: string }
export const BOSS_CONFIG = {
    name: 'Shadow Dragon',
    icon: 'dragon',
    color: '#4B0082',
    secondaryColor: '#8B00FF',
    health: 700, // in its own units: a blow is worth its damage over BOSS_HIDE (game/bossCombat.js)
    damage: 20,
    speed: 3.5,
    size: 3.2,
    aggroRange: 30,
    attackRange: 5,
    attackCooldown: 2000,
    xpReward: 600,
    phases: [
        { hpPercent: 1.0, speed: 4.4, damage: 18, color: '#4B0082' }, // from the sky, landing between
        { hpPercent: 0.6, speed: 5.5, damage: 22, color: '#8B0000' }, // grounded, in chains
        { hpPercent: 0.3, speed: 7.0, damage: 30, color: '#ff3300' }, // both, faster, with a rain of fire
    ] as readonly BossPhase[],
};

// The boss-kill loot drop as [itemName, quantity]. SINGLE SOURCE OF TRUTH: dragon/encounter.ts consumes it in
// the kill handler AND bossReward.test.js pins each item's registry rarity against it, so a change to the
// drop can never silently decouple from the ITEMS registry (item names MUST exist in src/data/items.js).
export type Loot = readonly [item: ItemName, count: number];
export const BOSS_LOOT: readonly Loot[] = [
    ['Crown of the Dragon King', 1],
    ['Dragon Scale', 3],
];
