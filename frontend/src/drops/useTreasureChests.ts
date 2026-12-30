// useTreasureChests.ts: the chests that lie about: where they come up, and what opening one gives.
//
// With friends a chest lies in one place for everyone near it, and each opens it for themselves, as a shrine's: nobody kneels to nothing, and
// nobody comes too late. The browser that fills the land with monsters (net/mobSync.ts spawnsHere) puts them down there.
import { useCallback, useEffect, useRef, useState } from 'react';
import { CHEST_LOOT, type ChestLoot } from '../data/lootTables.ts';
import { landmarkStanding } from '../world/landmarkField.ts';
import { resolveChestHeights } from './chestHeights.ts';
import { CHEST_BOARD_MAX, CHEST_CAP, countNearChests, nearestChest, retireFarChests } from '../game/chestBoard.ts';
import { simStream } from '../game/simRandom.ts';
import { isWorldFrozenNow } from '../game/worldClock.ts';
import { GameMethods } from '../GameMethods.ts';
import type { GameState, ShrineKey } from '../store/gameState.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { EVENTS, emit, on } from '../game/eventBus.ts';
import { mayAgain } from '../net/gentle.ts';
import { act, inSession, isNumber, net, onAct, worldHears } from '../net/role.ts';
import { me } from '../net/players.ts';
import type { Triple } from '../types/place.ts';
import { outpostDistance } from '../world/homeAnchor.ts';
import { altarOf, chestFloor, outOfReach } from '../world/chestSpot.ts';
import { FIRST_CHEST } from '../world/hubLayout.ts';
import { nearestLandmark } from '../world/shrines.ts';
import { zoneTier } from '../world/zoneTier.ts';

/** Which chests are told of, and heard of, m. */
const TOLD_M = 90;
/** How often one comes up, ms. */
const EVERY_MS = 30000;
const laid = new Set<string>();
onAct('drops.chest', (a, by) => {
    const { x, z } = a ?? {};
    if (!isNumber(x) || !isNumber(z) || !Number.isInteger(x) || !Number.isInteger(z) || Math.hypot(x - by.x, z - by.z) >= TOLD_M * 2) return;
    // Told again it is no new one. New ones come no faster than the game lays them, whatever a friend's page says.
    const key = `${x}_${z}`;
    if (!laid.has(key) && !mayAgain(`chest ${by.id}`, EVERY_MS * CHEST_CAP * 0.9, CHEST_CAP)) return;
    if (laid.size > 400) laid.clear();
    laid.add(key);
    emit(EVENTS.chestLies, x, z, by.id);
});

type Chest = GameState['treasureChestsList'][number];

const LOOT = simStream('loot');
const CHEST_PLACE = simStream('chest-place');

/** The top of the ground at (x, z), or a height to wait at until its chunk is in (drops/chestHeights.ts). */
function standsAt(x: number, z: number) {
    const h = levelAt(x, z);
    return h !== null ? { y: h + 1, resolved: true } : { y: 15, resolved: false };
}
const levelAt = (x: number, z: number) => chestFloor(x, z, useGameStore.getState().getMobGroundLevel?.(x, z));
/** One nobody could open would hold one of the few places for as long as the player is near it. */
function lost(x: number, z: number) {
    const level = useGameStore.getState().getMobGroundLevel;
    return outOfReach(x, z, level?.(x, z), level?.(x, z, true));
}

