// useQuestSystem.ts: the quest log at work: it counts what the player does, pays what is done and offers the next. What a quest is and how
// a saved log is read back is journal.ts; the quests themselves are list.ts.
import { useCallback, useEffect, useRef, useState } from 'react';
import { dropLoot } from '../drops/mobLoot.ts';
import { EVENTS, emit, on } from '../game/eventBus.ts';
import { progressOf, withVerb, type QuestStats } from '../game/feats.ts';
import { killXP } from '../game/killReward.ts';
import { subscribeMobKill } from '../game/mobKillBus.ts';
import { reduceClaim } from '../game/questClaim.ts';
import { questMatches, type QuestType } from '../game/questMatch.ts';
import { questRewards } from '../game/questRewards.ts';
import { questTitleVar } from '../game/questText.ts';
import { rewardParts } from '../game/rewardNotice.ts';
import { isWorldFrozenNow } from '../game/worldClock.ts';
import type { DamageSource } from '../GameMethods.ts';
import { leadsWorld } from '../net/role.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import type { Triple } from '../types/place.ts';
import { useNotices } from '../ui/useNotices.ts';
import { nearestShrine } from '../world/shrines.ts';
import { ACHIEVEMENTS, arrOr, fillFeed, freshQuestState, nextQuest, numOr, objOr, statsOr, withCurrentAsk, type Quest } from './journal.ts';

