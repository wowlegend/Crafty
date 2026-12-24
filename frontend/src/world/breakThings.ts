// breakThings.ts: the pick on what lies on the land: a boulder, a fallen log, an old stump (world/coverProps.ts places them).
// A click on one is a blow: chips, a knock, and with the last it comes apart and pays what it was made of. What is kept is
// one edit, a cell of air recorded where air is, over the ground it stood on (`brokenAt`): the save, a friend and the
// worker, which leaves the thing out from then on, all read it as they read any other.
import { GameMethods } from '../GameMethods.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { BLOCK_ID, type BlockName } from './blockIds.ts';
import { isDown, showsBlow, strikes } from './blows.ts';
import { chunkOf, CHUNK_SIZE } from './chunkLayout.ts';
import { treeAtCell, type Standing } from './chop.ts';
import { brokenAt, COVER_KIND as K, PROP_STRIDE } from './coverKinds.ts';
import { SOLIDS } from './coverSolids.ts';
import { loadedCover, type Cover } from './loadedCover.ts';
import { onFace } from './smoothHit.ts';
import { CUT, treeScale } from './treeCut.ts';
import { handPaid } from './handPay.ts';
import type { ToLand } from './landMessages.ts';
import type { Point } from '../types/place.ts';

/** What each is to a pick: how far it reaches from its middle at scale 1, the blows it takes, what it pays, both by its scale. */
const THINGS: Record<number, { wide: number; blows: (scale: number) => number; pays: [BlockName, (scale: number) => number]; pale: string; dark: string }> = {
  [K.boulderA]: { wide: 0.75, blows: (s) => Math.round(2 + s), pays: ['stone', (s) => Math.round(2 + 3 * s)], pale: '#b9b3a6', dark: '#857f75' },
  [K.boulderB]: { wide: 0.75, blows: (s) => Math.round(2 + s), pays: ['stone', (s) => Math.round(2 + 3 * s)], pale: '#b9b3a6', dark: '#857f75' },
  [K.log]: { wide: 1.4, blows: () => 2, pays: ['wood', () => 4], pale: '#dcb57c', dark: '#6b5238' },
  [K.stump]: { wide: 0.6, blows: () => 2, pays: ['wood', () => 2], pale: '#dcb57c', dark: '#6b5238' },
};

const LEAST = Object.fromEntries(SOLIDS.map((s) => [s.kind, s.least]));

export interface Thing extends Point { kind: number; scale: number; /** The cell the edit goes in. */ cell: [x: number, y: number, z: number] }

/** The boulder, log or old stump a ray met at `at`, or null. */
export function thingAt(at: Point, chunks: ReadonlyMap<string, Cover> = loadedCover.chunks): Thing | null {
  let best = 1, found: Thing | null = null;
  const seen = new Set<string>();
  // One across a seam is its own chunk's.
  for (const dx of [0, -1.5, 1.5]) for (const dz of [0, -1.5, 1.5]) {
    const cx = chunkOf(at.x + dx), cz = chunkOf(at.z + dz), key = `${cx}_${cz}`, cover = chunks.get(key);
    if (!cover || seen.has(key)) continue;
    seen.add(key);
    const { data, starts } = cover.props;
    for (const kind of [K.boulderA, K.boulderB, K.log, K.stump]) for (let n = starts[kind]; n < starts[kind + 1]; n++) {
      const o = n * PROP_STRIDE, x = data[o], y = data[o + 1], z = data[o + 2], scale = data[o + 3];
      if (scale < LEAST[kind] || at.y < y - 0.6 || at.y > y + 1.6 * scale) continue; // the small ones a body walks through
      const near = Math.hypot(at.x - x, at.z - z) / (THINGS[kind].wide * scale + 0.15), wx = Math.floor(x), wz = Math.floor(z);
      // Two on one column go together, as the bigger of them.
      if (near >= 1 || (found?.cell[0] === wx && found.cell[2] === wz ? scale <= found.scale : near >= best)) continue;
      best = Math.min(best, near);
      found = { kind, x, y, z, scale, cell: [wx, brokenAt(cover.tile.height[(wz - cz * CHUNK_SIZE) * CHUNK_SIZE + wx - cx * CHUNK_SIZE]), wz] };
    }
  }
  return found;
}

/** Which of what grows and lies a ray met at `at`: they share one collider. A tree is met on a face of one of its cells and a stump at its
 *  side; anything else is on the thing that lies there, however near a tree stands. */
export function grownAt(cell: Point, at: Point, normal: Point | null): { tree: Standing | null; thing: Thing | null } {
  const tree = treeAtCell(cell.x, cell.y, cell.z);
  const on = tree && (tree.stump ? Math.hypot(at.x - tree.x, at.z - tree.z) < CUT[tree.kind][1] * treeScale(tree.kind, tree.seed) + 0.1 : !normal || onFace(at, normal));
  const thing = on ? null : thingAt(at);
  return { tree: thing ? null : tree, thing };
}

const cellOf = ({ cell: [x, y, z] }: Thing) => ({ x, y, z });
showsBlow('lying', ({ x, y, z }, dx, dz) => {
  const thing = thingAt({ x: x + 0.5, y, z: z + 0.5 });
  return thing && { block: BLOCK_ID[THINGS[thing.kind].pays[0]], colour: THINGS[thing.kind].pale, at: { x: thing.x - dx * 0.5, y: thing.y + 0.5, z: thing.z - dz * 0.5 } };
});

/** A blow of the player's lands on `thing` at `at`. */
export function breakThing(thing: Thing, at: Point, { post, play }: { post(msg: ToLand): void; play?: ((at: Point, block: number) => void) | null }) {
  const { blows: needs, pays: [block, much], pale, dark } = THINGS[thing.kind], store = useGameStore.getState();
  const key = thing.cell.join('_');
  if (store.worldBlocks.get(key) === 0) return; // broken and paid: the worker's new chunk is on its way
  const n = strikes('lying', cellOf(thing)), last = n >= needs(thing.scale), id = BLOCK_ID[block];
  play?.(at, id);
  store.onBlockBreak?.();
  store.triggerCameraShake?.(last ? 0.3 : 0.18, 0, 0);
  GameMethods.scatter?.breakUp(id, n % 2 ? pale : dark, at.x - 0.5, at.y - 0.5, at.z - 0.5, last ? 1 : 0.5);
  if (!last) return;
  isDown('lying', cellOf(thing));
  GameMethods.scatter?.breakUp(id, dark, thing.x - 0.5, thing.y, thing.z - 0.5, 1);
  store.addToInventory(block, much(thing.scale));
  handPaid([key], block, much(thing.scale));
  const next = new Map(store.worldBlocks);
  next.set(key, 0);
  store.setWorldBlocks(next);
  const [x, y, z] = thing.cell, cx = chunkOf(x), cz = chunkOf(z);
  post({ type: 'update_block', payload: { cx, cz, x: x - cx * CHUNK_SIZE, y, z: z - cz * CHUNK_SIZE, blockType: 0, source: 'player' } });
}
