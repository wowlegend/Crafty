// useTreasureChests.ts: the chests that lie about: where they come up, and what opening one gives.
import { useCallback, useEffect, useRef, useState } from 'react';
import { CHEST_LOOT } from '../data/lootTables.ts';
import { resolveChestHeights } from './chestHeights.ts';
import { CHEST_CAP, chestInReach, countNearChests, retireFarChests } from '../game/chestBoard.ts';
import { simStream } from '../game/simRandom.ts';
import { isWorldFrozenNow } from '../game/worldClock.ts';
import { GameMethods } from '../GameMethods.ts';
import type { GameState } from '../store/gameState.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import type { Triple } from '../types/place.ts';
import { outpostDistance } from '../world/homeAnchor.ts';
import { FIRST_CHEST } from '../world/hubLayout.ts';
import { nearestLandmark } from '../world/shrines.ts';
import { zoneTier } from '../world/zoneTier.ts';

type Chest = GameState['treasureChestsList'][number];

const LOOT = simStream('loot');
const CHEST_PLACE = simStream('chest-place');

/** The top of the ground at (x, z), or a height to wait at until its chunk is in (drops/chestHeights.ts). */
function standsAt(x: number, z: number) {
    const h = useGameStore.getState().getMobGroundLevel?.(x, z);
    return typeof h === 'number' && !isNaN(h) ? { y: h + 1, resolved: true } : { y: 15, resolved: false };
}

export const useTreasureChests = () => {
    const addNotification = useGameStore(state => state.addNotification);
    const [chests, setChests] = useState<Chest[]>([]);
    const [openedChestIds, setOpenedChestIds] = useState(new Set<number>());
    const chestId = useRef(0);
    // For the intervals, which are set once: started anew at every chest they would never come round.
    const chestsRef = useRef(chests); chestsRef.current = chests;
    const openedRef = useRef(openedChestIds); openedRef.current = openedChestIds;

    // One comes up near the player every half minute.
    useEffect(() => {
        const interval = setInterval(() => {
            if (isWorldFrozenNow()) return;
            const playerPos = useGameStore.getState().playerPosition;
            if (!playerPos) return;

            if (countNearChests(chestsRef.current, openedRef.current, playerPos) >= CHEST_CAP) return;

            const angle = CHEST_PLACE() * Math.PI * 2;
            const dist = 20 + CHEST_PLACE() * 40;
            const x = playerPos.x + Math.cos(angle) * dist;
            const z = playerPos.z + Math.sin(angle) * dist;
            if (outpostDistance(x, z) < 2.5) return; // none in a house or on the square: the next comes in its turn

            const { y, resolved } = standsAt(x, z);
            setChests(prev => [...prev, { id: chestId.current++, position: [x, y, z], opened: false, resolved }]);
        }, 30000);
        return () => clearInterval(interval);
    }, []);

    // The first is there from the start. Once, whatever becomes of it: one for every empty board was a farm nobody had to move for.
    useEffect(() => {
        const playerPos = useGameStore.getState().playerPosition;
        if (playerPos) {
            const angle = CHEST_PLACE() * Math.PI * 2;
            const home = Math.hypot(playerPos.x, playerPos.z) < 25; // in the village it lies by the road, not in a wall
            const x = home ? FIRST_CHEST.x : playerPos.x + Math.cos(angle) * 15;
            const z = home ? FIRST_CHEST.z : playerPos.z + Math.sin(angle) * 15;

            const { y, resolved } = standsAt(x, z);

            setChests([{ id: chestId.current++, position: [x, y, z], opened: false, resolved }]);
        }
    }, []);

    // One waits at every landmark the player reaches, over the cap, once a world: opening it records the shrine as rewarded in the store. One
    // left shut is owed after a reload.
    const shrineChestsSpawned = useRef(new Set<string>());
    useEffect(() => {
        const interval = setInterval(() => {
            if (isWorldFrozenNow()) return;
            const playerPos = useGameStore.getState().playerPosition;
            if (!playerPos) return;
            const s = nearestLandmark(playerPos.x, playerPos.z);
            if (!s) return;
            if (Math.hypot(playerPos.x - s.worldX, playerPos.z - s.worldZ) > 12) return;
            const key = `${s.cx}_${s.cz}`;
            if (shrineChestsSpawned.current.has(key) || useGameStore.getState().rewardedShrines.includes(key)) return;
            shrineChestsSpawned.current.add(key);

            const { y, resolved } = standsAt(s.worldX, s.worldZ);
            setChests(prev => [...prev, { id: chestId.current++, position: [s.worldX, y, s.worldZ], opened: false, resolved, shrine: true, shrineKey: key }]);
        }, 3000);
        return () => clearInterval(interval);
    }, []);

    const openChest = useCallback((chestIdToOpen: number) => {
        setOpenedChestIds(prev => new Set([...prev, chestIdToOpen]));

        const chest = chests.find(c => c.id === chestIdToOpen);
        const position: Triple = chest ? chest.position : [0, 15, 0];

        const loot = CHEST_LOOT.filter((item) => LOOT() < item.chance);
        if (loot.length === 0) loot.push(CHEST_LOOT[0]);

        // A shrine's pays more the further out it stands, from the rarer half of the table.
        if (chest && chest.shrine) {
            const tier = zoneTier(chest.position[0], chest.position[2]);
            const pool = CHEST_LOOT.slice(Math.floor(CHEST_LOOT.length / 2));
            for (let i = 0; i < 1 + tier; i++) {
                loot.push(pool[Math.floor(LOOT() * pool.length)] || CHEST_LOOT[0]);
            }
        }

        // What picking one up pays. A token's own XP is paid when it is used (ui/menu/GearPage.tsx).
        const PICKUP_XP = 10;
        const paid = chest && chest.shrineKey;
        if (paid) {
            // Straight into the bag, and before the record that the shrine has paid: a drop is in no save, and a page closed over it would
            // leave the record and lose the loot.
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

        useGameStore.getState().onChestOpen?.();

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

    useEffect(() => {
        const interval = setInterval(() => {
            const { getMobGroundLevel, playerPosition } = useGameStore.getState();
            if (getMobGroundLevel) setChests(prev => resolveChestHeights(prev, getMobGroundLevel));
            if (playerPosition) setChests(prev => retireFarChests(prev, openedRef.current, playerPosition));
        }, 3000);
        return () => clearInterval(interval);
    }, []);

    useEffect(() => {
        const shut = chests.filter(c => !openedChestIds.has(c.id));
        useGameStore.setState({
            treasureChestsList: shut,
            openNearbyChest: () => { const chest = shut.find(c => chestInReach([c], useGameStore.getState().playerPosition)); return chest ? openChest(chest.id) : null; },
        });
    }, [openChest, chests, openedChestIds]);

    return { chests, openedChestIds, openChest };
};
