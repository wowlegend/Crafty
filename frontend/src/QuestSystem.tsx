import { useGameStore } from './store/useGameStore.jsx';
import { subscribeMobKill } from './game/mobKillBus.ts';
import { EVENTS, emit, on } from './game/eventBus.ts';
import { FEATS, verbsOr, withVerb, progressOf } from './game/feats.ts';
import { questMatches } from './game/questMatch.ts';
import { killXP } from './game/killReward.ts';
import { MOB_TYPES } from './game/mobTypes.ts';
import { GameMethods } from './GameMethods.ts';
import { useState, useEffect, useRef, useCallback } from 'react';
import { isCaptureMode } from './devtest/captureMode.ts';
import { isWorldFrozenNow } from './game/worldClock.ts';
import { useActiveInput } from './input/useActiveInput.ts';
import { tIn } from './i18n/i18n.ts';
import { questTitle, questDescription, questTitleVar } from './game/questText.ts';
import { rewardParts } from './game/rewardNotice.ts';
import { LOOT_TABLES, CHEST_LOOT, creatureLoot, type ChestLoot, type MobLoot } from './data/lootTables.ts';
import { zoneTier } from './world/zoneTier.ts';
import { FIRST_CHEST } from './world/hubLayout.ts';
import { outpostDistance } from './world/homeAnchor.ts';
import { nearestLandmark, nearestShrine } from './world/shrines.ts';
import { loreFor, themedDescription } from './game/questLore.ts';
import { leadsWorld } from './net/role.ts';
import { getItemRarity } from './data/items.ts';
import { tierLootChance } from './game/lootTier.ts';
import { questRewards } from './game/questRewards.ts';
import { reduceClaim, MAX_ACTIVE_QUESTS } from './game/questClaim.ts';
import { resolveChestHeights } from './game/captureRest.ts';
import { CHEST_CAP, countNearChests, retireFarChests } from './game/chestBoard.ts';
import { toNotification, admits, hushed, waits, WAIT_MS, joined, joins, lifeOf } from './ui/notifications.ts';
import { simStream } from './game/simRandom.ts';
import type { IconName } from './ui/primitives/Icon.tsx';
import type { ItemName } from './data/items.ts';
import type { Mark, QuestStats } from './game/feats.ts';
import type { QuestType } from './game/questMatch.ts';
import type { AddNotification, GameState, NoticeKind, NoticeOptions } from './store/gameState.ts';
import type { DamageSource } from './GameMethods.ts';
import type { Triple } from './types/place.ts';
import type { Line, Vars } from './i18n/i18n.ts';

/** A quest as it is authored. A hunt names the creature it kills. */
interface QuestDef {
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
/** A quest in the feed: its row, who asks for it, and how far the player is. */
export interface Quest extends QuestDef { readonly giver?: string; readonly lore?: string; readonly progress: number; readonly completed: boolean; readonly claimed: boolean }
/** The Journal as the store mirrors it and a save keeps it. */
export interface Journal { quests: Quest[]; completedQuestIds: string[]; stats: QuestStats; unlockedAchievements: string[] }
type Chest = GameState['treasureChestsList'][number];
type Notice = ReturnType<typeof toNotification> & { id: number; timestamp: number };

const LOOT = simStream('loot');
const CHEST_PLACE = simStream('chest-place');

// Quest & Progression System: Quests, Loot Drops, Treasure Chests, Achievements
// Loot DATA (LOOT_TABLES + CHEST_LOOT) lives in src/data/lootTables.js (pure module).
// Re-exported here so existing importers of these names from QuestSystem keep working.
export { LOOT_TABLES, CHEST_LOOT };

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
    { id: 'miner', title: 'Miner', icon: 'pickaxe', description: 'Break 30 blocks', type: 'block_break', target: 30, xpReward: 60, tier: 1, itemReward: { item: 'Iron Helmet', count: 1 } },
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
    { id: 'miner_ach', title: 'Deep Digger', description: 'Break 100 blocks', icon: 'pickaxe', stat: 'blocks_broken', target: 100 },
    { id: 'builder_ach', title: 'Master Builder', description: 'Place 200 blocks', icon: 'home', stat: 'blocks_placed', target: 200 },
];
// The feats first: they teach the verbs, and the milestones only count.
const ACHIEVEMENTS: readonly Mark[] = [...FEATS, ...MILESTONES];

// save-data shape guards: persisted questState comes from localStorage and may be corrupt / tampered /
// version-mismatched; coerce to safe shapes so a bad save can't crash the quest system on load (new Set(5) throws).
const _arrOr = <T,>(v: T[] | null | undefined, fb: T[]): T[] => (Array.isArray(v) ? v : fb);
const _objOr = <T extends object, Else>(v: T | null | undefined, fb: Else): T | Else => (v && typeof v === 'object' && !Array.isArray(v) ? v : fb);
// _objOr shape-checks the CONTAINER; these guards then trusted every field inside it. A save whose stats
// object is missing a key yields `undefined + 1` = NaN on the next increment, and `NaN >= target` is false
// for every threshold -- so Warrior, Serial Slayer and Centurion become permanently unreachable with no
// error at all, while the achievements panel renders the string "NaN". Coerce the FIELDS, not just the box.
export const _numOr = (v: unknown, fb = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : fb);
type Saved<T> = { [K in keyof T]?: unknown };
export const _statsOr = (v: Saved<QuestStats> | null | undefined): QuestStats => {
  const o: Saved<QuestStats> = _objOr(v, {});
  return {
    ...o,
    kills: _numOr(o.kills), spells: _numOr(o.spells), blocks_placed: _numOr(o.blocks_placed),
    blocks_broken: _numOr(o.blocks_broken), chests: _numOr(o.chests), distance: _numOr(o.distance),
    deaths: _numOr(o.deaths), level: _numOr(o.level, 1),
    kills_by_type: _objOr(o.kills_by_type as QuestStats['kills_by_type'], {}),
    verbs: verbsOr(o.verbs), sieges: _numOr(o.sieges),
  };
};

