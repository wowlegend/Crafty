// useQuestSystem.ts: the quest log at work: it counts what the player does, pays what is done and offers the next. What a quest is and how
// a saved log is read back is journal.ts; the quests themselves are list.ts.
import { useCallback, useEffect, useRef, useState } from 'react';
import { dropLoot } from '../drops/mobLoot.ts';
import { EVENTS, emit, on } from '../game/eventBus.ts';
import { progressOf, withVerb, type QuestStats } from '../game/feats.ts';
import { gearWorth, getItemSlot } from '../game/equipment.ts';
import { killXP } from '../game/killReward.ts';
import { subscribeMobKill } from '../game/mobKillBus.ts';
import { reduceClaim } from '../game/questClaim.ts';
import { questMatches, type QuestType } from '../game/questMatch.ts';
import { questRewards } from '../game/questRewards.ts';
import { questTitleVar } from '../game/questText.ts';
import { rewardParts } from '../game/rewardNotice.ts';
import { isWorldFrozenNow } from '../game/worldClock.ts';
import type { ItemName } from '../data/items.ts';
import type { DamageSource } from '../GameMethods.ts';
import { isTouchUIMode } from '../input/touchDevice.ts';
import { leadsWorld } from '../net/role.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import type { Triple } from '../types/place.ts';
import { useNotices } from '../ui/useNotices.ts';
import { nearestShrine } from '../world/shrines.ts';
import { ACHIEVEMENTS, arrOr, fillFeed, freshQuestState, nextQuest, numOr, objOr, statsOr, withCurrentAsk, type Quest } from './journal.ts';

export const useQuestSystem = () => {
    // S2a: seed the persistable working state from the store's questState mirror
    // (set by loadWorldData) when present, else the fresh-game defaults.
    const [quests, setQuests] = useState(() => {
        const saved = useGameStore.getState().questState;
        if (saved && Array.isArray(saved.quests)) return fillFeed(saved.quests.map(withCurrentAsk), saved.completedQuestIds);
        return freshQuestState().quests;
    });

    const [completedQuestIds, setCompletedQuestIds] = useState(() => new Set(arrOr(useGameStore.getState().questState?.completedQuestIds, [])));
    const [stats, setStats] = useState(() => statsOr(useGameStore.getState().questState?.stats));
    // The LIVE mirror of `stats`. applyStats reads and writes it, so a batch of kills accumulates
    // correctly without any state updater doing work a re-render would have to repeat.
    const statsRef = useRef(stats);
    const [unlockedAchievements, setUnlockedAchievements] = useState(() => new Set(arrOr(useGameStore.getState().questState?.unlockedAchievements, ['first_step'])));
    // The LIVE mirror of the set above. Seeded from the same value, written in the same breath as every
    // setUnlockedAchievements, and read by checkAchievements. Even with the side effects moved out of the
    // updaters, a BATCH of kills calls applyStats N times before any re-render, so the render closure is
    // still stale for calls 2..N. The ref is what makes call 2 see call 1's unlock.
    const unlockedRef = useRef(unlockedAchievements);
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
        commitQuests(Array.isArray(qs.quests) ? fillFeed(qs.quests.map(withCurrentAsk), qs.completedQuestIds) : questsRef.current, new Set(arrOr(qs.completedQuestIds, [])));
        if (objOr(qs.stats, null)) {
            const restoredStats = statsOr(qs.stats);
            statsRef.current = restoredStats; // or a load would keep counting from the pre-load totals
            setStats(restoredStats);
        }
        const restored = new Set(arrOr(qs.unlockedAchievements, ['first_step']));
        unlockedRef.current = restored; // the ref is the live read — a restore that skipped it would
        // re-fire every already-earned achievement's toast on the first kill after loading a save.
        setUnlockedAchievements(restored);
    }, [worldLoadedAt, commitQuests]);

    const { notifications, addNotification } = useNotices();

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
        const next = questsRef.current.map(quest => {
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
        });
        if (next.some((quest, i) => quest !== questsRef.current[i])) commitQuests(next);
    }, [addNotification, commitQuests]);

    // S8c: the Pilgrimage quest. A shrine is reached within ~10 blocks of it, and the world records it
    // (the store's reachedShrines, saved with the world, keyed by chunk); the HUD ObjectiveTracker turns from "reach the
    // frontier shrine" to "shatter the Blight Heart" once one is. The quest is CREDITED FROM THAT RECORD, every poll,
    // whenever it is in the feed: a shrine reached before Pilgrimage is offered counts when it is, so a reach made while the
    // quest was not active is never lost, and a saved record cannot make that loss permanent. In a friend's world the record
    // is theirs, so a shrine counts there when this player stands at it.
    // ~3s poll with transient store reads -> Game-Loop-Isolation. Gives the outward journey a
    // concrete GOAL (replaces the dead Travel-500 explorer quest, which had no driver).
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
        // Gear better than what is on is a prize of its own, and says where it is worn.
        const won = r.item && getItemSlot(r.item.item) ? r.item.item as ItemName : null, slot = getItemSlot(won);
        if (won && slot && gearWorth(won) > gearWorth(store.equipment[slot], store.weaponTemper)) {
            addNotification('notice.gearWon', 'reward', { vars: { item: won, how: isTouchUIMode() ? '' : { key: 'notice.keyHint', vars: { key: 'Tab' } } }, each: true });
        }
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

        const drops = dropLoot(mobType, position);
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
    }, [applyStats]);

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
    useEffect(() => on(EVENTS.siegeBroken, () => applyStats((prev) => ({ ...prev, sieges: numOr(prev.sieges) + 1 }))), [applyStats]);

    useEffect(() => on(EVENTS.caveWon, () => { applyStats((prev) => ({ ...prev, caves: numOr(prev.caves) + 1 })); updateQuestProgress('cave_won'); }), [applyStats, updateQuestProgress]);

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

/** The log at work, drawn by nobody: a piece of its own, so that a spell cast or a block broken, which it counts, redraws this nothing and
 *  not the whole screen. Who shows it reads the store's `questState`; the lines at the side are ui/useNotices.ts's. */
export function QuestKeeper() {
    useQuestSystem();
    return null;
}
