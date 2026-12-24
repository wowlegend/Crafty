// creatureIds.ts: the creatures' ids, in the roster's order. The roster itself (game/creatureRoster.ts, game/creatures.ts) comes later than a save's
// squad and Field Guide, which name creatures and are read by these.
export const CREATURE_TYPES = [
  'scorchnewt', 'slagrunner', 'calderox', 'coalkid', 'braziram', 'pyrehorn',
  'rimelet', 'shardshell', 'geodolith', 'frostkit', 'rimelynx', 'glacimane',
  'coilet', 'spindyn', 'dynamollusk', 'nimbell', 'stormbell', 'tempestine',
  'runekit', 'jackalumen', 'astralope', 'coffret', 'lockjaw', 'vaultmaw',
  'ashwhale', 'aurorel', 'thunderstilt', 'orrery',
] as const;
export type CreatureId = (typeof CREATURE_TYPES)[number];

/** Whether `type` is one of the roster's creatures. */
export const isCreatureType = (type: unknown): type is CreatureId => (CREATURE_TYPES as readonly unknown[]).includes(type);
