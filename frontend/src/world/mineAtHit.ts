// The MINE verb's executor and the payment for a removed block. Terrain.jsx owns the build ray and the terrain worker and
// hands the worker's posts in; the rest lives here so the unit suite drives the same function the verb router calls
// (tests/gates/build-tools-table-gates.test.jsx, tests/gates/build-tools-worker-gates.test.js).
import { useGameStore } from '../store/useGameStore.jsx';
import { blockForId, idForBlock, type BlockName } from './blockIds.ts';
import { buildFootprint } from '../game/buildFootprint.js';
import { chunkOf, CHUNK_SIZE } from './chunkLayout.ts';
import { chop } from './chop.ts';
import { strikeOre } from './caves/strike.ts';
import { breakThing, grownAt } from './breakThings.ts';
import { recordingAtClick, editsOwed, takeOwedDrop } from './cellEdits.ts';
import { notifyCommon, notifyDenied } from '../store/denyToast.ts';
import { GameMethods } from '../GameMethods.ts';
import { newTake, pay, recordTaken, undone, type TakeId } from './handPay.ts';
import { net } from '../net/company.ts';
import type { BuildRayHit } from './buildRay.ts';
import type { EditCells } from './cellEdits.ts';
import type { BrokenBlock, ToLand } from './landMessages.ts';
import type { GameState } from '../store/gameState.ts';
import type { Point } from '../types/place.ts';

/** The break sound, at a place in the world; `block` is what broke (SoundManager.jsx playBlockBreak). */
type PlayBreak = (at: Point, block: number) => void;

/**
 * A lone removal's `block_broken` (world/cellEdits.ts `heard`): the single mine's is paid as the block it took (a chest as
 * the chest it was), counted once toward Miner and Deep Digger and heard where the block was. Any other removal, the
 * dragon's smash, pays, counts and sounds nothing: no player asked for it.
 */
export function creditBrokenBlock(payload: Omit<BrokenBlock, 'color'>, playBreak?: PlayBreak | null) {
    if (payload.source !== 'player') return;
    const store = useGameStore.getState(), block = payload.drop === 'chest' ? 'chest' : blockForId(payload.blockType);
    if (block) pay(payload.take, block, 1);
    if (undone(payload.take)) return;
    playBreak?.({ x: payload.x + 0.5, y: payload.y + 0.5, z: payload.z + 0.5 }, payload.blockType);
    store.onBlockBreak?.();
}

const NOTHING = { tree: null, thing: null };
type Hit = Pick<BuildRayHit, 'hitPoint' | 'normal' | 'targetedX' | 'targetedY' | 'targetedZ' | 'targetCoords'> & { onGrown?: boolean; ore?: BuildRayHit['ore']; sapling?: BuildRayHit['sapling'] };

/**
 * Takes what the build ray met, by the worker's postMessage and its batched edit (world/cellEdits.ts). `playBreak` is the
 * Delete Tool's break sound (the single mine's is played by creditBrokenBlock, on the worker's block_broken). Answers how
 * many blocks the verb asked the worker to remove: the Delete Tool's, once the worker has said which it took; the single
 * mine's at once, since it is paid when its block_broken arrives, not by this answer.
 */
export function mineAtHit(h: Hit | null, { post, editCells, playBreak }: { post(msg: ToLand): void; editCells: EditCells; playBreak?: PlayBreak }): Promise<number> {
    if (!h) return Promise.resolve(0);
    const store = useGameStore.getState();
    if (store.buildingMode === 'delete') return mineFootprint(h, store, editCells, playBreak);

    const tx = h.targetedX;
    const ty = h.targetedY;
    const tz = h.targetedZ;

    if (net.common?.(tx, tz, h.onGrown || h.sapling ? undefined : ty)) { notifyCommon(tx, tz, true); return Promise.resolve(0); }
    if (ty <= 0) { notifyDenied('world-floor'); return Promise.resolve(0); }
    // A mission's stone (missions/) never gives. A block the player put where its sand or its crust was is theirs to take.
    let ward = GameMethods.mission?.ward(tx, ty, tz);
    if (ward !== 'stone' && (store.worldBlocks?.get(h.targetCoords) ?? 0) > 0) ward = null;
    if (ward && ward !== 'soft') {
        notifyDenied(ward !== 'crack' ? 'old-stone' : GameMethods.hasPower?.('toll') ? 'crusted-toll' : 'crusted-stone');
        return Promise.resolve(0);
    }
    if (ward) return digSoft({ x: tx, y: ty, z: tz }, h, store, editCells, playBreak);

    if (h.ore) {
        strikeOre(h.ore, h.hitPoint, { post, play: playBreak });
        return Promise.resolve(1);
    }
    const { tree, thing } = h.sapling ? { tree: h.sapling, thing: null } : h.onGrown ? grownAt({ x: tx, y: ty, z: tz }, h.hitPoint) : NOTHING;
    if (tree) {
        chop(tree, h.hitPoint, { post, play: playBreak });
        return Promise.resolve(1);
    }
    if (thing) {
        breakThing(thing, h.hitPoint, { post, play: playBreak });
        return Promise.resolve(1);
    }

    const cx = chunkOf(tx);
    const cz = chunkOf(tz);
    const lx = tx - cx * CHUNK_SIZE;
    const lz = tz - cz * CHUNK_SIZE;

    // Paid, counted toward Miner and Deep Digger and heard when the worker says what it broke (creditBrokenBlock), never at
    // the click: a second click before the rebuilt trimesh lands aims at the cell this one emptied and breaks nothing. A
    // chest's voxel is wood and its record is deleted below, before the answer, so what it is owed is said here; a chest
    // still owed its placement's answer has no record yet, and the batch says so (world/cellEdits.ts takeOwedDrop).
    const owedDrop = takeOwedDrop(`${tx}_${ty}_${tz}`);
    // A friend's can be known here before its block is: then the click is on something else, this player's own maybe.
    const stands = !!store.chests?.has(h.targetCoords) && store.worldBlocks.get(h.targetCoords) === idForBlock('chest'), chest = stands || owedDrop === 'chest', take = newTake();
    post({ type: 'update_block', payload: { cx, cz, x: lx, y: ty, z: lz, blockType: 0, source: 'player', drop: chest ? 'chest' : undefined, take } });

    // Recorded at the click: a placement of this cell still waiting on the worker must not record its block over this.
    recordingAtClick([`${tx}_${ty}_${tz}`], take);
    recordTaken(new Map([[`${tx}_${ty}_${tz}`, take]]));

    if (stands && !undone(take)) {
        const newChests = new Map(store.chests);
        newChests.delete(h.targetCoords);
        useGameStore.setState({ chests: newChests });
    }
    return Promise.resolve(1);
}

