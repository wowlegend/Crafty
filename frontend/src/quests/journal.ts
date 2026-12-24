// journal.ts: the quest log as it is kept and saved: what a quest in it is, how a saved one is read back, and what is offered next.
import { FEATS, verbsOr } from '../game/feats.ts';
import type { Mark, QuestStats } from '../game/feats.ts';
import { MAX_ACTIVE_QUESTS } from '../game/questClaim.ts';
import { QUEST_LIST, makeRepeatableQuest, type QuestDef } from './list.ts';

/** A quest in the feed: its row, and how far the player is. */
export interface Quest extends QuestDef { readonly progress: number; readonly completed: boolean; readonly claimed: boolean }
/** The Journal as the store mirrors it and a save keeps it. */
export interface Journal { quests: Quest[]; completedQuestIds: string[]; stats: QuestStats; unlockedAchievements: string[] }

const MILESTONES: readonly Mark[] = [
    { id: 'first_step', title: 'First Steps', description: 'Enter the world', icon: 'footprints', auto: true },
    { id: 'first_kill', title: 'Warrior', description: 'Defeat your first mob', icon: 'sword', stat: 'kills', target: 1 },
    { id: 'serial_killer', title: 'Serial Slayer', description: 'Defeat 25 mobs', icon: 'skull', stat: 'kills', target: 25 },
    { id: 'centurion', title: 'Centurion', description: 'Defeat 100 mobs', icon: 'landmark', stat: 'kills', target: 100 },
    { id: 'first_spell', title: 'Apprentice', description: 'Cast your first spell', icon: 'magic', stat: 'spells', target: 1 },
    { id: 'wizard', title: 'Wizard', description: 'Cast 50 spells', icon: 'wizard', stat: 'spells', target: 50 },
    { id: 'first_chest', title: 'Treasure Hunter', description: 'Open your first chest', icon: 'chest-closed', stat: 'chests', target: 1 },
    { id: 'level5', title: 'Rising Star', description: 'Reach Level 5', icon: 'star', stat: 'level', target: 5 },
    { id: 'level10', title: 'Shining Star', description: 'Reach Level 10', icon: 'star', stat: 'level', target: 10 },
    { id: 'miner_ach', title: 'Deep Digger', description: 'Win 3 caves', icon: 'pickaxe', stat: 'caves', target: 3 },
    { id: 'builder_ach', title: 'Master Builder', description: 'Place 200 blocks', icon: 'home', stat: 'blocks_placed', target: 200 },
];
// The feats first: they teach the verbs, and the milestones only count.
export const ACHIEVEMENTS: readonly Mark[] = [...FEATS, ...MILESTONES];

// What a save holds may be broken: each part is put into a shape the log can stand.
export const arrOr = <T,>(v: T[] | null | undefined, fb: T[]): T[] => (Array.isArray(v) ? v : fb);
export const objOr = <T extends object, Else>(v: T | null | undefined, fb: Else): T | Else => (v && typeof v === 'object' && !Array.isArray(v) ? v : fb);
// A number that is missing would be NaN after the next kill, and an achievement counted by it could never come.
export const numOr = (v: unknown, fb = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : fb);
type Saved<T> = { [K in keyof T]?: unknown };
export const statsOr = (v: Saved<QuestStats> | null | undefined): QuestStats => {
  const o: Saved<QuestStats> = objOr(v, {});
  return {
    ...o,
    kills: numOr(o.kills), spells: numOr(o.spells), blocks_placed: numOr(o.blocks_placed),
    blocks_broken: numOr(o.blocks_broken), caves: numOr(o.caves), chests: numOr(o.chests), distance: numOr(o.distance),
    deaths: numOr(o.deaths), level: numOr(o.level, 1),
    kills_by_type: objOr(o.kills_by_type as QuestStats['kills_by_type'], {}),
    verbs: verbsOr(o.verbs), sieges: numOr(o.sieges),
  };
};

// A save keeps a quest's progress; what it asks for comes from list.ts. Otherwise a quest that changed would wait in an old save for something nothing sends.
export const withCurrentAsk = (q: Quest): Quest => {
  const def = q && QUEST_LIST.find((d) => d.id === q.id);
  return def ? { ...q, type: def.type, title: def.title, description: def.description } : q;
};

const offered = (q: QuestDef): Quest => ({ ...q, progress: 0, completed: false, claimed: false });
/** What is offered when one is claimed: the next authored quest neither claimed nor active, else a bounty, numbered by those before it. */
export const nextQuest = (claimedIds: ReadonlySet<string>, active: readonly Quest[]): Quest => {
    const bountyCount = [...claimedIds].filter(id => String(id).startsWith('bounty_')).length
        + active.filter(a => String(a.id).startsWith('bounty_')).length;
    const next = QUEST_LIST.find(q => !claimedIds.has(q.id) && !active.some(a => a.id === q.id))
        || makeRepeatableQuest(bountyCount);
    return offered(next);
};

// A saved feed can come back short, without a quest that is no more (game/saveSchema.ts RETIRED_QUEST_IDS), and a claim refills one place only.
export const fillFeed = (quests: readonly Quest[], completedQuestIds: string[] | undefined): Quest[] => {
    const feed = [...quests];
    const claimed = new Set(arrOr(completedQuestIds, []));
    while (feed.filter((q) => q && !q.claimed).length < MAX_ACTIVE_QUESTS) feed.push(nextQuest(claimed, feed.filter(Boolean)));
    return feed;
};

/** A new world's log: the first three quests, and the achievement every player starts with. */
export const freshQuestState = (): Journal => ({
    quests: QUEST_LIST.filter(q => q.tier === 1).slice(0, 3).map(offered),
    completedQuestIds: [],
    stats: {
        kills: 0, kills_by_type: {}, spells: 0, blocks_placed: 0,
        blocks_broken: 0, caves: 0, chests: 0, distance: 0, deaths: 0, level: 1,
        verbs: verbsOr({}), sieges: 0,
    },
    unlockedAchievements: ['first_step'],
});

/** The quest the objective line shows (ui/hud/Way.tsx): the first not yet claimed. A loaded world's log is the save's own for a moment, whatever
 *  that holds, before the quest log has read it. */
export const leadQuest = (quests: readonly Quest[] | null | undefined): Quest | null => (Array.isArray(quests) ? quests : []).find((q) => q && !q.claimed) || null;