// A save keeps a quest's progress; what the quest asks for, and its English title, come from this file. Otherwise a quest retyped here would
// sit in an old save waiting for an event nothing sends any more, under text that describes the old ask.
const withCurrentAsk = (q: Quest): Quest => {
  const def = q && QUEST_LIST.find((d) => d.id === q.id);
  return def ? { ...q, type: def.type, title: def.title, description: themedDescription(def) } : q;
};

// The quest offered when one is claimed: the next authored quest neither claimed nor active, else an endless scaling
// BOUNTY, so the goal feed never dries up (seq = bounties already claimed or active, which keeps each id unique). The
// lore and theming belong to this component, so it lives here and not in the pure reducer (game/questClaim.js), which
// only decides IF there is room for one. No null guard after the `||`: makeRepeatableQuest returns an object literal
// unconditionally, so the fallback is TOTAL (asserted in repeatable-quest-gates).
const nextQuest = (claimedIds: ReadonlySet<string>, active: readonly Quest[]): Quest => {
    const bountyCount = [...claimedIds].filter(id => String(id).startsWith('bounty_')).length
        + active.filter(a => String(a.id).startsWith('bounty_')).length;
    const next = QUEST_LIST.find(q => !claimedIds.has(q.id) && !active.some(a => a.id === q.id))
        || makeRepeatableQuest(bountyCount);
    return {
        ...next,
        description: themedDescription(next),
        ...(loreFor(next.id) || {}),
        progress: 0,
        completed: false,
        claimed: false,
    };
};

// A saved feed can come back short: a save's active entry for a retired quest is held out of it
// (game/saveSchema.js RETIRED_QUEST_IDS). A claim only ever refills one slot, so a short feed would stay short; it is
// topped up to MAX_ACTIVE_QUESTS on load, the way a claim refills.
const fillFeed = (quests: readonly Quest[], completedQuestIds: string[] | undefined): Quest[] => {
    const feed = [...quests];
    const claimed = new Set(_arrOr(completedQuestIds, []));
    while (feed.filter((q) => q && !q.claimed).length < MAX_ACTIVE_QUESTS) feed.push(nextQuest(claimed, feed.filter(Boolean)));
    return feed;
};

// A fresh quest log, as a new world starts it: the first three tier-1 quests, no claims, zero counters and the
// achievement every player starts with. New objects on every call, since the hook's state replaces them by reference.
// M-NARRATIVE.2: each quest is enriched with the frontier lore/giver and a themed description (story flavor over the
// generic chore). type/target/xpReward stay untouched (the {...q} spread), so every driver and the claim flow are
// unchanged; loreFor returns {} for non-chain quests (spreads nothing).
const freshQuestState = (): Journal => ({
    quests: QUEST_LIST.filter(q => q.tier === 1).slice(0, 3).map(q => ({
        ...q,
        description: themedDescription(q),
        ...(loreFor(q.id) || {}),
        progress: 0,
        completed: false,
        claimed: false,
    })),
    completedQuestIds: [],
    stats: {
        kills: 0, kills_by_type: {}, spells: 0, blocks_placed: 0,
        blocks_broken: 0, chests: 0, distance: 0, deaths: 0, level: 1,
        verbs: verbsOr({}), sieges: 0,
    },
    unlockedAchievements: ['first_step'],
});

