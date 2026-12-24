// bossConfig.ts: the Shadow Dragon, its strength and what it drops.
import type { ItemName } from '../data/items.ts';

export interface BossPhase { hpPercent: number; speed: number; damage: number; color: string }
export const BOSS_CONFIG = {
    name: 'Shadow Dragon',
    secondaryColor: '#8B00FF',
    health: 700, // in its own units: a blow is worth its damage over BOSS_HIDE (game/bossCombat.ts)
    xpReward: 600,
    phases: [
        { hpPercent: 1.0, speed: 4.4, damage: 18, color: '#4B0082' }, // from the sky, landing between
        { hpPercent: 0.6, speed: 5.5, damage: 22, color: '#8B0000' }, // grounded, in chains
        { hpPercent: 0.3, speed: 7.0, damage: 30, color: '#ff3300' }, // both, faster, with a rain of fire
    ] as readonly BossPhase[],
};

/** What it drops, by the names of data/items.ts. */
export type Loot = readonly [item: ItemName, count: number];
export const BOSS_LOOT: readonly Loot[] = [
    ['Crown of the Dragon King', 1],
    ['Dragon Scale', 3],
];