export const useQuestSystem = () => {
    const [quests, setQuests] = useState(() => {
        const saved = useGameStore.getState().questState;
        if (saved && Array.isArray(saved.quests)) return fillFeed(saved.quests.map(withCurrentAsk), saved.completedQuestIds);
        return freshQuestState().quests;
    });

    const [completedQuestIds, setCompletedQuestIds] = useState(() => new Set(arrOr(useGameStore.getState().questState?.completedQuestIds, [])));
    const [stats, setStats] = useState(() => statsOr(useGameStore.getState().questState?.stats));
    // What is true now. Several kills can land before the next render, and a change worked out from the last one would undo the others: whoever changes
    // anything here reads and writes these, and sets the state in the same breath.
    const statsRef = useRef(stats);
    const [unlockedAchievements, setUnlockedAchievements] = useState(() => new Set(arrOr(useGameStore.getState().questState?.unlockedAchievements, ['first_step'])));
    const unlockedRef = useRef(unlockedAchievements);
    const questsRef = useRef(quests);
    const completedRef = useRef(completedQuestIds);
    const commitQuests = useCallback((next: Quest[], claimed = completedRef.current) => {
        questsRef.current = next;
        completedRef.current = claimed;
        setQuests(next);
        setCompletedQuestIds(claimed);
    }, []);

    // The store has a copy, for the save and for whoever shows the log.
    useEffect(() => {
        useGameStore.getState().setQuestState({
            quests,
            completedQuestIds: [...completedQuestIds],
            stats,
            unlockedAchievements: [...unlockedAchievements],
        });
    }, [quests, completedQuestIds, stats, unlockedAchievements]);

    // Another world was loaded: its log is taken in. A save that has none (a new world's, or one from before the log) is a fresh log.
    const worldLoadedAt = useGameStore((s) => s.worldLoadedAt);
    const didMountQuest = useRef(false);
    useEffect(() => {
        if (!didMountQuest.current) { didMountQuest.current = true; return; }
        const qs = useGameStore.getState().questState || freshQuestState();
        commitQuests(Array.isArray(qs.quests) ? fillFeed(qs.quests.map(withCurrentAsk), qs.completedQuestIds) : questsRef.current, new Set(arrOr(qs.completedQuestIds, [])));
        if (objOr(qs.stats, null)) {
            const restoredStats = statsOr(qs.stats);
            statsRef.current = restoredStats;
            setStats(restoredStats);
        }
        const restored = new Set(arrOr(qs.unlockedAchievements, ['first_step']));
        unlockedRef.current = restored;
        setUnlockedAchievements(restored);
    }, [worldLoadedAt, commitQuests]);

    const { notifications, addNotification } = useNotices();

    const checkAchievements = useCallback((currentStats: QuestStats) => {
        ACHIEVEMENTS.forEach(ach => {
            if (unlockedRef.current.has(ach.id)) return;
            if (ach.auto || ach.target === undefined) return; // had from the start

            if (progressOf(currentStats, ach) >= ach.target) {
                unlockedRef.current = new Set([...unlockedRef.current, ach.id]);
                setUnlockedAchievements(prev => new Set([...prev, ach.id]));
                addNotification('notice.achievementUnlocked', 'achievement', { vars: { title: { key: `feat.${ach.id}`, or: ach.title } }, each: true });
                emit(EVENTS.reward);
            }
        });
    }, [addNotification]);

    const updateQuestProgress = useCallback((type: QuestType, amount = 1, extra: { mobType?: string } = {}) => {
        const next = questsRef.current.map(quest => {
            if (quest.completed || quest.claimed) return quest;

            if (!questMatches(quest, type, extra)) return quest;

            const newProgress = Math.min(quest.progress + amount, quest.target);
            const nowComplete = newProgress >= quest.target;

            if (nowComplete && !quest.completed) {
                addNotification('notice.questComplete', 'quest', { vars: { title: questTitleVar(quest) }, each: true });
                emit(EVENTS.reward);
            }

            return { ...quest, progress: newProgress, completed: nowComplete };
        });
        if (next.some((quest, i) => quest !== questsRef.current[i])) commitQuests(next);
    }, [addNotification, commitQuests]);

    // A shrine is reached within 10 m of it, and the world keeps which are. The Pilgrimage counts them whenever it is in the feed, so one reached before the
    // quest was offered counts too. In a friend's world the record is theirs: a shrine counts there while this player stands at it.
    useEffect(() => {
        const interval = setInterval(() => {
            if (isWorldFrozenNow()) return;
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
        const next = reduceClaim(
            { quests: questsRef.current, completedQuestIds: completedRef.current },
            questId,
            nextQuest,
        );
        if (!next.claimed) return;

        commitQuests(next.quests, next.completedQuestIds);

        const r = questRewards(next.claimed);
        const store = useGameStore.getState();
        if (r.xp > 0) store.grantXP(r.xp, 'Quest Reward');
        if (r.coins > 0) store.addCoins(r.coins);
        if (r.item) store.addToInventory(r.item.item, r.item.count);
        const parts = rewardParts(r.xp, r.coins, r.item ? [r.item] : []);
        if (parts.length) addNotification('notice.questReward', 'reward', { vars: { parts }, each: true });
    }, [addNotification, commitQuests]);

    // Quests claim themselves when they are done: there is no key and no button for it.
    useEffect(() => {
        for (const q of quests) if (q.completed && !q.claimed) claimQuest(q.id);
    }, [quests, claimQuest]);

    // The achievements are looked at out here and not in a state updater: React may run one of those twice, and one kill sounded two fanfares.
    const applyStats = useCallback((mutate: (stats: QuestStats) => QuestStats) => {
        const next = mutate(statsRef.current);
        statsRef.current = next;
        setStats(next);
        checkAchievements(next);
    }, [checkAchievements]);

    const onMobKill = useCallback((mobType: string, position: Triple, source: DamageSource) => {
        // Only the player's own kills count, and one worth no XP (a Settler) is no quarry.
        if (source !== 'player') return;
        if (killXP(mobType) > 0) {
            applyStats(prev => ({
                ...prev,
                kills: prev.kills + 1,
                kills_by_type: { ...prev.kills_by_type, [mobType]: (prev.kills_by_type[mobType] || 0) + 1 },
            }));
            updateQuestProgress('kill');
            updateQuestProgress('kill_type', 1, { mobType });
        }

        const drops = dropLoot(mobType, position);
        if (drops.length > 0 && !useGameStore.getState().riftPowers) { // the Rift tells a whole wave's at once
            addNotification('notice.mobDropped', 'loot', { vars: { items: drops.map(d => d.item) }, each: true });
        }
    }, [updateQuestProgress, applyStats, addNotification]);

    // The spell quests count spells that land, and this none.
    const onSpellCast = useCallback(() => {
        applyStats(prev => ({ ...prev, spells: prev.spells + 1 }));
    }, [applyStats]);

    const onSpellHit = useCallback(() => {
        updateQuestProgress('spell_hit');
    }, [updateQuestProgress]);

    const onBlockPlace = useCallback(() => {
        applyStats(prev => ({ ...prev, blocks_placed: prev.blocks_placed + 1 }));
    }, [applyStats]);

    const onBlockBreak = useCallback(() => {
        applyStats(prev => ({ ...prev, blocks_broken: prev.blocks_broken + 1 }));
    }, [applyStats]);

    const onChestOpen = useCallback(() => {
        applyStats(prev => ({ ...prev, chests: prev.chests + 1 }));
        updateQuestProgress('chest_open');
    }, [updateQuestProgress, applyStats]);

    const onDeath = useCallback(() => {
        applyStats(prev => ({ ...prev, deaths: prev.deaths + 1 }));
    }, [applyStats]);

    // The feats count each verb that went out, and each siege that broke.
    useEffect(() => on(EVENTS.verbUsed, (verb) => applyStats((prev) => withVerb(prev, verb))), [applyStats]);
    useEffect(() => on(EVENTS.siegeBroken, () => applyStats((prev) => ({ ...prev, sieges: numOr(prev.sieges) + 1 }))), [applyStats]);

    useEffect(() => on(EVENTS.caveWon, () => { applyStats((prev) => ({ ...prev, caves: numOr(prev.caves) + 1 })); updateQuestProgress('cave_won'); }), [applyStats, updateQuestProgress]);

    // Told once for each night that was lived through.
    const onNightSurvived = useCallback(() => {
        updateQuestProgress('survive_nights');
    }, [updateQuestProgress]);

    const updateLevel = useCallback((level: number) => {
        applyStats(prev => ({ ...prev, level }));
    }, [applyStats]);

    // The rest of the game tells the log through the store.
    useEffect(() => {
        useGameStore.setState({ onSpellCast, onSpellHit, onBlockPlace, onBlockBreak, onChestOpen, onPlayerDeath: onDeath, onNightSurvived, onLevelChanged: updateLevel, addNotification });
        // What the boot had to say, from before there was anyone to say it (game/worldBoot.ts).
        const held = useGameStore.getState()._bootNotices;
        if (held?.length) {
            useGameStore.setState({ _bootNotices: [] });
            for (const args of held) addNotification(...args);
        }
    }, [onSpellCast, onSpellHit, onBlockPlace, onBlockBreak, onChestOpen, onDeath, onNightSurvived, addNotification, updateLevel]);

    useEffect(() => subscribeMobKill(onMobKill), [onMobKill]);

    return {
        quests, stats, achievements: ACHIEVEMENTS,
        unlockedAchievements, notifications, claimQuest, updateLevel,
    };
};

/** The log at work, drawn by nobody: a piece of its own, so that a spell cast or a block broken, which it counts, redraws this nothing and
 *  not the whole screen. Who shows it reads the store's `questState`; the lines at the side are ui/useNotices.ts's. */
export function QuestKeeper() {
    useQuestSystem();
    return null;
}
