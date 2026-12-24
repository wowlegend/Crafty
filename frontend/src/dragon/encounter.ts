// encounter.ts: when the Shadow Dragon comes, what it takes to fell it, what its fall gives and when it returns. The store owns the fight
// (store/dragon.ts); this hook, mounted once in App, moves it on. The dragon itself is Dragon.tsx.
import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import type { DamageSource } from '../GameMethods.ts';
import type { NoticeKind, NoticeVars } from '../store/gameState.ts';
import type { Flat, Triple } from '../types/place.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { GameMethods } from '../GameMethods.ts';
import { mended, PIECES, treasureTaken } from '../game/story.ts';
import { bossTierStats, bossCanReturn, bossNameKey, wardedDamage, BOSS_BASE_LEVEL } from '../game/bossTier.ts';
import { STAGGER_MS } from '../game/perfectDodge.ts';
import { shrineWard } from '../game/frontier.ts';
import { blightHeartSite } from '../world/blightHeart.ts';
import { HITSTOP } from '../game/trauma.ts';
import { DRAGON_DEATH_S, slowMoAllowed } from '../game/slowMo.ts';
import { runIsolatedEffects, type Effect } from '../game/isolatedEffects.ts';
import { DRAGON_HEARD_M } from '../audio/dragonVoice.ts';
import { phaseForHealth, enteredBefore } from '../game/bossPersistence.ts';
import { isWorldFrozenNow, worldNow } from '../game/worldClock.ts';
import { act, isNumber, leadsWorld, net, onAct } from '../net/role.ts';
import { anyPlayerWithin, players } from '../net/players.ts';
import { blowsOf } from '../night/might.ts';
import { EVENTS, emit, on } from '../game/eventBus.ts';
import { bossCombat, bossDamage, bossHide, den, dragonPrey, strainBoss, KNOCKDOWN_MS, RECOVER_IMMUNE_MS } from '../game/bossCombat.ts';
import { preloadDragon } from './loader.ts';
import { parseLookbookParam } from '../render/lookbookState.js';
import { registerTestHook } from '../devtest/testBridge.ts';
import { isPlayerSource } from '../combat/damageSource.ts';
import { glassDealt } from '../game/relics.ts';
import type { Line } from '../i18n/i18n.ts';

/** One of the dragon's calls, marked `boss`: where one line holds the notices it takes that line from any other. */
const bossCall = (key: Line, vars?: NoticeVars, type: NoticeKind = 'danger') => useGameStore.getState().addNotification?.(key, type, { vars, boss: true });
/** Write part of the encounter; the tier and the kill night stay as they are. */
const writeEncounter = (patch: { health?: number; active?: boolean; defeated?: boolean }) => {
    const s = useGameStore.getState();
    s.setBossEncounter({ health: s.bossHealth, active: s.bossActive, defeated: s.bossDefeated, ...patch });
};
/** Where the lookbook wakes the dragon: toward the spawn from the lair, over its bare floor, and high enough for a camera below it to see
 *  it against the sky. */
const LOOKBOOK_DRAGON_HOVER_M = 12;
const LOOKBOOK_DRAGON_CLEAR_M = 14;
export function lookbookDragonSpot(): [x: number, z: number] {
    const lair = blightHeartSite();
    const len = Math.hypot(lair.x, lair.z) || 1;
    return [Math.round(lair.x - (lair.x / len) * LOOKBOOK_DRAGON_CLEAR_M), Math.round(lair.z - (lair.z / len) * LOOKBOOK_DRAGON_CLEAR_M)];
}

/** Where it wakes: high over the lair. */
function overLair(): Triple {
    const lair = blightHeartSite();
    const ground = useGameStore.getState().getMobGroundLevel?.(lair.x, lair.z) ?? NaN;
    return [lair.x, Number.isFinite(ground) ? ground + 15 : 35, lair.z];
}

/** With nobody at its lair for this long, world ms, the dragon goes back to it and the fight waits there. */
export const LEAVES_MS = 8000;

/** From the killing blow until the slain dragon is gone, world ms: its death clip and a breath over the body. VICTORY pauses
 *  the world, so it waits for the end of this too. */
export const DYING_MS = DRAGON_DEATH_S * 1000 + 900;

