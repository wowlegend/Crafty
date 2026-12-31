// encounter.ts: when the Shadow Dragon comes, what it takes to fell it, what its fall gives and when it returns. The store owns the fight
// (store/dragon.ts); this hook, mounted once in App, moves it on. The dragon itself is Dragon.tsx.
import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import type { DamageSource } from '../GameMethods.ts';
import type { GameState, NoticeKind, NoticeVars } from '../store/gameState.ts';
import type { Flat, Triple } from '../types/place.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { GameMethods } from '../GameMethods.ts';
import { mended, PIECES, treasureTaken } from '../game/story.ts';
import { bossTierStats, bossCanReturn, bossNameKey, wardedDamage, BOSS_BASE_LEVEL, LEVEL_STEP } from '../game/bossTier.ts';
import { STAGGER_MS } from '../game/perfectDodge.ts';
import { shrineWard } from '../game/frontier.ts';
import { blightHeartSite } from '../world/blightHeart.ts';
import { HITSTOP } from '../game/trauma.ts';
import { DRAGON_DEATH_S, slowMoAllowed } from '../game/slowMo.ts';
import { applyBossDamage, runBossKillEffects } from './kill.ts';
import { runIsolatedEffects, type Effect } from '../game/isolatedEffects.ts';
import { bossEntranceBeat, ENTRANCE } from './entrance.ts';
import { DRAGON_HEARD_M } from '../audio/dragonVoice.ts';
import { phaseForHealth, enteredBefore } from '../game/bossPersistence.ts';
import { isWorldFrozenNow, worldNow } from '../game/worldClock.ts';
import { act, inSession, isNumber, leadsWorld, net, onAct } from '../net/role.ts';
import { anyPlayerWithin, me, players, type Player } from '../net/players.ts';
import { blowsOf } from '../night/might.ts';
import { eased, throughPlate } from '../game/greatOnes.ts';
import { EVENTS, emit, on } from '../game/eventBus.ts';
import { bossCombat, bossDamage, bossHide, den, dragonPrey, inDragonFight, strainBoss, KNOCKDOWN_MS, RECOVER_IMMUNE_MS } from '../game/bossCombat.ts';
import { preloadDragon } from './loader.ts';
import { parseLookbookParam } from '../render/lookbookState.js';
import { registerTestHook } from '../devtest/testBridge.ts';
import { isPlayerSource } from '../combat/damageSource.ts';
import { glassDealt } from '../game/relics.ts';
import type { Line } from '../i18n/i18n.ts';

/** One of the dragon's one-off calls (this hook's: the arrival, the return, the phase changes, the defeat) to the one
 *  notification channel (ui/notifications.js) as a dictionary key, marked `boss`, so where one line holds the notices it
 *  takes that line from any other. A toast there clears itself, so nothing here is left to set state after an unmount. */
export const bossCall = (key: Line, type: NoticeKind, vars?: NoticeVars) => useGameStore.getState().addNotification?.(key, type, { vars, boss: true });
const bossNotice = (key: Line, vars?: NoticeVars) => bossCall(key, 'danger', vars);
/** Write part of the encounter: the store's setBossEncounter takes the whole of it, and the tier and kill night only when
 *  passed, so a write here never moves them. */
const writeEncounter = (patch: { health?: number; active?: boolean; defeated?: boolean }) => {
    const s = useGameStore.getState();
    s.setBossEncounter({ health: s.bossHealth, active: s.bossActive, defeated: s.bossDefeated, ...patch });
};
/** Where the lookbook wakes the dragon: LOOKBOOK_DRAGON_CLEAR_M from the lair toward the spawn, over the lair's bare
 *  floor (its walls begin 30 m out, scripts/art/build-landmark.py lair), and in the air over that ground, where its first phase flies (13 m
 *  up, dragon/Dragon.tsx) and a camera below it sees it against the sky rather than the lair's black ground. */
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

/** This near the lair's heart a player has arrived; this far from it they have gone again. */
const LAIR_M = 24, LEFT_M = 60;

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

/** Whether the player at this browser stands in its fight. */
const isHere = () => { const p = me(), s = useGameStore.getState(); return s.bossActive && inDragonFight(p.x, p.z, s.dragonHere); };

