// mobLoot.ts: what a creature leaves where it falls.
import { getItemRarity } from '../data/items.ts';
import { LOOT_TABLES, creatureLoot, type MobLoot } from '../data/lootTables.ts';
import { tierLootChance } from '../game/lootTier.ts';
import { MOB_TYPES } from '../game/mobTypes.ts';
import { simStream } from '../game/simRandom.ts';
import { GameMethods } from '../GameMethods.ts';
import type { Triple } from '../types/place.ts';
import { zoneTier } from '../world/zoneTier.ts';

const LOOT = simStream('loot');

/** Rolls the table of `mobType`, drops what came up at `position` and says what it was. Far from the village the rarer rows come up more
 *  often (world/zoneTier.ts); the common ones stay as they are. */
export function dropLoot(mobType: string, position: Triple): MobLoot[] {
  const table = LOOT_TABLES[mobType] ?? (MOB_TYPES[mobType]?.creature ? creatureLoot(MOB_TYPES[mobType].xp) : []);
  const tier = zoneTier(position?.[0] ?? 0, position?.[2] ?? 0); // the bus carries [x, y, z] (game/mobKillBus.ts), not {x, z}
  const drops = [];
  for (const loot of table) {
    if (LOOT() >= tierLootChance(loot.chance, getItemRarity(loot.item), tier)) continue;
    drops.push(loot);
    GameMethods.spawnLootDrop?.(loot.item, loot.xp || 5, position);
  }
  return drops;
}