/** Run `then` when the slain dragon's death has played: a menu opened over it holds it, as it holds the dragon. Returns the
 *  cancel. */
function afterItsDeath(then: () => void) {
    const due = worldNow() + DYING_MS;
    const interval = setInterval(() => { if (worldNow() >= due) { clearInterval(interval); then(); } }, 50);
    return () => clearInterval(interval);
}

/** The arrival on this screen, a held breath where the kill is a blow. The words come first, as they are all that says what is happening. It
 *  shakes the camera less than a hit does, and never through screenShake, which is the red of being hurt. */
function entrance(tier: number) {
    const s = useGameStore.getState();
    runIsolatedEffects([
        ['notify', () => bossCall('notice.bossAwakens', { boss: bossNameKey(tier) })],
        ['roar', () => s.playSpatialSound?.('roar', overLair(), 0.7, DRAGON_HEARD_M * 2)], // deeper than in any of its moves
        ['shake', () => s.triggerCameraShake?.(0.8)],
        ['bloom', () => s.triggerBloomSpike?.(650)],
        ['hitstop', () => useGameStore.getState().triggerHitstop(220)],
    ]);
}

/** The kill on this screen, and this player's share of it: every browser in the world plays it for its own player. */
function slain(tier: number): Effect[] {
    const stats = bossTierStats(tier);
    const store = useGameStore.getState();
    // The first: a card across the sky says it fell, and what is left to do (game/story.ts).
    const first = tier === 0;
    return [
        ['notify', () => !first && bossCall('notice.bossDefeated', { boss: bossNameKey(tier), xp: stats.xpReward })],
        ['grantXP', () => GameMethods.grantXP && GameMethods.grantXP(stats.xpReward, `${stats.name} Defeated!`)],
        ['heart', () => GameMethods.powers?.won('dragon')],
        ['loot', () => { if (store.addToInventory) for (const [item, qty] of stats.loot) store.addToInventory(item, qty); }],
        // A freeze, then the slow motion from its end (game/slowMo.ts), at most once per 10 s, and a flash.
        ['hitstop', () => useGameStore.getState().triggerHitstop(HITSTOP.boss)],
        ['slowmo', () => {
            const st = useGameStore.getState();
            const now = performance.now();
            if (slowMoAllowed(now, st.slowMoStart, st.juiceIntensity ?? 1)) st.triggerSlowMo(Math.max(now, st.hitstopUntil || 0));
        }],
        ['bloom', () => store.triggerBloomSpike && store.triggerBloomSpike(450)],
        // The dragon's fall is told once its death has played.
        ['victory', () => {
            if (!first) return;
            const left = PIECES.length - mended(store.missions), id = !left ? 'mission.dragon.fell' : left === 1 && !treasureTaken(store.missions) ? 'mission.dragon.fellFirst' : 'mission.dragon.fellEarly';
            afterItsDeath(() => { emit(EVENTS.victory); useGameStore.setState({ missionCard: { id, at: worldNow(), grand: true } }); });
        }],
    ];
}

// The leader hears the blows and the staggers its friends land.
const nearDragon = (by: Flat) => Math.hypot(by.x - bossCombat.position.x, by.z - bossCombat.position.z) < 120;
onAct('dragon.hit', (a, by) => {
    const { d, s } = a ?? {};
    if (nearDragon(by) && isNumber(d) && d > 0 && d <= 5000) useGameStore.getState().damageBoss?.(d, s === 'player' || s === 'player-dot' || s === 'player-blade' ? s : 'ally', false);
});
let staggeredFrom = -Infinity;
onAct('dragon.stagger', (a, by) => {
    const now = worldNow(), { ms, down } = a ?? {};
    if (!nearDragon(by) || !bossCombat.active || !isNumber(ms) || ms <= 0 || now < bossCombat.immuneUntil) return;
    bossCombat.staggerUntil = Math.max(bossCombat.staggerUntil, now + Math.min(ms, down === true ? KNOCKDOWN_MS : STAGGER_MS));
    if (down !== true) {
        // Friends' dodges chain as one player's do, and no longer than a knockdown does.
        if (now - staggeredFrom > KNOCKDOWN_MS * 2) staggeredFrom = now;
        else if (now - staggeredFrom > KNOCKDOWN_MS) bossCombat.immuneUntil = bossCombat.staggerUntil + RECOVER_IMMUNE_MS;
        return;
    }
    bossCombat.knockdownUntil = bossCombat.staggerUntil;
    bossCombat.immuneUntil = bossCombat.knockdownUntil + RECOVER_IMMUNE_MS;
});
// A friend's browser pays its own player for the kill.
// The tier is the one this browser saw it fight at, and it pays once for each fight: the word came from another's browser.
let fought: number | null = null;
useGameStore.subscribe((s) => {
    if (leadsWorld()) fought = null;
    else if (s.bossActive) fought = s.bossTier || 0;
});
on(EVENTS.dragonSlain, (tier) => {
    if (leadsWorld() || tier !== fought) return;
    fought = null;
    runIsolatedEffects(slain(tier));
});

