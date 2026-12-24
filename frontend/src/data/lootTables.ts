// lootTables.ts: what each creature and each chest may leave (drops/mobLoot.ts, drops/useTreasureChests.ts).
import type { ItemName } from './items.ts';

// By the creature's kind; `chance` from 0 to 1. Relics come from any hostile, by arms/relicPowers.ts.
export interface MobLoot { readonly item: ItemName; readonly chance: number; readonly xp: number }
export const LOOT_TABLES: Readonly<Record<string, readonly MobLoot[]>> = {
    pig: [
        { item: 'Bone', chance: 0.3, xp: 2 },
    ],
    cow: [
        { item: 'Leather', chance: 0.5, xp: 3 },
        { item: 'Bone', chance: 0.2, xp: 2 },
    ],
    zombie: [
        { item: 'Iron Nugget', chance: 0.3, xp: 8 },
        { item: 'Emerald', chance: 0.05, xp: 25 },
    ],
    skeleton: [
        { item: 'Bone', chance: 0.9, xp: 3 },
        { item: 'Arrow', chance: 0.6, xp: 4 },
        { item: 'Iron Nugget', chance: 0.2, xp: 8 },
    ],
    spider: [
        { item: 'Spider Eye', chance: 0.6, xp: 5 },
        { item: 'String', chance: 0.8, xp: 3 },
        { item: 'Ender Pearl', chance: 0.03, xp: 30 },
    ],
    skitterling: [
        { item: 'String', chance: 0.7, xp: 3 },
        { item: 'Spider Eye', chance: 0.4, xp: 4 },
        { item: 'Ender Pearl', chance: 0.02, xp: 30 },
    ],
    duskhound: [
        { item: 'Bone', chance: 0.8, xp: 3 },
        { item: 'Leather', chance: 0.5, xp: 4 },
    ],
    // The rare brute takes long to bring down.
    moss_brute: [
        { item: 'Iron Nugget', chance: 0.7, xp: 10 },
        { item: 'Emerald', chance: 0.35, xp: 25 },
        { item: 'Diamond', chance: 0.06, xp: 60 },
    ],
    emberhusk: [
        { item: 'Bone', chance: 0.7, xp: 4 },
        { item: 'Iron Nugget', chance: 0.4, xp: 8 },
        { item: 'Emerald', chance: 0.08, xp: 25 },
    ],
};

/** What a wild creature leaves, by how much of a fight it was: what killing it is worth (game/creatures.ts), at least. */
const CREATURE_LOOT: readonly (readonly [xp: number, drops: readonly MobLoot[]])[] = [
    [300, [{ item: 'Star Fragment', chance: 0.5, xp: 100 }, { item: 'Diamond', chance: 1, xp: 60 }, { item: 'Emerald', chance: 1, xp: 25 }, { item: 'Health Potion', chance: 1, xp: 5 }]],
    [70, [{ item: 'Leather', chance: 0.8, xp: 5 }, { item: 'Iron Nugget', chance: 0.7, xp: 10 }, { item: 'Emerald', chance: 0.25, xp: 25 }, { item: 'Mana Potion', chance: 0.25, xp: 5 }]],
    [35, [{ item: 'Leather', chance: 0.6, xp: 4 }, { item: 'Iron Nugget', chance: 0.35, xp: 8 }, { item: 'Mana Potion', chance: 0.1, xp: 5 }]],
    [0, [{ item: 'Leather', chance: 0.4, xp: 3 }, { item: 'String', chance: 0.4, xp: 3 }]],
];
export const creatureLoot = (xp: number) => CREATURE_LOOT.find(([least]) => xp >= least)![1];

export interface ChestLoot { readonly item: ItemName; readonly chance: number; readonly effect: 'heal' | 'mana' | 'xp'; readonly value: number }
export const CHEST_LOOT: readonly ChestLoot[] = [
    { item: 'Health Potion', chance: 0.6, effect: 'heal', value: 30 },
    { item: 'Mana Potion', chance: 0.5, effect: 'mana', value: 40 },
    { item: 'Diamond', chance: 0.15, effect: 'xp', value: 50 },
    { item: 'Golden Crown', chance: 0.05, effect: 'xp', value: 200 },
    { item: 'Star Fragment', chance: 0.08, effect: 'xp', value: 100 },
];
