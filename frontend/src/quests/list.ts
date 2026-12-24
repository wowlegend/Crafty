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
    readonly repeatable?: boolean;
}

// A hunt kills one creature (game/questText.js). Its title and objective are written in English from the creature's
// display name, so the title a save keeps, which a build from before this one still shows, names the creature as the
// tracker does. That build rewrites the objective from its own list, so after a rollback the title reads "Husk Slayer"
// over "Defeat 10 zombies".
const enT = (key: Line, vars?: Vars) => tIn('en', key, vars);
function hunt<const Q extends Omit<QuestDef, 'type' | 'title' | 'description'> & { readonly mobType: string }>(q: Q) {
    return { ...q, type: 'kill_type' as const, title: questTitle(enT, 'en', q), description: questDescription(enT, 'en', q) };
}

const ROWS = [
    // Beginner quests
    // No first-kill quest: the first kill is the story's gate beat (night/questSpine.js), told and paid by Old Pike once.
    { id: 'hunter', title: 'Hunter', icon: 'bow', description: 'Defeat 5 mobs', type: 'kill', target: 5, xpReward: 75, tier: 1, itemReward: { item: 'Iron Sword', count: 1 } },
    { id: 'ore_heart', title: 'A Heart of Ore', icon: 'pickaxe', description: 'Beat the giant that guards a cave', type: 'cave_won', target: 1, xpReward: 100, tier: 1, itemReward: { item: 'Iron Helmet', count: 1 } },
    { id: 'spellcaster', title: 'Spellcaster', icon: 'magic', description: 'Land 10 spells on enemies', type: 'spell_hit', target: 10, xpReward: 40, tier: 1 },

    // Intermediate quests
    hunt({ id: 'zombie_slayer', icon: 'zombie', mobType: 'zombie', target: 10, xpReward: 120, tier: 2 }),
    hunt({ id: 'spider_hunter', icon: 'spider', mobType: 'spider', target: 8, xpReward: 100, tier: 2 }),
    { id: 'pilgrim', title: 'Pilgrimage', icon: 'compass', description: 'Reach a frontier shrine', type: 'reach_shrine', target: 1, xpReward: 100, tier: 2, itemReward: { item: 'Iron Chestplate', count: 1 } },
    { id: 'collector', title: 'Collector', icon: 'coins', description: 'Open 5 treasure chests', type: 'chest_open', target: 5, xpReward: 80, tier: 2 },
    // Surviving the night siege is a tracked goal, driven by the dawn transition (onNightSurvived). Tier 2 keeps it out
    // of a new game's first three quests, which are the first three tier-1 rows above.
    { id: 'nightwatch', title: 'Nightwatch', icon: 'star', description: 'Survive 3 nights', type: 'survive_nights', target: 3, xpReward: 120, tier: 2 },
    // A targeted hunt for the charred siege husk (the night-siege themed hostile).
    hunt({ id: 'ember_hunter', icon: 'skull', mobType: 'emberhusk', target: 10, xpReward: 130, tier: 2 }),

    // Advanced quests
    { id: 'champion', title: 'Champion', icon: 'trophy', description: 'Defeat 50 mobs', type: 'kill', target: 50, xpReward: 300, tier: 3, itemReward: { item: 'Diamond Sword', count: 1 } },
    { id: 'archmage', title: 'Archmage', icon: 'magic', description: 'Land 100 spells on enemies', type: 'spell_hit', target: 100, xpReward: 250, tier: 3 },
    { id: 'treasure_master', title: 'Treasure Master', icon: 'crown', description: 'Open 20 treasure chests', type: 'chest_open', target: 20, xpReward: 200, tier: 3 },
    hunt({ id: 'undead_destroyer', icon: 'skull', mobType: 'skeleton', target: 25, xpReward: 200, tier: 3 }),
    // The endurance capstone of the survival dimension.
    { id: 'siege_veteran', title: 'Siege Veteran', icon: 'shield', description: 'Survive 7 nights', type: 'survive_nights', target: 7, xpReward: 350, tier: 3 },
    // An elite-hunt goal for the rare 220-HP moss brute (the heavy-tank kill the loot pass rewards richly).
    hunt({ id: 'brute_breaker', icon: 'trophy', mobType: 'moss_brute', target: 5, xpReward: 220, tier: 3 }),
] as const satisfies readonly QuestDef[];
export type QuestId = (typeof ROWS)[number]['id'];
export const QUEST_LIST: readonly QuestDef[] = ROWS;

// Endless end-game BOUNTY: once the authored QUEST_LIST is exhausted, claimQuest falls back to these so the
// goal feed never dries up. Target + reward scale gently with how many bounties you've already done. Pure +
// a unique `bounty_<seq>` id so it never collides with a claimed/active quest. type 'kill' = any mob counts.
export function makeRepeatableQuest(seq: number): QuestDef {
    // `Number.isFinite` and not just `Math.max(0, ...)`: the old sanitiser already handled undefined,
    // NaN, negatives and numeric strings, but Infinity walked straight through it — Math.floor(Infinity)
    // is Infinity and Math.max(0, Infinity) is Infinity — producing `bounty_Infinity` with target and
    // xpReward both Infinity. That is a quest the player can never complete, sitting at the head of a
    // feed whose entire job is to never run out. Found by sweeping the input shapes while proving this
    // function total (repeatable-quest-gates.test.js), which is the property that lets nextQuest drop its
    // dead null-guard.
    const raw = Math.floor(Number(seq) || 0);
    const n = Number.isFinite(raw) ? Math.max(0, raw) : 0;
    return {
        id: `bounty_${n}`,
        title: `Bounty ${n + 1}`,
        icon: 'trophy',
        description: `Defeat ${15 + n * 5} mobs`,
        type: 'kill',
        target: 15 + n * 5,
        xpReward: 150 + n * 50,
        tier: 3,
        repeatable: true,
    };
}