/** The arrival on this screen: the call, the roar, the freeze, the swell and the shake. For who is far off, the call. */
function entrance(tier: number) {
    const s = useGameStore.getState(), p = me();
    if (!inDragonFight(p.x, p.z)) { bossNotice('notice.bossAwakens', { boss: bossNameKey(tier) }); return; }
    runIsolatedEffects(bossEntranceBeat({
        notify: () => bossNotice('notice.bossAwakens', { boss: bossNameKey(tier) }),
        roar: () => s.playSpatialSound?.('roar', overLair(), ENTRANCE.roarRate, DRAGON_HEARD_M * 2),
        // The camera's own shake, never screenShake, which drives the red take-damage vignette.
        shake: () => s.triggerCameraShake?.(ENTRANCE.shakeWeight),
        bloom: () => s.triggerBloomSpike?.(ENTRANCE.bloomMs),
        hitstop: () => useGameStore.getState().triggerHitstop(ENTRANCE.hitstopMs),
    }));
}

/** How far from the dragon a player is still in the fight, m: from the dragon, for it does not always fight at its lair. */
const IN_IT_M = 120;
const inIt = ({ playerPosition: p }: Pick<GameState, 'playerPosition'>) => [bossCombat.position, den].some((at) => Math.hypot(p.x - at.x, p.z - at.z) < IN_IT_M);

/** The kill on this screen, and this player's share of it: every browser whose player was in the fight plays it. The leader is paid wherever
 *  they are, as for a mission a friend wins: it is their world's dragon. */
function slain(tier: number): Effect[] {
    const stats = bossTierStats(tier);
    const store = useGameStore.getState();
    // The first: a card across the sky says it fell, and what is left to do (game/story.ts).
    const first = tier === 0;
    // One who is far away, in a fight or a house of their own, is told in a line: their own game neither stops nor is covered.
    const here = !inSession() || inIt(store);
    const share: Effect[] = [
        ['grantXP', () => GameMethods.grantXP && GameMethods.grantXP(stats.xpReward, `${stats.name} Defeated!`)],
        ['heart', () => GameMethods.powers?.won('dragon')],
        ['loot', () => {
            for (const [item, qty] of stats.loot) store.addToInventory(item, qty);
            store.addNotification?.('notice.mobDropped', 'loot', { vars: { items: stats.loot.flatMap(([item, qty]) => Array<string>(qty).fill(item)) }, each: true });
        }],
    ];
    if (!here) return [['notify', () => { fellToFriends(tier); if (leadsWorld()) store.addNotification?.('mission.byFriend', 'quest'); }], ...share];
    return [
        ['notify', () => !first && bossNotice('notice.bossDefeated', { boss: bossNameKey(tier), xp: stats.xpReward })],
        ...share,
        // A freeze, then the slow motion from its end (game/slowMo.js), at most once per 10 s, and a flash.
        ['hitstop', () => useGameStore.getState().triggerHitstop(HITSTOP.boss)],
        ['slowmo', () => {
            const st = useGameStore.getState();
            const now = performance.now();
            // With friends in, nobody else's clock would slow with this one.
            if (!inSession() && slowMoAllowed(now, st.slowMoStart, st.juiceIntensity ?? 1)) st.triggerSlowMo(Math.max(now, st.hitstopUntil || 0));
        }],
        ['bloom', () => store.triggerBloomSpike && store.triggerBloomSpike(450)],
        // The dragon's fall is told once its death has played.
        ['victory', () => {
            if (!first) return;
            const left = PIECES.length - mended(store.missions), id = !left ? 'mission.dragon.fell' : left === 1 && !treasureTaken(store.missions) ? 'mission.dragon.fellFirst' : 'mission.dragon.fellEarly';
            afterItsDeath(() => { emit(EVENTS.victory); useGameStore.setState({ missionCard: { id, at: worldNow(), grand: true, prize: 'mission.dragon.crown' } }); });
        }],
    ];
}