export const useBossSystem = (playerLevel: number) => {
    // The store is the encounter: a copy kept here would not hear of a load.
    const bossActive = useGameStore((s) => s.bossActive);
    // Never the health itself: App holds this hook, and would redraw at every blow. The dragon and its bar read it where they draw it.
    const standing = useGameStore((s) => s.bossHealth > 0);
    const bossDefeated = useGameStore((s) => s.bossDefeated);
    // It returns a tier stronger after every kill (game/bossTier.ts).
    const bossTier = useGameStore((s) => s.bossTier || 0);
    const worldLoadedAt = useGameStore((s) => s.worldLoadedAt);
    const stats = useMemo(() => bossTierStats(bossTier), [bossTier]);
    // Its hits land harder for each lit shrine, and the bar says why.
    const shrinesLit = useGameStore((s) => shrineWard(s.litShrines?.length));
    const bossMaxHealth = stats.health;
    // Never stored: a load at a phase's health announces nothing.
    const bossPhase = useGameStore((s) => phaseForHealth(s.bossHealth, bossMaxHealth));
    const bossPositionRef = useRef<Triple | null>(null);
    const wakeAt = (pos: Triple) => { bossPositionRef.current = pos; den.x = pos[0]; den.z = pos[2]; };
    // On a friend's screen it is drawn from here until the leader's first word on where it is (net/dragonFeed.ts).
    if (bossActive && !bossPositionRef.current && !leadsWorld()) wakeAt(overLair());
    const bossSpawned = useRef(false);
    // Arms the arrival poll again.
    const [rearm, setRearm] = useState(0);
    // After a give-up the lair stays quiet until the player has walked out of it, or the next poll would wake a fight whose chunk may never
    // load (a tab left open across a deploy).
    const lairDisarmed = useRef(false);
    // A fight they were in already, suspended or loaded, wakes without its entrance.
    const resumeQuietly = useRef(enteredBefore(useGameStore.getState()));
    const stopDying = useRef<(() => void) | null>(null);
    useEffect(() => () => stopDying.current?.(), []);
    const bossKilledRef = useRef(false); // two blows in one frame kill it once
    const returnAnnounced = useRef(false);

    // A world loaded into the mounted game starts all of this afresh. Before the arrival poll, which reads it.
    const loadSeen = useRef(worldLoadedAt);
    useEffect(() => {
        if (loadSeen.current === worldLoadedAt) return;
        loadSeen.current = worldLoadedAt;
        bossSpawned.current = false;
        lairDisarmed.current = false;
        returnAnnounced.current = false;
        bossKilledRef.current = false;
        bossPositionRef.current = null;
        resumeQuietly.current = enteredBefore(useGameStore.getState());
        setRearm((n) => n + 1);
    }, [worldLoadedAt]);

    // It waits at its lair, and wakes when a player strong enough comes near. A slain one waits till its nights and levels are due
    // (bossCanReturn), is announced once, and wakes when they walk back.
    useEffect(() => {
        if (bossSpawned.current) return;
        if (bossTier === 0 && (playerLevel < BOSS_BASE_LEVEL || bossDefeated)) return;
        // The player qualifies for a fight, so its code downloads now, usually minutes before the arrival. A slain
        // tier waits for its return to be due, below; a disarmed lair waits for the player to walk out.
        if (!(bossTier > 0 && bossDefeated) && !lairDisarmed.current) preloadDragon();
        const lair = blightHeartSite();
        const interval = setInterval(() => {
            if (bossSpawned.current || isWorldFrozenNow() || !leadsWorld()) return;
            if (bossTier > 0 && bossDefeated) {
                const s = useGameStore.getState();
                // Its stone calls it at once (missions/rematch.ts); on its own it comes when its nights and levels are due.
                if (!s.dragonCalled && !bossCanReturn({ tier: bossTier, killNight: s.bossKillNight, nightCount: s.nightCount, level: playerLevel })) return;
                if (!returnAnnounced.current && !s.dragonCalled) {
                    returnAnnounced.current = true;
                    preloadDragon();
                    bossCall('notice.bossReturns', { boss: bossNameKey(bossTier) });
                }
            }
            const atLair = anyPlayerWithin(lair.x, lair.z, 24);
            if (lairDisarmed.current) {
                // Walking out re-arms it, and the chunk is fetched again then, ahead of the return.
                if (!atLair) { lairDisarmed.current = false; preloadDragon(); }
                return;
            }
            if (!atLair) return;
            bossSpawned.current = true;
            const quiet = resumeQuietly.current;
            resumeQuietly.current = false;
            if (!quiet) entrance(bossTier);
            wakeAt(overLair());
            // One that returns has its tier's health; one a reload cut off has what it was left with.
            if (bossTier > 0 && bossDefeated) {
                bossKilledRef.current = false;
                returnAnnounced.current = false;
                writeEncounter({ health: stats.health, defeated: false, active: true });
            } else {
                writeEncounter({ active: true });
            }
        }, 1500);
        return () => clearInterval(interval);
    }, [playerLevel, bossDefeated, bossTier, stats, rearm]);

    // On a friend's screen the dragon arrives, turns and goes as the leader's word on it does.
    const seen = useRef({ active: bossActive, phase: bossPhase });
    useEffect(() => {
        const was = seen.current;
        seen.current = { active: bossActive, phase: bossPhase };
        if (leadsWorld()) return;
        if (bossActive && !was.active) { preloadDragon(); if (useGameStore.getState().bossHealth >= stats.health) entrance(bossTier); } // a wounded one comes back quietly, as it does for the leader
        else if (bossActive && bossPhase > was.phase) bossCall(bossPhase === 1 ? 'notice.bossPhase2' : 'notice.bossPhase3');
    }, [bossActive, bossPhase, bossTier, stats]);

    // Its chunk would not load (loader.ts), or nobody is left at the lair (below): the fight waits, its health and tier kept, until somebody
    // walks out and in again.
    const suspendEncounter = useCallback(() => {
        bossSpawned.current = false;
        lairDisarmed.current = true;
        resumeQuietly.current = true;
        writeEncounter({ active: false });
        setRearm((n) => n + 1);
    }, []);

    // Everyone at the lair has fallen or gone: it follows nobody home, and after LEAVES_MS it is over until somebody walks back in.
    useEffect(() => {
        if (!bossActive) return undefined;
        let since = null;
        const interval = setInterval(() => {
            if (!leadsWorld() || isWorldFrozenNow() || !useGameStore.getState().bossActive) return;
            if (dragonPrey()) { since = null; return; }
            since ??= worldNow();
            if (worldNow() - since < LEAVES_MS) return;
            suspendEncounter();
            bossCall('notice.dragonLeaves', undefined, 'info');
            net.tell?.('notice.dragonLeaves', 'info');
        }, 500);
        return () => clearInterval(interval);
    }, [bossActive, suspendEncounter]);

    // Read off the store at the call, so two hits in one frame both land. What the kill gives is the effect's below.
    const damageBoss = useCallback((amount: number, source: DamageSource = 'player', mine = true) => {
        const s = useGameStore.getState();
        if (!s.bossActive || !(s.bossHealth > 0)) return;
        if (mine && isPlayerSource(source)) amount *= glassDealt(s);
        // Its health is the leader's to count: the blow goes there, and the bar falls when the count comes back.
        if (!leadsWorld()) { act('dragon.hit', { d: amount, s: isPlayerSource(source) ? source : 'ally' }); return; }
        const max = bossTierStats(s.bossTier || 0).health;
        const dealt = wardedDamage(bossDamage(amount, source, bossCombat, worldNow()), s.litShrines?.length) / bossHide(blowsOf(s, players().filter((p) => p.alive)));
        const was = phaseForHealth(s.bossHealth, max);
        const health = Math.round(Math.max(0, s.bossHealth - dealt) * 100) / 100;
        if (health < s.bossHealth) { bossCombat.hitAt = worldNow(); strainBoss(bossCombat, dealt / max, worldNow()); }
        writeEncounter({ health });
        const phase = phaseForHealth(health, max);
        if (phase > was) {
            bossCombat.enraged = true;
            if (phase === 1) bossCall('notice.bossPhase2');
            else if (phase === 2) bossCall('notice.bossPhase3');
        }
    }, []);

    // The kill, once, after its last blow is in the store. Each thing it gives is isolated: one that throws takes nothing from the rest.
    useEffect(() => {
        if (!bossActive || standing || bossKilledRef.current || !leadsWorld()) return;
        bossKilledRef.current = true;
        runIsolatedEffects([
            // In one batch with 'deactivate', so there is no frame without a dragon.
            ['dying', () => {
                useGameStore.setState({ dragonDying: true });
                stopDying.current?.();
                stopDying.current = afterItsDeath(() => useGameStore.setState({ dragonDying: false }));
            }],
            ['deactivate', () => writeEncounter({ active: false })],
            ['defeated', () => { useGameStore.setState({ dragonCalled: false }); writeEncounter({ defeated: true }); }],
            ...slain(bossTier),
            // Its return is counted from tonight.
            ['tier', () => {
                const next = bossTier + 1;
                useGameStore.getState().setBossEncounter({
                    health: 0, active: false, defeated: true, tier: next, killNight: useGameStore.getState().nightCount,
                });
                bossSpawned.current = false;
            }],
            ['tell', () => emit(EVENTS.dragonSlain, bossTier)],
        ]);
    }, [bossActive, standing, stats, bossTier]);

    useEffect(() => {
        useGameStore.setState({ damageBoss: damageBoss, suspendBossEncounter: suspendEncounter });
        useGameStore.setState({ getBossPosition: () => bossPositionRef.current });
        if (import.meta.env.DEV) {
            // For tests/e2e/coop.spec.js and scripts/play/_scenes.js: where it is, and to wake it at a place, at a phase's health.
            registerTestHook('readDragon', () => ({ active: bossCombat.active, position: { ...bossCombat.position } }));
            registerTestHook('spawnDragonAt', (pos: Triple, { phase = 0 }: { phase?: number } = {}) => {
                preloadDragon();
                bossSpawned.current = true;
                bossKilledRef.current = false; // a dev re-spawn can be killed again
                wakeAt([pos[0], pos[1], pos[2]]);
                Object.assign(bossCombat, { stance: phase === 1 ? 'ground' : 'sky', stanceUntil: Infinity, step: 0, nextAt: 0 });
                writeEncounter({ health: phase > 0 ? Math.floor(stats.health * stats.phases[phase].hpPercent) : stats.health, active: true });
            });
        }
    }, [damageBoss, suspendEncounter, stats]);

    // The lookbook's own dragon, with no lair or level to pass: only on a page whose address carries ?lookbook=1.
    useEffect(() => {
        if (!parseLookbookParam(window.location.search)) return undefined;
        useGameStore.setState({ lookbookSpawnDragon: ({ position } = {}) => {
            let at = position;
            if (!at) {
                const [x, z] = lookbookDragonSpot();
                const gy = useGameStore.getState().getMobGroundLevel?.(x, z);
                if (gy === null || gy === undefined || !Number.isFinite(gy)) {
                    throw new Error('lookbook: the lair\'s ground is not loaded yet; pose the camera there and wait');
                }
                at = [x, gy + LOOKBOOK_DRAGON_HOVER_M, z];
            }
            preloadDragon();
            bossSpawned.current = true;
            bossKilledRef.current = false;
            wakeAt([at[0], at[1], at[2]]);
            writeEncounter({ active: true });
            return { position: [at[0], at[1], at[2]] };
        } });
        return () => useGameStore.setState({ lookbookSpawnDragon: null });
    }, []);

    // The black sky of its fight.
    useEffect(() => {
        useGameStore.getState().setDangerLevel(bossActive ? 2 : 0);
    }, [bossActive]);

    return {
        bossActive, bossMaxHealth, bossPositionRef, bossPhase, bossTier, shrinesLit,
    };
};