export const useQuestSystem = () => {
    // S2a: seed the persistable working state from the store's questState mirror
    // (set by loadWorldData) when present, else the fresh-game defaults.
    const [quests, setQuests] = useState(() => {
        const saved = useGameStore.getState().questState;
        if (saved && Array.isArray(saved.quests)) return fillFeed(saved.quests.map(withCurrentAsk), saved.completedQuestIds);
        return freshQuestState().quests;
    });

    const [completedQuestIds, setCompletedQuestIds] = useState(() => new Set(_arrOr(useGameStore.getState().questState?.completedQuestIds, [])));
    const [stats, setStats] = useState(() => _statsOr(useGameStore.getState().questState?.stats));
    // The LIVE mirror of `stats`. applyStats reads and writes it, so a batch of kills accumulates
    // correctly without any state updater doing work a re-render would have to repeat.
    const statsRef = useRef(stats);
    const [unlockedAchievements, setUnlockedAchievements] = useState(() => new Set(_arrOr(useGameStore.getState().questState?.unlockedAchievements, ['first_step'])));
    // The LIVE mirror of the set above. Seeded from the same value, written in the same breath as every
    // setUnlockedAchievements, and read by checkAchievements. Even with the side effects moved out of the
    // updaters, a BATCH of kills calls applyStats N times before any re-render, so the render closure is
    // still stale for calls 2..N. The ref is what makes call 2 see call 1's unlock.
    const unlockedRef = useRef(unlockedAchievements);
    const [notifications, setNotifications] = useState<Notice[]>([]);
    const shown = useRef<Notice[]>([]); // the same list, read by the next notice before React has drawn this one
    const leaving = useRef(new Map<number, ReturnType<typeof setTimeout>>()); // id -> the timer that takes it down
    const notifId = useRef(0);
    // The live quests and claims, as statsRef is the live stats: written before the state, and read by whatever changes them.
    // Quests finish in pairs, and a kill can land between React's commit and the claim it makes; a change worked out from
    // the last render would undo the other.
    const questsRef = useRef(quests);
    const completedRef = useRef(completedQuestIds);
    const commitQuests = useCallback((next: Quest[], claimed = completedRef.current) => {
        questsRef.current = next;
        completedRef.current = claimed;
        setQuests(next);
        setCompletedQuestIds(claimed);
    }, []);

    // S2a — MIRROR (hook -> store, one-way): keep a JSON-safe snapshot of the
    // persistable state in the store so buildSaveData can serialize it. Sets are
    // flattened to arrays here. This effect ONLY writes questState; it does not
    // read worldLoadedAt, so it cannot fight the re-seed below (no feedback loop).
    useEffect(() => {
        useGameStore.getState().setQuestState({
            quests,
            completedQuestIds: [...completedQuestIds],
            stats,
            unlockedAchievements: [...unlockedAchievements],
        });
    }, [quests, completedQuestIds, stats, unlockedAchievements]);

    // S2a — RE-SEED ON LOAD (store -> hook): when loadWorldData bumps the world-load
    // tick, re-seed the local working state from the loaded snapshot. Gated by a
    // mount guard so the initial render (already seeded via the useState initializers)
    // doesn't clobber state. This effect watches ONLY worldLoadedAt; the mirror
    // watches the state values -> the two never feed each other. A world whose save holds no log is a fresh log, the
    // defaults as the initializers seed them: the load makes the store's log null for a new world's save (null) and for
    // one from before the log (no key) alike.
    const worldLoadedAt = useGameStore((s) => s.worldLoadedAt);
    const didMountQuest = useRef(false);
    useEffect(() => {
        if (!didMountQuest.current) { didMountQuest.current = true; return; }
        const qs = useGameStore.getState().questState || freshQuestState();
        commitQuests(Array.isArray(qs.quests) ? fillFeed(qs.quests.map(withCurrentAsk), qs.completedQuestIds) : questsRef.current, new Set(_arrOr(qs.completedQuestIds, [])));
        if (_objOr(qs.stats, null)) {
            const restoredStats = _statsOr(qs.stats);
            statsRef.current = restoredStats; // or a load would keep counting from the pre-load totals
            setStats(restoredStats);
        }
        const restored = new Set(_arrOr(qs.unlockedAchievements, ['first_step']));
        unlockedRef.current = restored; // the ref is the live read — a restore that skipped it would
        // re-fire every already-earned achievement's toast on the first kill after loading a save.
        setUnlockedAchievements(restored);
    }, [worldLoadedAt, commitQuests]);

    // The one notification channel (ui/notifications.js): a dictionary key or a plain string; a key is dropped when the
    // same one showed inside one toast's life.
    const recentNotifications = useRef(new Map<string, number>());
    // What waits its turn. The stack is drawn in play alone (HUD.jsx), so a notice raised before play's first moment, at the
    // title or over the waking world, waits for it: it lived its four seconds unseen, and what a load owes is said once. So does
    // what a new player's first fight holds back.
    const waiting = useRef<Parameters<AddNotification>[]>([]);
    const begun = useRef(false);
    const addNotification: AddNotification = useCallback((message: string, type: NoticeKind = 'info', opts: NoticeOptions = {}) => {
        const n = toNotification(message, type, opts);
        const { coach, atTitle, gameStarted } = useGameStore.getState();
        if (hushed(n, coach)) return;
        if (waits(n, coach) || (!begun.current && (atTitle || gameStarted))) { waiting.current.push([message, type, opts]); return; }
        const now = Date.now();
        if (!admits(recentNotifications.current, n.dedupe, now)) return;
        if (n.dedupe != null) recentNotifications.current.set(n.dedupe, now);
        const twin = joins(shown.current, n);
        const id = twin ? twin.id : notifId.current++;
        const next = twin ? shown.current.map((x) => (x === twin ? joined(x, n) : x)) : [...shown.current, { id, ...n, timestamp: now }];
        const show = (list: Notice[]) => { shown.current = list; setNotifications(list); };
        show(next);
        clearTimeout(leaving.current.get(id));
        leaving.current.set(id, setTimeout(() => {
            leaving.current.delete(id);
            show(shown.current.filter((x) => x.id !== id));
        }, lifeOf(n)));
    }, []);
    useEffect(() => { const timers = leaving.current; return () => timers.forEach(clearTimeout); }, []);
    const active = useActiveInput();
    const inPlay = useGameStore((s) => s.isSpawnChunkLoaded) && active;
    const coached = useGameStore((s) => !!s.coach || s.showCrates);
    useEffect(() => {
        if (inPlay) begun.current = true;
        // Only in play: a panel hides the lines, and one told behind it is gone.
        if (!inPlay || coached) return undefined;
        // One after another: together they would share the one four seconds.
        const next = () => { const said = waiting.current.shift(); if (said) addNotification(...said); return !!said; };
        if (!next()) return undefined;
        const id = setInterval(() => { if (!next()) clearInterval(id); }, WAIT_MS);
        return () => clearInterval(id);
    }, [inPlay, coached, addNotification]);

    // Check and unlock achievements.
    //
    // THE GUARD READS A REF, not the render closure. checkAchievements is called from INSIDE a setStats
    // updater, and React 19 batches: a cleave, a chain-lightning arc or an element zone kills several mobs
    // in one synchronous task, so N updaters run before any re-render. Every one of them saw the SAME
    // pre-update Set captured at the last render, so `first_kill` fired on updater 1 and fired again on
    // updater 2 -- two toasts and two fanfares for one achievement, and the same at the 25 and 100
    // thresholds. setUnlockedAchievements is functional so the Set itself stayed correct; what doubled was
    // everything the player actually perceives. The ref is written in the same breath as the state, so the
    // second updater in a batch sees the first one's unlock.
    const checkAchievements = useCallback((currentStats: QuestStats) => {
        ACHIEVEMENTS.forEach(ach => {
            if (unlockedRef.current.has(ach.id)) return;
            if (ach.auto || ach.target === undefined) return; // Already unlocked on init

            if (progressOf(currentStats, ach) >= ach.target) {
                unlockedRef.current = new Set([...unlockedRef.current, ach.id]); // claim it BEFORE the side effects
                setUnlockedAchievements(prev => new Set([...prev, ach.id]));
                addNotification('notice.achievementUnlocked', 'achievement', { vars: { title: { key: `feat.${ach.id}`, or: ach.title } }, each: true });
                emit(EVENTS.reward);
            }
        });
    }, [addNotification]); // no unlockedAchievements dep: the ref is the live read, and depending on
    // the state would re-create this callback on every unlock without fixing the batching at all.

    // Update quest progress
    const updateQuestProgress = useCallback((type: QuestType, amount = 1, extra: { mobType?: string } = {}) => {
        commitQuests(questsRef.current.map(quest => {
            if (quest.completed || quest.claimed) return quest;

            // B6a/B6b: the ONE matcher lives in the pure, unit-tested game/questMatch.js. The inline version
            // here (a) advanced a generic 'kill' quest on BOTH the 'kill' AND 'kill_type' dispatch onMobKill
            // fires for one death (every "Defeat N mobs" quest completed at half cost), and (b) matched a
            // kill_type quest for ANY mob, never comparing quest.mobType (every hunt advanced on any kill).
            if (!questMatches(quest, type, extra)) return quest;

            const newProgress = Math.min(quest.progress + amount, quest.target);
            const nowComplete = newProgress >= quest.target;

            if (nowComplete && !quest.completed) {
                addNotification('notice.questComplete', 'quest', { vars: { title: questTitleVar(quest) }, each: true });
                emit(EVENTS.reward);
            }

            return { ...quest, progress: newProgress, completed: nowComplete };
        }));
    }, [addNotification, commitQuests]);

    // S8c: the Pilgrimage quest. A shrine is reached within ~10 blocks of it, and the world records it
    // (the store's reachedShrines, saved with the world, keyed by chunk); the HUD ObjectiveTracker turns from "reach the
    // frontier shrine" to "shatter the Blight Heart" once one is. The quest is CREDITED FROM THAT RECORD, every poll,
    // whenever it is in the feed: a shrine reached before Pilgrimage is offered counts when it is, so a reach made while the
    // quest was not active is never lost, and a saved record cannot make that loss permanent. In a friend's world the record
    // is theirs, so a shrine counts there when this player stands at it.
    // Capture-suppressed; ~3s poll with transient store reads -> Game-Loop-Isolation. Gives the outward journey a
    // concrete GOAL (replaces the dead Travel-500 explorer quest, which had no driver).
    useEffect(() => {
        const interval = setInterval(() => {
            // INSIDE the callback: this effect's deps are [] and the harness flips the capture flag AFTER
            // mount, so a guard on the setup path is provably false every time and suppresses nothing.
            if (isCaptureMode() || isWorldFrozenNow()) return;
            const store = useGameStore.getState();
            const playerPos = store.playerPosition;
            if (!playerPos) return;
            const s = nearestShrine(playerPos.x, playerPos.z, 1);
            const there = !!s && Math.hypot(playerPos.x - s.worldX, playerPos.z - s.worldZ) <= 10;
            if (there) store.reachShrine(`${s.cx}_${s.cz}`);
            const reached = leadsWorld() ? useGameStore.getState().reachedShrines.length : Number(there);
            const q = questsRef.current.find((x) => x.type === 'reach_shrine' && !x.completed && !x.claimed);
            if (q && Math.min(reached, q.target) > q.progress) updateQuestProgress('reach_shrine', Math.min(reached, q.target) - q.progress);
        }, 3000);
        return () => clearInterval(interval);
    }, [updateQuestProgress]);

    // Claim quest reward and add the next quest.
    const claimQuest = useCallback((questId: string) => {
        // Reduce PURELY from the live (ref) state — never from a stale closure, never from inside an updater.
        const next = reduceClaim(
            { quests: questsRef.current, completedQuestIds: completedRef.current },
            questId,
            nextQuest,
        );
        // Not claimable (already claimed / not complete) -> a true no-op. This is what makes a repeated
        // dispatch of the same id provably unable to double-pay.
        if (!next.claimed) return;

        commitQuests(next.quests, next.completedQuestIds);

        // B4: grant the FULL reward bundle (xp + coins + optional item). Paid from the PURE reduction's
        // `claimed`, so batching can never swallow it.
        const r = questRewards(next.claimed);
        const store = useGameStore.getState();
        if (r.xp > 0) store.grantXP(r.xp, 'Quest Reward');
        if (r.coins > 0 && store.addCoins) store.addCoins(r.coins);
        if (r.item && store.addToInventory) store.addToInventory(r.item.item, r.item.count);
        const parts = rewardParts(r.xp, r.coins, r.item ? [r.item] : []);
        if (parts.length) addNotification('notice.questReward', 'reward', { vars: { parts }, each: true });
    }, [addNotification, commitQuests]);

    // Quests claim themselves on completion (the HUD lane, DECISIONS 2026-10-29 item 96): there is no claim key or button
    // any more. claimQuest reduces from the live refs and reduceClaim is still the only payer, so two quests completing
    // in one tick each pay once, and a quest already claimed is a no-op.
    useEffect(() => {
        for (const q of quests) if (q.completed && !q.claimed) claimQuest(q.id);
    }, [quests, claimQuest]);

    /**
     * Apply a stat delta, then check achievements ONCE.
     *
     * checkAchievements used to be called from INSIDE the setStats updater, and React dev-mode
     * DOUBLE-INVOKES updaters to surface impurity -- which is exactly what a toast and a fanfare inside
     * one are. Measured: a single kill produced TWO fanfares. Batching made it worse, not different: a
     * cleave, a chain arc or a zone tick runs N updaters before any re-render, and every one of them read
     * the same pre-update Set from the render closure, so the same achievement announced itself once per
     * victim. The set itself stayed correct because setUnlockedAchievements is functional; what doubled
     * was everything the player perceives, which is why nothing downstream noticed.
     *
     * So the updater is pure now -- it returns a value and does nothing else -- and the effects run here,
     * against a REF that is written in the same breath. The ref is also what makes the batch case correct:
     * updater 2 of a cleave sees updater 1's unlock.
     */
    const applyStats = useCallback((mutate: (stats: QuestStats) => QuestStats) => {
        const next = mutate(statsRef.current);
        statsRef.current = next;
        setStats(next);
        checkAchievements(next);
    }, [checkAchievements]);

    // Record mob kill and generate loot
    const onMobKill = useCallback((mobType: string, position: Triple, source: DamageSource) => {
        // S2-B3-M1: quest/achievement kill credit = YOUR kills only (ally kills bank nothing)
        if (source !== 'player') return;
        // A kill worth no XP (a Settler) is not quarry: it counts toward no kill quest and no kill achievement either.
        if (killXP(mobType) > 0) {
            applyStats(prev => ({
                ...prev,
                kills: prev.kills + 1,
                kills_by_type: { ...prev.kills_by_type, [mobType]: (prev.kills_by_type[mobType] || 0) + 1 },
            }));
            updateQuestProgress('kill');
            updateQuestProgress('kill_type', 1, { mobType });
        }

        // Generate loot drops
        const lootTable = LOOT_TABLES[mobType] ?? (MOB_TYPES[mobType]?.creature ? creatureLoot(MOB_TYPES[mobType].xp) : []);
        const drops: MobLoot[] = [];
        // S7 reward: far from spawn = rarer drops. The kill-position zone tier boosts non-common rows
        // (common staples unchanged); tier 0 near spawn is identical to the legacy roll (no regression).
        const killTier = zoneTier(position?.[0] ?? 0, position?.[2] ?? 0); // the bus carries [x, y, z] (game/mobKillBus.js), not {x, z}
        lootTable.forEach(loot => {
            const chance = tierLootChance(loot.chance, getItemRarity(loot.item), killTier);
            if (LOOT() < chance) {
                drops.push(loot);
                if (GameMethods.spawnLootDrop) {
                    GameMethods.spawnLootDrop(loot.item, loot.xp || 5, position);
                }
            }
        });

        if (drops.length > 0 && !useGameStore.getState().riftPowers) { // the Rift tells a whole wave's at once
            addNotification('notice.mobDropped', 'loot', { vars: { items: drops.map(d => d.item) }, each: true });
        }
    }, [updateQuestProgress, applyStats, addNotification]);

    // Record spell cast. Casting pays no quest progress: the spell quests count spells that land on an enemy.
    const onSpellCast = useCallback(() => {
        applyStats(prev => ({ ...prev, spells: prev.spells + 1 }));
    }, [applyStats]);

    const onSpellHit = useCallback(() => {
        updateQuestProgress('spell_hit');
    }, [updateQuestProgress]);

    // Record block place
    const onBlockPlace = useCallback(() => {
        applyStats(prev => ({ ...prev, blocks_placed: prev.blocks_placed + 1 }));
    }, [applyStats]);

    // Record block break
    const onBlockBreak = useCallback(() => {
        applyStats(prev => ({ ...prev, blocks_broken: prev.blocks_broken + 1 }));
        updateQuestProgress('block_break');
    }, [updateQuestProgress, applyStats]);

    // Record chest open
    const onChestOpen = useCallback(() => {
        applyStats(prev => ({ ...prev, chests: prev.chests + 1 }));
        updateQuestProgress('chest_open');
    }, [updateQuestProgress, applyStats]);

    // Record death
    const onDeath = useCallback(() => {
        applyStats(prev => ({ ...prev, deaths: prev.deaths + 1 }));
    }, [applyStats]);

    // A verb went out (the dodge, a heavy, the Aspects) or a siege broke: the feats count them.
    useEffect(() => on(EVENTS.verbUsed, (verb) => applyStats((prev) => withVerb(prev, verb))), [applyStats]);
    useEffect(() => on(EVENTS.siegeBroken, () => applyStats((prev) => ({ ...prev, sieges: _numOr(prev.sieges) + 1 }))), [applyStats]);

    // Record a survived night (fired once per dawn from useSurvivalMode, gated on the dawn reward
    // actually granting -> exactly once per genuinely-survived night). Drives the survive_nights quests.
    const onNightSurvived = useCallback(() => {
        updateQuestProgress('survive_nights');
    }, [updateQuestProgress]);

    // Track player level
    const updateLevel = useCallback((level: number) => {
        applyStats(prev => ({ ...prev, level }));
    }, [applyStats]);

    // Expose globally for other systems to call
    useEffect(() => {
        useGameStore.setState({ onSpellCast: onSpellCast });
        useGameStore.setState({ onSpellHit: onSpellHit });
        useGameStore.setState({ onBlockPlace: onBlockPlace });
        useGameStore.setState({ onBlockBreak: onBlockBreak });
        useGameStore.setState({ onChestOpen: onChestOpen });
        useGameStore.setState({ onPlayerDeath: onDeath });
        useGameStore.setState({ onNightSurvived: onNightSurvived });
        useGameStore.setState({ addNotification: addNotification });
        // The boot's load ran before this channel existed (game/worldBoot.js bootWorld holds its notices).
        const held = useGameStore.getState()._bootNotices;
        if (held && held.length) {
            useGameStore.setState({ _bootNotices: [] });
            for (const args of held) addNotification(...args);
        }
        // B6c: `updateLevel` was returned from this hook and published NOWHERE, so nothing ever called it.
        // `stats.level` therefore never moved off 1, and the two level achievements ('Rising Star' at 5,
        // 'Shining Star' at 10) could never unlock — 2 of the 12 were dead on arrival. Every sibling event
        // above is published here for its emitter to call; this one was simply left out of the list.
        useGameStore.setState({ onLevelChanged: updateLevel });
    }, [onSpellCast, onSpellHit, onBlockPlace, onBlockBreak, onChestOpen, onDeath, onNightSurvived, addNotification, updateLevel]);

    // S2-B1-M3.5: mob kills now flow through the fan-out bus (was a single store.onMobKill slot a 2nd
    // consumer like the meter accrual would have clobbered). Quests subscribe; the kill-path emits. Unsub on unmount.
    useEffect(() => subscribeMobKill(onMobKill), [onMobKill]);

    return {
        quests, stats, achievements: ACHIEVEMENTS,
        unlockedAchievements, notifications, claimQuest, updateLevel,
    };
};