/** A pick into a mission's packed sand: the sand round the cell gives way with it, so a buried stair is a minute's digging
 *  and not five. One sound and one Miner count a click, and the sand is the player's. */
function digSoft(cell: Point, h: Hit, store: GameState, editCells: EditCells, playBreak?: PlayBreak): Promise<number> {
    const cells = GameMethods.mission?.softCells(cell, store.worldBlocks) ?? [cell];
    return takeBatch(cells, h, editCells, playBreak);
}

/**
 * The Delete Tool's left-click (DECISIONS 2026-10-31 items 233 and 271): the blocks the player placed in its footprint,
 * grown into the face the ray hit, removed in one batch and each paid back as itself from the worker's answer.
 * Generated ground, ore and water are left: a build tool takes back what was built, and a 64-block harvest a click is
 * the pickaxe's job done 64 times over. A chest is never sent, empty or not: it cost eight wood and pays back one. One
 * break sound and one Miner count per click, none when nothing was taken.
 */
function mineFootprint(h: Hit, store: GameState, editCells: EditCells, playBreak?: PlayBreak): Promise<number> {
    const target = { x: h.targetedX, y: h.targetedY, z: h.targetedZ };
    const footprint = buildFootprint('delete', store.buildSize || 1, target, h.normal);
    const own = (k: string) => (store.worldBlocks.get(k) ?? 0) > 0 && !(store.chests && store.chests.has(k));
    const cells = footprint.filter((c) => c.y > 0 && own(`${c.x}_${c.y}_${c.z}`));
    // Said, or a click on the ground reads as a dead tool. The notice states the rule, not a verdict on the block: the
    // footprint may hold a chest the player placed, which is never taken. Not while an answer is owed either: a block
    // placed a moment ago is not in the record yet, so the click may be on one the player placed.
    if (cells.length === 0) { if (!editsOwed()) notifyDenied('delete-rule'); return Promise.resolve(0); }
    return takeBatch(cells, h, editCells, playBreak);
}

/** Takes these cells in one batch, and answers how many went: paid by the block (an ore drops its ore, world/blockIds.ts) and recorded when the worker
 *  says so, with one break sound and one Miner count. */
function takeBatch(cells: readonly Point[], h: Hit, editCells: EditCells, playBreak?: PlayBreak): Promise<number> {
    return new Promise((resolve) => {
        editCells({ blockType: 0, cells }, (applied, recordable = applied, broken = [], over = NONE) => {
            if (applied.length === 0) { resolve(0); return; }
            // A take for each kind of block, of one bag write: a friend may have been first at one of its cells and not at the others.
            const was = new Map(broken.map((b) => [keyOf(b), blockForId(b.blockType)])), kinds = new Map<BlockName | null | undefined, { take: TakeId; n: number }>();
            const taken = new Map<string, TakeId>();
            for (const i of recordable) {
                const key = keyOf(cells[i]), block = was.get(key), kind = kinds.get(block) ?? { take: newTake(), n: 0 };
                kind.n += 1;
                kinds.set(block, kind);
                taken.set(key, kind.take);
            }
            for (const [i, take] of over) { const block = was.get(keyOf(cells[i])); if (block) pay(take, block, 1); }
            for (const [block, { take, n }] of kinds) if (block) pay(take, block, n);
            recordTaken(taken);
            playBreak?.(h.hitPoint, broken[0]?.blockType);
            useGameStore.getState().onBlockBreak?.();
            resolve(applied.length);
        });
    });
}
const NONE: ReadonlyMap<number, TakeId> = new Map();
const keyOf = (c: Point) => `${c.x}_${c.y}_${c.z}`;