const fellToFriends = (tier: number) => bossCall('notice.dragonFell', 'info', { boss: bossNameKey(tier) });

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
// The tier is the one this browser saw it fight at, and it pays once for each fight: the word came from another's browser. Only one who has
// been in the fight since it began is paid.
let fight: { tier: number; joined: boolean } | null = null;
useGameStore.subscribe((s) => {
    if (leadsWorld()) { fight = null; return; }
    if (!s.bossActive) return;
    const tier = s.bossTier || 0;
    if (fight?.tier !== tier) fight = { tier, joined: false };
    fight.joined ||= inIt(s);
});
on(EVENTS.dragonSlain, (tier) => {
    if (leadsWorld() || tier !== fight?.tier) return;
    const { joined } = fight;
    fight = null;
    if (joined) runBossKillEffects(slain(tier)); else fellToFriends(tier);
});

export const useBossSystem = (playerLevel: number) => {
    // THE STORE IS THE ENCOUNTER (deep audit 2026-10-30, lane L3). The hook selects it and writes it through
    // setBossEncounter, and keeps no copy. A copy seeded at mount and mirrored back reached the save, but no load re-read
    // it: a load into the mounted game left the old fight in the hook where no hit reached it
    // (AUDIT:softlocks:boss-hook-ignores-world-load), and the context-loss resume's mirror wrote the copy over the
    // world it had just loaded (DECISIONS 2026-10-31 item 250).
    const bossActive = useGameStore((s) => s.bossActive);
    // Never the health itself: App holds this hook, and would redraw at every blow. The dragon and its bar read it where they draw it.
    const standing = useGameStore((s) => s.bossHealth > 0);
    const bossDefeated = useGameStore((s) => s.bossDefeated);
    // QUEUE C3: the dragon returns, a tier stronger per kill (game/bossTier.js). Tier 0 is the original fight.
    // Every number that used to read BOSS_CONFIG — max health, XP, loot, name — reads the tier's stats.
    const bossTier = useGameStore((s) => s.bossTier || 0);
    const worldLoadedAt = useGameStore((s) => s.worldLoadedAt);
    const stats = useMemo(() => bossTierStats(bossTier), [bossTier]);
    // The lit shrines that ward the dragon (game/frontier.js shrineWard): its hits land harder and the bar says why.
    const shrinesLit = useGameStore((s) => shrineWard(s.litShrines?.length));
    const bossMaxHealth = stats.health;
    // Derived from the health, never stored (game/bossPersistence.js phaseForHealth). A phase the player's damage crosses
    // into is announced by damageBoss, so a load or a spawn at a phase's health announces nothing.
    const bossPhase = useGameStore((s) => phaseForHealth(s.bossHealth, bossMaxHealth));
    const bossPositionRef = useRef<Triple | null>(null);
    const wakeAt = (pos: Triple) => { bossPositionRef.current = pos; den.x = pos[0]; den.z = pos[2]; };
    // On a friend's screen it is drawn from here until the leader's first word on where it is (net/dragonFeed.js).
    if (bossActive && !bossPositionRef.current && !leadsWorld()) wakeAt(overLair());
    const bossSpawned = useRef(false);
    // Bumped by suspendEncounter: the arrival poll below is an effect that returned before arming its interval while a
    // fight was on, and resetting bossSpawned alone would not run it again.
    const [rearm, setRearm] = useState(0);
    // After a give-up the lair stays disarmed until the player has walked out of it: a player still standing there
    // would wake the fight on the next poll, and every wake retries a chunk that may never load (a tab left open
    // across a deploy), so the retries are bounded by arrivals, not by a timer.
    const lairDisarmed = useRef(false);
    // A suspended fight was already entered: its next wake resumes it without the entrance beat. So was a fight the page
    // loaded mid-way (game/bossPersistence.js enteredBefore).
    const resumeQuietly = useRef(enteredBefore(useGameStore.getState()));
    const stopDying = useRef<(() => void) | null>(null);
    useEffect(() => () => stopDying.current?.(), []);
    const bossKilledRef = useRef(false); // idempotency latch: kill side-effects fire EXACTLY once even if damageBoss is called twice in a frame (melee + spell) or the updater double-invokes under StrictMode
    const announced = useRef(0); // the tier whose return has been told of
    const toldItSleeps = useRef(false);

    // A world loaded into the mounted game (store loadWorldData bumps worldLoadedAt): the refs above are the loaded
    // world's, as a mount gives them, and the arrival poll re-arms. Every switch is a boot since lane L2, so at a boot the
    // hook mounts on the loaded world and this does not run; it keeps an in-place load correct if one returns. Declared
    // before the arrival poll, so a load that also changes the tier or the defeat resets the latch before the poll reads it.
    const loadSeen = useRef(worldLoadedAt);
    useEffect(() => {
        if (loadSeen.current === worldLoadedAt) return;
        loadSeen.current = worldLoadedAt;
        bossSpawned.current = false;
        lairDisarmed.current = false;
        announced.current = 0;
        bossKilledRef.current = false;
        bossPositionRef.current = null;
        resumeQuietly.current = enteredBefore(useGameStore.getState());
        setRearm((n) => n + 1);
    }, [worldLoadedAt]);


    // S9: the Shadow Dragon now AWAITS at the fixed Blight Heart lair (NOT a level-5 ambush at the player).
    // Once you are strong enough (level 5), poll for ARRIVAL at the lair (~24 blocks) -- the dragon awakens
    // when you REACH the foreshadowed, compass-marked destination. A useEffect keyed on [playerLevel] does
    // NOT re-fire as the player MOVES, so a poll is required to detect arrival. Transient store reads ->
    // Game-Loop-Isolation.
    //
    // C3 TIERS. Tier 0 keeps that rule exactly (level 5, and a won game never re-arms it). A slain tier
    // (defeated, tier >= 1) waits until bossCanReturn — RETURN_NIGHTS nights since the kill AND LEVEL_STEP
    // more levels — is announced ONCE when it becomes due, and wakes when the player walks back to the lair.
    //
    // WITH FRIENDS the level asked is that of whoever stands at the lair: a strong friend wakes it in a new host's world, and the
    // host alone does not. Each browser tells its own player that it is due.
    useEffect(() => {
        if (bossSpawned.current) return;
        if (bossTier === 0 && bossDefeated) return;
        const returns = bossTier > 0 && bossDefeated;
        /** Whether `p` is strong enough for it, and for one that was slain, whether its nights are over. */
        const meets = (p: Player) => {
            const s = useGameStore.getState(), level = p.self ? playerLevel : p.level ?? 1;
            // Its stone calls it at once (missions/rematch.ts); on its own it comes when its nights and levels are due.
            if (returns) return s.dragonCalled || bossCanReturn({ tier: bossTier, killNight: s.bossKillNight, nightCount: s.nightCount, level });
            return bossTier > 0 || level >= BOSS_BASE_LEVEL;
        };
        // A player qualifies for a fight, so its code downloads now, usually minutes before the arrival. A slain
        // tier waits for its return to be due, below; a disarmed lair waits for the player to walk out.
        let fetched = false;
        const fetch = () => { if (!fetched && !returns && !lairDisarmed.current && players().some(meets)) { fetched = true; preloadDragon(); } };
        fetch();
        const lair = blightHeartSite();
        const interval = setInterval(() => {
            if (bossSpawned.current || isWorldFrozenNow()) return;
            fetch();
            const due = !returns || players().some(meets);
            if (returns && due && announced.current !== bossTier && !useGameStore.getState().dragonCalled) {
                announced.current = bossTier;
                preloadDragon();
                bossNotice('notice.bossReturns', { boss: bossNameKey(bossTier) });
            }
            const there = players().filter((p) => p.alive && Math.hypot(p.x - lair.x, p.z - lair.z) <= LAIR_M), atLair = there.some(meets);
            // Whoever comes too early is told by their own page that it sleeps and until when, once each time they come.
            // Who sees it awake needs no telling as it lies slain before them, until they have been away.
            if (useGameStore.getState().bossActive) toldItSleeps.current = true;
            else if (atLair || !players().some((p) => p.self && Math.hypot(p.x - lair.x, p.z - lair.z) <= LEFT_M)) toldItSleeps.current = false;
            else if (!toldItSleeps.current && there.some((p) => p.self)) {
                toldItSleeps.current = true;
                const level = BOSS_BASE_LEVEL + (returns ? LEVEL_STEP * bossTier : 0);
                if (playerLevel < level) bossCall('notice.dragonSleeps', 'info', { level }); else bossCall('notice.dragonSleeps.nights', 'info');
            }
            if (!leadsWorld() || !due) return;
            if (lairDisarmed.current) {
                // Walking out re-arms it, and the chunk is fetched again then, ahead of the return.
                if (!anyPlayerWithin(lair.x, lair.z, LAIR_M)) { lairDisarmed.current = false; preloadDragon(); }
                return;
            }
            if (!atLair) return;
            bossSpawned.current = toldItSleeps.current = true;
            const quiet = resumeQuietly.current;
            resumeQuietly.current = false;
            wakeAt(overLair());
            if (!quiet) entrance(bossTier);
            // A RETURN starts a fresh fight at its tier's health (the slain tier sat at 0, defeated). A fight
            // restored by a reload is NOT a return — it is re-placed at the lair with the HP it was saved at
            // (review 2026-09-22: keyed on the tier alone, a reload refilled every wounded return fight).
            if (bossTier > 0 && bossDefeated) {
                bossKilledRef.current = false;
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
        else if (bossActive && bossPhase > was.phase && isHere()) bossNotice(bossPhase === 1 ? 'notice.bossPhase2' : 'notice.bossPhase3');
    }, [bossActive, bossPhase, bossTier, stats]);

    // The dragon's chunk could not be loaded after every retry (dragon/loader.ts), or nobody is left at the lair (the
    // watch below): the fight is SUSPENDED, not lost. The bar, the music and the mood end through bossActive's own effects,
    // the HP and the tier stay in the store (the save writes them), and the lair re-arms once the player has walked out of
    // it, so the next arrival tries the chunk again and resumes the same fight at the saved HP, without a second entrance.
    const suspendEncounter = useCallback(() => {
        bossSpawned.current = false;
        lairDisarmed.current = true;
        resumeQuietly.current = true;
        writeEncounter({ active: false });
        setRearm((n) => n + 1);
    }, []);

    // THE FIGHT IS HELD AT ITS LAIR. Everyone there has fallen or gone: it follows nobody home (dragon/Dragon.tsx turns
    // it round), and after LEAVES_MS it is over, its health kept, until somebody walks back in.
    useEffect(() => {
        if (!bossActive) return undefined;
        let since = null;
        const interval = setInterval(() => {
            if (!leadsWorld() || isWorldFrozenNow() || !useGameStore.getState().bossActive) return;
            if (dragonPrey()) { since = null; return; }
            since ??= worldNow();
            if (worldNow() - since < LEAVES_MS) return;
            suspendEncounter();
            bossCall('notice.dragonLeaves', 'info');
            net.tell?.('notice.dragonLeaves', 'info');
        }, 500);
        return () => clearInterval(interval);
    }, [bossActive, suspendEncounter]);

    // B2h: the damage only computes the new health; the kill's side effects run in the post-commit effect below, so a
    // throwing reward cannot void the win. It reads the store at the call, so two hits in one frame (melee and a spell)
    // both land, and the second sees the first's health. `source` is the damage source CombatSystem uses
    // (combat/damageSource.js): the player's hits take the riposte while the dragon is staggered (game/bossCombat.js
    // bossDamage), an ally's or a hazard's never do. The phase a hit crosses into is announced here, where the player
    // caused it, read off the same phaseForHealth the bar uses.
    const damageBoss = useCallback((amount: number, source: DamageSource = 'player', mine = true) => {
        const s = useGameStore.getState();
        if (!s.bossActive || !(s.bossHealth > 0)) return;
        if (mine && isPlayerSource(source)) amount *= glassDealt(s);
        // Its health is the leader's to count: the blow goes there, and the bar falls when the count comes back.
        if (!leadsWorld()) { act('dragon.hit', { d: amount, s: isPlayerSource(source) ? source : 'ally' }); return; }
        const max = bossTierStats(s.bossTier || 0).health;
        const now = worldNow();
        const worth = wardedDamage(bossDamage(amount, source, bossCombat, now), s.litShrines?.length) / (bossHide(blowsOf(s, players().filter((p) => p.alive))) * eased(s.fellTo.dragon));
        // One moment of blows breaks one plate of its hide at most, as with every great one (game/greatOnes.ts); the rest shakes it.
        const { through, rang, cracked } = throughPlate(bossCombat, worth / max, s.bossHealth / max, now), dealt = through * max;
        if (cracked) GameMethods.dragonPlate?.(now);
        const was = phaseForHealth(s.bossHealth, max);
        const health = Math.round(applyBossDamage(s.bossHealth, dealt).newHealth * 100) / 100;
        if (health < s.bossHealth) { bossCombat.hitAt = worldNow(); strainBoss(bossCombat, through + rang * 0.3, now); }
        writeEncounter({ health });
        const phase = phaseForHealth(health, max);
        if (phase > was) {
            bossCombat.enraged = true;
            if (!isHere()) return;
            if (phase === 1) bossNotice('notice.bossPhase2');
            else if (phase === 2) bossNotice('notice.bossPhase3');
        }
    }, []);

    // B2h: the boss-kill beat. Fires ONCE (bossKilledRef latch) when health reaches 0, AFTER the health
    // commit — never inside a setState updater. Each effect runs in ISOLATION and the WIN LATCH runs LAST,
    // so a throwing reward (grantXP, loot) cannot prevent markGameWon. This is the game's win; it must not
    // be strandable by a reward that throws.
    useEffect(() => {
        if (!bossActive || standing || bossKilledRef.current || !leadsWorld()) return;
        bossKilledRef.current = true;
        runBossKillEffects([
            // The slain dragon stays drawn while it dies: set in the same batch as 'deactivate', so React never commits a
            // frame with the dragon gone.
            ['dying', () => {
                useGameStore.setState({ dragonDying: true });
                stopDying.current?.();
                stopDying.current = afterItsDeath(() => useGameStore.setState({ dragonDying: false }));
            }],
            ['deactivate', () => writeEncounter({ active: false })],
            ['defeated', () => { useGameStore.setState({ dragonCalled: false }); writeEncounter({ defeated: true }); }],
            ...slain(bossTier),
            // C3: the next dragon is a tier stronger, and its return is counted from TONIGHT. Before the win
            // latch, isolated like every effect here, so a throwing reward cannot strand the tier either.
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
            // Wake the dragon at a place, at a phase's health (tests/e2e/coop.spec.js, scripts/play/_scenes.js).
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

    // THE LOOKBOOK'S DRAGON (DECISIONS 2026-10-30 item 122): the production build's one way to wake the dragon without
    // the fight's level and lair gates, installed only when the page URL carries ?lookbook=1 (render/lookbookState.js
    // parseLookbookParam), so the game a player loads has no spawn seam. The lookbook probe shoots the fight on a real
    // GPU through it; its `dragon()` holds the pose.
    useEffect(() => {
        if (typeof window === 'undefined' || !parseLookbookParam(window.location?.search)) return undefined;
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

    // Whether this player is in the fight, as they come and go: whatever shows it on this page asks `dragonHere`, since the fight itself is the world's.
    useEffect(() => {
        const look = () => { const here = isHere(); if (here !== useGameStore.getState().dragonHere) useGameStore.setState({ dragonHere: here }); };
        look();
        if (!bossActive) return undefined;
        const interval = setInterval(look, 500);
        return () => clearInterval(interval);
    }, [bossActive]);
    const dragonHere = useGameStore((s) => s.dragonHere);

    // A5 dangerLevel bridge: a Shadow Dragon that fights this player drives the obsidian danger mood
    // (dangerLevel=2 -> moodTarget=2 -> the obsidian atmosphere/grade), cleared to 0 on
    // defeat/despawn. Without this, nothing in prod ever writes dangerLevel, so the
    // boss-obsidian signature mood never fired in real play (S1-audit A5 gap).
    useEffect(() => {
        useGameStore.getState().setDangerLevel(dragonHere ? 2 : 0);
    }, [dragonHere]);

    return {
        bossActive, bossMaxHealth, bossPositionRef,
        bossDefeated, bossPhase, damageBoss,
        bossTier, bossName: stats.name, shrinesLit,
    };
};
