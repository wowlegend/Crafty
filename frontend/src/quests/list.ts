// list.ts: the quests as they are written, and the bounties that follow them when they run out.
import type { ItemName } from '../data/items.ts';
import { questDescription, questTitle } from '../game/questText.ts';
import type { QuestType } from '../game/questMatch.ts';
import { tIn, type Line, type Vars } from '../i18n/i18n.ts';
import type { IconName } from '../ui/primitives/Icon.tsx';

/** A quest as it is authored. A hunt names the creature it kills. */
export interface QuestDef {
    readonly id: string;
    readonly title: string;
    readonly icon: IconName;
    readonly description: string;
    readonly type: QuestType;
    readonly mobType?: string;
    readonly target: number;
    readonly xpReward: number;
    readonly tier: 1 | 2 | 3;
    readonly itemReward?: { readonly item: ItemName; readonly count: number };
}

// A hunt kills one creature (game/questText.ts). A save keeps its title and objective, written here in English from the creature's display name.
const enT = (key: Line, vars?: Vars) => tIn('en', key, vars);
function hunt<const Q extends Omit<QuestDef, 'type' | 'title' | 'description'> & { readonly mobType: string }>(q: Q) {
    return { ...q, type: 'kill_type' as const, title: questTitle(enT, 'en', q), description: questDescription(enT, 'en', q) };
}

const ROWS = [
    // No first kill among them: that is the story's (night/questSpine.ts), and paid once.
    // No first-kill quest: the first kill is the story's gate beat (night/questSpine.js), told and paid by Old Pike once.
    { id: 'hunter', title: 'Hunter', icon: 'bow', description: 'Defeat 5 mobs', type: 'kill', target: 5, xpReward: 75, tier: 1, itemReward: { item: 'Iron Sword', count: 1 } },
    { id: 'ore_heart', title: 'A Heart of Ore', icon: 'pickaxe', description: 'Beat the giant that guards a cave', type: 'cave_won', target: 1, xpReward: 100, tier: 1, itemReward: { item: 'Iron Helmet', count: 1 } },
    { id: 'spellcaster', title: 'Spellcaster', icon: 'magic', description: 'Land 10 spells on enemies', type: 'spell_hit', target: 10, xpReward: 40, tier: 1 },

    hunt({ id: 'zombie_slayer', icon: 'zombie', mobType: 'zombie', target: 10, xpReward: 120, tier: 2 }),
    hunt({ id: 'spider_hunter', icon: 'spider', mobType: 'spider', target: 8, xpReward: 100, tier: 2 }),
    { id: 'pilgrim', title: 'Pilgrimage', icon: 'compass', description: 'Reach a frontier shrine', type: 'reach_shrine', target: 1, xpReward: 100, tier: 2, itemReward: { item: 'Iron Chestplate', count: 1 } },
    { id: 'collector', title: 'Collector', icon: 'coins', description: 'Open 5 treasure chests', type: 'chest_open', target: 5, xpReward: 80, tier: 2 },
    { id: 'nightwatch', title: 'Nightwatch', icon: 'star', description: 'Survive 3 nights', type: 'survive_nights', target: 3, xpReward: 120, tier: 2 },
    hunt({ id: 'ember_hunter', icon: 'skull', mobType: 'emberhusk', target: 10, xpReward: 130, tier: 2 }),

    { id: 'champion', title: 'Champion', icon: 'trophy', description: 'Defeat 50 mobs', type: 'kill', target: 50, xpReward: 300, tier: 3, itemReward: { item: 'Diamond Sword', count: 1 } },
    { id: 'archmage', title: 'Archmage', icon: 'magic', description: 'Land 100 spells on enemies', type: 'spell_hit', target: 100, xpReward: 250, tier: 3 },
    { id: 'treasure_master', title: 'Treasure Master', icon: 'crown', description: 'Open 20 treasure chests', type: 'chest_open', target: 20, xpReward: 200, tier: 3 },
    hunt({ id: 'undead_destroyer', icon: 'skull', mobType: 'skeleton', target: 25, xpReward: 200, tier: 3 }),
    { id: 'siege_veteran', title: 'Siege Veteran', icon: 'shield', description: 'Survive 7 nights', type: 'survive_nights', target: 7, xpReward: 350, tier: 3 },
    hunt({ id: 'brute_breaker', icon: 'trophy', mobType: 'moss_brute', target: 5, xpReward: 220, tier: 3 }),
] as const satisfies readonly QuestDef[];
export type QuestId = (typeof ROWS)[number]['id'];
export const QUEST_LIST: readonly QuestDef[] = ROWS;

/** What comes when the quests above are all done: bounties without end, each longer and better paid. */
export function makeRepeatableQuest(n: number): QuestDef {
    return {
        id: `bounty_${n}`,
        title: `Bounty ${n + 1}`,
        icon: 'trophy',
        description: `Defeat ${15 + n * 5} mobs`,
        type: 'kill',
        target: 15 + n * 5,
        xpReward: 150 + n * 50,
        tier: 3,
    };
}
