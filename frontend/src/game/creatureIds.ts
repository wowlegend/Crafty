// creatureIds.ts — the creature roster's type ids, in roster order: all the boot chunk knows of the roster. The roster
// itself (game/creatureRoster.js, game/creatures.js) rides the creature chunk (creatures/creatureChunk.js), which the
// boot chunk's byte ceiling has no room for; a save's squad and Field Guide name creatures before that chunk arrives,
// and are kept by these ids. game/creatures.test.js holds this list to the roster.
export const CREATURE_TYPES = [
  'scorchnewt', 'slagrunner', 'calderox', 'coalkid', 'braziram', 'pyrehorn',
  'rimelet', 'shardshell', 'geodolith', 'frostkit', 'rimelynx', 'glacimane',
  'coilet', 'spindyn', 'dynamollusk', 'nimbell', 'stormbell', 'tempestine',
  'runekit', 'jackalumen', 'astralope', 'coffret', 'lockjaw', 'vaultmaw',
  'ashwhale', 'aurorel', 'thunderstilt', 'orrery',
] as const;
export type CreatureId = (typeof CREATURE_TYPES)[number];

/** The four that walk by night, one for each element (creatures/legendWalk.ts). */
const LEGENDS: readonly unknown[] = ['ashwhale', 'aurorel', 'thunderstilt', 'orrery'] satisfies CreatureId[];
export const isLegend = (type: unknown): type is CreatureId => LEGENDS.includes(type);

/** Whether `type` is one of the roster's creatures. */
export const isCreatureType = (type: unknown): type is CreatureId => (CREATURE_TYPES as readonly unknown[]).includes(type);
