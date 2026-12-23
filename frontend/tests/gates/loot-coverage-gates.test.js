import { describe, it, expect } from 'vitest';
import { LOOT_TABLES, CHEST_LOOT, creatureLoot } from '../../src/data/lootTables.js';
import { MOB_TYPES } from '../../src/game/mobTypes.js';
import { CREATURES } from '../../src/game/creatures.js';

// Loot-coverage gate (content-coherence, 2026-06-14). The kill -> loot -> reward loop is
// core: a hostile mob that drops nothing feels unrewarding (the moss_brute is a 220-HP rare
// tank). Four hostiles shipped lootless after the variety/content passes (skitterling,
// duskhound, moss_brute, emberhusk) because LOOT_TABLES wasn't extended alongside MOB_TYPES.
// This gate makes that class of drift impossible: every HOSTILE mob MUST drop something. That each
// thing dropped is an item there is, so the pickup has an icon and a rarity, the row's type asks (ItemName).

const hostileTypes = Object.entries(MOB_TYPES)
    .filter(([, cfg]) => cfg.passive !== true)
    .map(([key]) => key);

describe('loot-coverage gate: every hostile mob drops something real', () => {
    it('there is at least one hostile mob to check (guards the filter itself)', () => {
        expect(hostileTypes.length).toBeGreaterThan(0);
    });

    it.each(hostileTypes)('hostile "%s" has a non-empty loot table', (key) => {
        const table = LOOT_TABLES[key];
        expect(table, `LOOT_TABLES["${key}"] is missing — add a drop table for this hostile`).toBeDefined();
        expect(table.length).toBeGreaterThan(0);
    });

    it('every wild creature leaves something, and a legendary far more than a first stage', () => {
        const worth = (table) => table.reduce((s, r) => s + r.chance * r.xp, 0);
        const kinds = Object.values(CREATURES);
        expect(kinds.length).toBeGreaterThan(20);
        const [first, last, legend] = [1, 3, 0].map((stage) => worth(creatureLoot(kinds.find((c) => c.stage === stage).xp)));
        expect(last).toBeGreaterThan(first * 4);
        expect(legend).toBeGreaterThan(last * 4);
    });

    it('every loot row across ALL tables has a sane chance + xp', () => {
        for (const table of Object.values(LOOT_TABLES)) {
            for (const row of table) {
                expect(row.chance).toBeGreaterThan(0);
                expect(row.chance).toBeLessThanOrEqual(1);
                expect(row.xp).toBeGreaterThanOrEqual(0);
            }
        }
    });

    it('a chest holds something, each with a sane chance', () => {
        expect(CHEST_LOOT.length).toBeGreaterThan(0);
        for (const row of CHEST_LOOT) {
            expect(row.chance).toBeGreaterThan(0);
            expect(row.chance).toBeLessThanOrEqual(1);
        }
    });
});