export const useTreasureChests = () => {
    const addNotification = useGameStore(state => state.addNotification);
    const [chests, setChests] = useState<Chest[]>([]);
    const [openedChestIds, setOpenedChestIds] = useState(new Set<number>());
    const chestId = useRef(0), first = useRef(-1);
    // live mirrors so the mount-once spawner interval reads current counts without resetting its cadence (#41)
    const chestsRef = useRef(chests); chestsRef.current = chests;
    const openedRef = useRef(openedChestIds); openedRef.current = openedChestIds;

    // The chests that friends' browsers tell of, each by its place and once: one this player has opened does not come back.
    const known = useRef(new Set<string>());
    useEffect(() => on(EVENTS.chestLies, (x, z, by) => {
        const p = useGameStore.getState().playerPosition, key = `${x}_${z}`;
        if (by === me().id || known.current.has(key) || Math.hypot(x - p.x, z - p.z) > TOLD_M * 2 || countNearChests(chestsRef.current, openedRef.current, p) >= CHEST_BOARD_MAX || lost(x, z)) return;
        known.current.add(key);
        const { y, resolved } = standsAt(x, z);
        setChests(prev => [...prev, { id: chestId.current++, position: [x, y, z], opened: false, resolved }]);
    }), []);

    // Generate chest near player periodically
    useEffect(() => {
        const interval = setInterval(() => {
            if (isWorldFrozenNow()) return;
            const playerPos = useGameStore.getState().playerPosition;
            if (!playerPos) return;
            // A friend may have come since they were put down: said again, and heard once.
            const tell = ([x, , z]: Triple) => { if (inSession() && Number.isInteger(x) && Number.isInteger(z)) act('drops.chest', { x, z }, me()); };
            for (const c of chestsRef.current) if (!c.shrine && !openedRef.current.has(c.id) && Math.hypot(c.position[0] - playerPos.x, c.position[2] - playerPos.z) < TOLD_M) tell(c.position);
            if (worldHears('drops.chest') && net.spawnsHere?.() === false) return; // a friend beside this player puts them down for both

            // Max CHEST_CAP chests at a time IN REACH: one the player walked away from does not hold a slot (game/chestBoard.js)
            if (countNearChests(chestsRef.current, openedRef.current, playerPos) >= CHEST_CAP) return;

            // Random position 20-60 blocks from player.
            const angle = CHEST_PLACE() * Math.PI * 2;
            const dist = 20 + CHEST_PLACE() * 40;
            const x = Math.round(playerPos.x + Math.cos(angle) * dist);
            const z = Math.round(playerPos.z + Math.sin(angle) * dist);
            if (outpostDistance(x, z) < 2.5 || lost(x, z)) return; // none in a house, on the square or in the sea: the next comes in its turn

            const { y, resolved } = standsAt(x, z);

            const newChest: Chest = {
                id: chestId.current++,
                position: [x, y, z],
                opened: false,
                resolved,
            };

            known.current.add(`${x}_${z}`);
            setChests(prev => [...prev, newChest]);
            tell(newChest.position);
        }, EVERY_MS);

        return () => clearInterval(interval);
    }, []); // mount-once: the 30s cadence must NOT reset on every chest spawn/open (live counts via refs above)

    // Spawn initial chest near player
    useEffect(() => {
        const { playerPosition: playerPos, firstChestOpened } = useGameStore.getState();
        if (playerPos && chests.length === 0 && !firstChestOpened) {
            const angle = CHEST_PLACE() * Math.PI * 2;
            const home = Math.hypot(playerPos.x, playerPos.z) < 25; // in the village it lies by the road, not in a wall
            const x = home ? FIRST_CHEST.x : playerPos.x + Math.cos(angle) * 15;
            const z = home ? FIRST_CHEST.z : playerPos.z + Math.sin(angle) * 15;
            if (!home && lost(x, z)) return;

            known.current.add(`${x}_${z}`);
            const { y, resolved } = standsAt(x, z);

            first.current = chestId.current++;
            setChests([{ id: first.current, position: [x, y, z], opened: false, resolved }]);
        }
        // ONCE A WORLD, AND NOT ONCE A PAGE: the board is no part of a save, so every reload found it empty and lay the chest there again, full.
        // DEPS ARE [] AND THAT IS THE REST OF THE FIX. They used to be [chests.length], which reads as "spawn one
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
    // once-per-shrine. ONCE PER SHRINE, PER WORLD: opening its chest records the shrine as rewarded in the store (saved with the
    // world), and a rewarded shrine spawns none again; the ref is the board's own record that a chest for the shrine is
    // on it, which dies with the board. A chest left shut is owed after a reload, and comes back once.
    // Game-Loop-Isolation: setInterval + transient getState reads, not a useFrame subscription.
    const shrineChestsSpawned = useRef(new Set<string>());
    useEffect(() => {
        const interval = setInterval(() => {
            if (isWorldFrozenNow()) return;
            const playerPos = useGameStore.getState().playerPosition;
            if (!playerPos) return;
            const s = nearestLandmark(playerPos.x, playerPos.z);
            if (!s) return;
            if (Math.hypot(playerPos.x - s.worldX, playerPos.z - s.worldZ) > 12 || landmarkStanding(s).kind === 'loft') return; // that one's stands on top (missions/secrets/loft.ts)
            const key = `${s.cx}_${s.cz}`;
            // A dark shrine keeps its chest until somebody has lit it (night/shrineHold.ts): what lies there is what the fight was for.
            if (s.type === 0 && !useGameStore.getState().litShrines.includes(key)) return;
            if (shrineChestsSpawned.current.has(key) || useGameStore.getState().rewardedShrines.includes(key)) return;
            shrineChestsSpawned.current.add(key);

            const altar = altarOf(key as ShrineKey), { y, resolved } = altar ? { y: altar.y + 1, resolved: true } : standsAt(s.worldX, s.worldZ);
            // EXEMPT from the periodic spawner's 5-cap: a guaranteed, once-per-shrine reward.
            setChests(prev => [...prev, { id: chestId.current++, position: [s.worldX, y, s.worldZ], opened: false, resolved, shrine: true, shrineKey: key }]);
        }, 3000);
        return () => clearInterval(interval);
    }, []);

    // Check if player is near a chest (Strict 3D Proximity)
    const checkChestProximity = useCallback(() => {
        const playerPos = useGameStore.getState().playerPosition;
        if (!playerPos) return null;

        return nearestChest(chests.filter((c) => !openedChestIds.has(c.id)), playerPos);
    }, [chests, openedChestIds]);

    // Open a chest
    const openChest = useCallback((chestIdToOpen: number) => {
        setOpenedChestIds(prev => new Set([...prev, chestIdToOpen]));
        if (chestIdToOpen === first.current) useGameStore.setState({ firstChestOpened: true });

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

        // The latch and the lid; and out of a shrine's, whose things go straight into the bag, its light a moment behind them.
        const play = () => useGameStore.getState().playSpatialSound;
        play()?.('crate', position, 1, 16);
        if (paid) setTimeout(() => play()?.('rareDrop', position, 1, 30, false), 380);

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
            // Identity-preserving: returns the SAME array when nothing resolved, so a no-op tick does
            // not mint a new React state value and re-render every consumer once every 3 seconds forever.
            // One whose ground turns out to be a tree's crown gives its place back.
            setChests(prev => {
                const kept = prev.filter(c => c.resolved || c.shrine || !lost(c.position[0], c.position[2]));
                return resolveChestHeights(kept.length === prev.length ? prev : kept, levelAt).chests;
            });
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
        useGameStore.setState({ treasureChestsList: chests.filter(c => !openedChestIds.has(c.id)) });
    }, [checkChestProximity, openChest, chests, openedChestIds]);

    return { chests, openedChestIds, checkChestProximity, openChest };
};