/** The quest the objective line shows (ui/hud/Way.jsx): the first not yet claimed. */
export const leadQuest = (quests: readonly Quest[] | null | undefined): Quest | null => (quests || []).find((q) => !q.claimed) || null;

export const useTreasureChests = () => {
    const addNotification = useGameStore(state => state.addNotification);
    const [chests, setChests] = useState<Chest[]>([]);
    const [openedChestIds, setOpenedChestIds] = useState(new Set<number>());
    const chestId = useRef(0);
    // live mirrors so the mount-once spawner interval reads current counts without resetting its cadence (#41)
    const chestsRef = useRef(chests); chestsRef.current = chests;
    const openedRef = useRef(openedChestIds); openedRef.current = openedChestIds;

    // Generate chest near player periodically
    useEffect(() => {
        // Dev capture mode: suppress quest-chest spawning entirely. Chests spawn at a
        // RANDOM angle/distance RELATIVE to the live player entity, and the player
        // drifts during the capture settle window, so even a seeded position yields a
        // run-varying Compass distance label + 3D chest screen-position. Zero chests =
        // deterministic frame. No-op in normal gameplay.
        const interval = setInterval(() => {
            // INSIDE the callback. Deps are [] and the harness flips the capture flag AFTER mount, so a
            // guard on the setup path is provably false every time and suppressed nothing.
            if (isCaptureMode() || isWorldFrozenNow()) return;
            const playerPos = useGameStore.getState().playerPosition;
            if (!playerPos) return;

            // Max CHEST_CAP chests at a time IN REACH: one the player walked away from does not hold a slot (game/chestBoard.js)
            if (countNearChests(chestsRef.current, openedRef.current, playerPos) >= CHEST_CAP) return;

            // Random position 20-60 blocks from player.
            const angle = CHEST_PLACE() * Math.PI * 2;
            const dist = 20 + CHEST_PLACE() * 40;
            const x = playerPos.x + Math.cos(angle) * dist;
            const z = playerPos.z + Math.sin(angle) * dist;
            if (outpostDistance(x, z) < 2.5) return; // none in a house or on the square: the next comes in its turn

            // Get ground height securely
            let y = 15;
            let resolved = false;
            const getLevel = useGameStore.getState().getMobGroundLevel;
            if (getLevel) {
                const h = getLevel(x, z);
                if (typeof h === 'number' && !isNaN(h)) {
                    y = h + 1;
                    resolved = true;
                }
            }

            const newChest: Chest = {
                id: chestId.current++,
                position: [x, y, z],
                opened: false,
                resolved,
            };

            setChests(prev => [...prev, newChest]);
        }, 30000); // New chest every 30 seconds

        return () => clearInterval(interval);
    }, []); // mount-once: the 30s cadence must NOT reset on every chest spawn/open (live counts via refs above)

    // Spawn initial chest near player
    useEffect(() => {
        // Dev capture mode: suppress the initial chest too (see periodic spawner above) —
        // its screen position / Compass distance is non-deterministic against the drifting
        // player. No-op in normal gameplay.
        if (isCaptureMode()) return;
        const playerPos = useGameStore.getState().playerPosition;
        if (playerPos && chests.length === 0) {
            const angle = CHEST_PLACE() * Math.PI * 2;
            const home = Math.hypot(playerPos.x, playerPos.z) < 25; // in the village it lies by the road, not in a wall
            const x = home ? FIRST_CHEST.x : playerPos.x + Math.cos(angle) * 15;
            const z = home ? FIRST_CHEST.z : playerPos.z + Math.sin(angle) * 15;

            let y = 15;
            let resolved = false;
            const getLevel = useGameStore.getState().getMobGroundLevel;
            if (getLevel) {
                const h = getLevel(x, z);
                if (typeof h === 'number' && !isNaN(h)) {
                    y = h + 1;
                    resolved = true;
                }
            }

            setChests([{ id: chestId.current++, position: [x, y, z], opened: false, resolved }]);
        }
        // DEPS ARE [] AND THAT IS THE WHOLE FIX. They used to be [chests.length], which reads as "spawn one
        // at the start" and actually means "there shall always be at least one chest" — re-evaluated on
        // every transition to zero. The board hits zero by design (opening a chest schedules its removal
        // 5s later), so the loop was: open, loot, wait five seconds, a fresh chest appears 15 units away,
        // repeat. An unbounded loot and XP farm needing no movement and no combat.
        //
        // A once-ref was tried alongside this and REMOVED as inert: with [] deps nothing can re-fire the
        // effect, so no mutation could redden the ref, and a line no mutation can redden is a decoration.
        // A retry-until-playerPosition-arrives variant was also tried and abandoned — [chests.length] does
        // not re-fire on 0 -> 0, and subscribing to playerPosition would re-render this hook every frame,
        // violating Game-Loop-Isolation. The store seeds playerPosition to a truthy default, so the
        // late-position case cannot arise. Topping the board up afterwards is the 30s spawner's job,
        // which enforces its own 5-cap.
    }, []);

    // S8c-bis: a guaranteed reward chest at each landmark, shrine or arch -- the deferred S8 destination payoff.
    // Lives HERE (the hook that owns setChests) so no cross-hook bridge is needed. Deterministic +
    // once-per-shrine + capture-guarded (shrines can sit near origin, so the guard keeps chests out of the deterministic
    // baselines). ONCE PER SHRINE, PER WORLD: opening its chest records the shrine as rewarded in the store (saved with the
    // world), and a rewarded shrine spawns none again; the ref is the board's own record that a chest for the shrine is
    // on it, which dies with the board. A chest left shut is owed after a reload, and comes back once.
    // Game-Loop-Isolation: setInterval + transient getState reads, not a useFrame subscription.
    const shrineChestsSpawned = useRef(new Set<string>());
    useEffect(() => {
        const interval = setInterval(() => {
            // INSIDE the callback — same reason as the two sibling pollers above.
            if (isCaptureMode() || isWorldFrozenNow()) return;
            const playerPos = useGameStore.getState().playerPosition;
            if (!playerPos) return;
            const s = nearestLandmark(playerPos.x, playerPos.z);
            if (!s) return;
            if (Math.hypot(playerPos.x - s.worldX, playerPos.z - s.worldZ) > 12) return;
            const key = `${s.cx}_${s.cz}`;
            if (shrineChestsSpawned.current.has(key) || useGameStore.getState().rewardedShrines.includes(key)) return;
            shrineChestsSpawned.current.add(key);

            let y = 15;
            let resolved = false;
            const getLevel = useGameStore.getState().getMobGroundLevel;
            if (getLevel) {
                const h = getLevel(s.worldX, s.worldZ);
                if (typeof h === 'number' && !isNaN(h)) { y = h + 1; resolved = true; }
            }
            // EXEMPT from the periodic spawner's 5-cap: a guaranteed, once-per-shrine reward.
            setChests(prev => [...prev, { id: chestId.current++, position: [s.worldX, y, s.worldZ], opened: false, resolved, shrine: true, shrineKey: key }]);
        }, 3000);
        return () => clearInterval(interval);
    }, []);

    // Check if player is near a chest (Strict 3D Proximity)
    const checkChestProximity = useCallback(() => {
        const playerPos = useGameStore.getState().playerPosition;
        if (!playerPos) return null;

        for (const chest of chests) {
            if (openedChestIds.has(chest.id)) continue;

            const dx = playerPos.x - chest.position[0];
            const dy = playerPos.y - chest.position[1];
            const dz = playerPos.z - chest.position[2];
            const dist3D = Math.sqrt(dx * dx + dy * dy + dz * dz);

            if (dist3D < 4.5) {
                return chest;
            }
        }
        return null;
    }, [chests, openedChestIds]);

    // Open a chest
    const openChest = useCallback((chestIdToOpen: number) => {
        setOpenedChestIds(prev => new Set([...prev, chestIdToOpen]));

        const chest = chests.find(c => c.id === chestIdToOpen);
        const position: Triple = chest ? chest.position : [0, 15, 0];

        // Generate random loot
        const loot: ChestLoot[] = [];
        CHEST_LOOT.forEach(item => {
            if (LOOT() < item.chance) {
                loot.push(item);
            }
        });

        // Always give at least 1 item
        if (loot.length === 0) {
            loot.push(CHEST_LOOT[0]); // Health potion fallback
        }

        // S8c-bis: shrine chests pay MORE on the frontier -- (1 + zoneTier) extra guaranteed rolls biased
        // to the rarer half of CHEST_LOOT. zoneTier already caps at MAX_TIER, so far shrines reward more
        // (matching the S7 lootTier risk/reward philosophy). Non-shrine chests are unchanged.
        if (chest && chest.shrine) {
            const tier = zoneTier(chest.position[0], chest.position[2]);
            const pool = CHEST_LOOT.slice(Math.floor(CHEST_LOOT.length / 2));
            for (let i = 0; i < 1 + tier; i++) {
                loot.push(pool[Math.floor(LOOT() * pool.length)] || CHEST_LOOT[0]);
            }
        }

        // Every chest item pays the same pickup XP. An XP token's own XP is paid once, when it is Used (ui/menu/GearPage.jsx).
        // The store does not make a Golden Crown's two uses exclusive: it can be worn, and once it is off cashed in, which
        // uses it up, so the cash-in is the one payment.
        const PICKUP_XP = 10;
        const paid = chest && chest.shrineKey;
        if (paid) {
            // A shrine's loot is banked into the bag, as a drop the player is not there for is (systems/LootSystem.jsx),
            // before the record that the shrine has paid: a drop lives in the ECS alone until it is picked up, and a save
            // holding the record would hold no chest to pay it again (DECISIONS 2026-10-31 item 293).
            const s = useGameStore.getState();
            for (const item of loot) s.addToInventory(item.item, 1);
            s.grantXP(loot.length * PICKUP_XP, 'Looted');
            s.rewardShrine(paid);
        } else if (GameMethods.spawnLootDrop) {
            for (const item of loot) GameMethods.spawnLootDrop(item.item, PICKUP_XP, position);
        }

        if (addNotification) {
            addNotification(paid ? 'notice.looted' : 'notice.chestDropped', 'loot', { vars: { items: loot.map(l => l.item) }, each: true });
        }

        // Notify quest system
        useGameStore.getState().onChestOpen?.();

        // Remove chest after 5 seconds
        setTimeout(() => {
            setChests(prev => prev.filter(c => c.id !== chestIdToOpen));
            setOpenedChestIds(prev => {
                const next = new Set(prev);
                next.delete(chestIdToOpen);
                return next;
            });
        }, 5000);

        return loot;
    }, [chests, addNotification]);

    // Periodically update un-opened chests Y coordinates if they were spawned with default Y <= 16
    useEffect(() => {
        const interval = setInterval(() => {
            const getLevel = useGameStore.getState().getMobGroundLevel;
            if (!getLevel) return;
            
            // Identity-preserving: returns the SAME array when nothing resolved, so a no-op tick does
            // not mint a new React state value and re-render every consumer once every 3 seconds forever.
            setChests(prev => resolveChestHeights(prev, getLevel).chests);
        }, 3000);
        return () => clearInterval(interval);
    }, []);

    // Retire the unopened periodic chests the player has left far behind, so the board is a pool bound by where they are
    // (game/chestBoard.js). Identity-preserving: a sweep that retires nothing re-renders nothing.
    useEffect(() => {
        const interval = setInterval(() => {
            const playerPos = useGameStore.getState().playerPosition;
            if (!playerPos) return;
            setChests(prev => retireFarChests(prev, openedRef.current, playerPos));
        }, 3000);
        return () => clearInterval(interval);
    }, []);

    // Expose open for the game, as well as the active treasure chests list
    useEffect(() => {
        useGameStore.setState({ openNearbyChest: () => {
            const chest = checkChestProximity();
            if (chest) return openChest(chest.id);
            return null;
        }});
        // In capture mode the visual fixtures own treasureChestsList (e.g. the
        // character-closeup studio chest); don't let the quest system clobber it.
        if (!isCaptureMode()) {
            useGameStore.setState({ treasureChestsList: chests.filter(c => !openedChestIds.has(c.id)) });
        }
    }, [checkChestProximity, openChest, chests, openedChestIds]);

    return { chests, openedChestIds, checkChestProximity, openChest };
};
