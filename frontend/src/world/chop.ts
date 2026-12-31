// chop.ts: the axe on a tree. A click on any of it is a blow: the tree gives and throws chips, and enough of them
// (world/treeCut.ts BLOWS) bring it down whole. The terrain worker takes its cells and answers `tree_felled`, whoever felled it; the fall
// itself is drawn by render/trees/felling.ts, over the stump. The wood is paid here, at the last blow, so nothing that
// happens to the picture can lose it.
import { GameMethods } from '../GameMethods.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { BLOCK_ID } from './blockIds.ts';
import { isDown, showsBlow, strikes } from './blows.ts';
import { chunkOf, CHUNK_SIZE } from './chunkLayout.ts';
import { loadedTrees } from './loadedTrees.ts';
import { BLOWS, STUMP, drawOf, isSolid, isTitan, treeScale } from './treeCut.ts';
import { TREE_KINDS, TREE_STRIDE, type TreeKind } from './treeKinds.ts';
import { newTake, pay, recordTaken } from './handPay.ts';
import type { FelledTree, ToLand } from './landMessages.ts';
import type { Point } from '../types/place.ts';

/** The colliders of what grows (world/land.ts), by handle: a ray that meets one has met a tree, a stump, a cactus or a boulder. */
export const grownColliders = new Set<number>();

/** A tree or a stump a blow would land on. */
export interface Standing extends Point { kind: TreeKind; seed: number; stump: boolean }

/** How far a crown's cells lie from its trunk at most (world/treePlanting.ts HEAD). */
const CROWN = 2;

/** The tree whose trunk, crown or stump holds the cell a ray met on what grows, or null: a boulder's, a cactus's. */
export function treeAtCell(x: number, y: number, z: number, trees = loadedTrees.chunks.get(`${chunkOf(x)}_${chunkOf(z)}`)): Standing | null {
  let best = Infinity, found: Standing | null = null;
  for (let i = 0; trees && i < trees.length; i += TREE_STRIDE) {
    const stump = trees[i + 3] >= STUMP, kind = TREE_KINDS[stump ? trees[i + 3] - STUMP : trees[i + 3]], up = y - trees[i + 1];
    const away = Math.max(Math.abs(x + 0.5 - trees[i]), Math.abs(z + 0.5 - trees[i + 2])), girth = (kind === 'great' || isTitan(trees[i + 4]) ? 2 : 0) + (stump ? 1 : 0);
    if (up < -1.6 || (stump ? up > 2.2 || away > girth : away > girth && (up < 1.4 || away > CROWN))) continue;
    if (away < best) { best = away; found = { x: trees[i], y: trees[i + 1], z: trees[i + 2], kind, seed: trees[i + 4], stump }; }
  }
  return found;
}

/** How wide a sapling is to an axe, metres, and how high, and its stump. */
const SAPLING_M = 0.35, SAPLING_TALL = 2.2, SAPLING_CUT = 0.6;
/** The nearest sapling, or what is left of one, that a ray from `from` along `way` (a unit vector) meets within `reach`, and how far off, or null. It
 *  has no collider, since a body goes through it, so the axe finds it here, as the pick finds ore (caves/strike.ts). */
export function saplingOnRay(from: Point, way: Point, reach: number, chunks: ReadonlyMap<string, Float32Array> = loadedTrees.chunks): { tree: Standing; toi: number } | null {
  const flat = way.x * way.x + way.z * way.z;
  if (flat < 1e-6) return null;
  let toi = reach, found: { tree: Standing; toi: number } | null = null;
  const x1 = from.x + way.x * reach, z1 = from.z + way.z * reach;
  for (let cz = chunkOf(Math.min(from.z, z1) - 1); cz <= chunkOf(Math.max(from.z, z1) + 1); cz++) for (let cx = chunkOf(Math.min(from.x, x1) - 1); cx <= chunkOf(Math.max(from.x, x1) + 1); cx++) {
    const trees = chunks.get(`${cx}_${cz}`);
    for (let i = 0; trees && i < trees.length; i += TREE_STRIDE) {
      const stump = trees[i + 3] >= STUMP, kind = TREE_KINDS[trees[i + 3] - (stump ? STUMP : 0)];
      if (isSolid(kind)) continue;
      const dx = trees[i] - from.x, dz = trees[i + 2] - from.z, near = (dx * way.x + dz * way.z) / flat; // where the ray passes its stem
      const off = Math.hypot(dx - way.x * near, dz - way.z * near), wide = SAPLING_M;
      if (off > wide) continue;
      const at = Math.max(0, near - Math.sqrt((wide * wide - off * off) / flat)), y = from.y + way.y * at - trees[i + 1];
      if (near < 0 || at >= toi || y < -0.2 || y > (stump ? SAPLING_CUT : SAPLING_TALL * treeScale(kind, trees[i + 4]))) continue;
      toi = at;
      found = { toi, tree: { x: trees[i], y: trees[i + 1], z: trees[i + 2], kind, seed: trees[i + 4], stump } };
    }
  }
  return found;
}
/** Which way the player drives what they chop. */
let driven = { x: 1, z: 0 };

const BARK: Partial<Record<TreeKind, string>> = { birch: '#d9d2c0', pine: '#8a5a38', snowpine: '#8a5a38', palm: '#9b8260', coral: '#c9a39a', coralbare: '#c9a39a' };
const PALE = '#dcb57c';
export const barkOf = (kind: TreeKind) => BARK[kind] ?? '#7a5a3c';

type Post = (msg: ToLand) => void;
type Play = ((at: Point, block: number) => void) | undefined | null;

const cellOf = ({ x, y, z }: Point) => ({ x: Math.floor(x), y: Math.floor(y), z: Math.floor(z) });
for (const what of ['tree', 'stump'] as const) showsBlow(what, ({ x, y, z }, dx, dz) => {
  const tree = treeAtCell(x, y + 1, z);
  if (!tree || tree.stump !== (what === 'stump')) return null;
  GameMethods.trees?.strike(tree.x, tree.z, dx, dz);
  return { block: BLOCK_ID.wood, colour: PALE, at: { x: tree.x - dx * 0.4, y: tree.y + (tree.stump ? 0.4 : 1.2), z: tree.z - dz * 0.4 } };
});

/** A blow of the player's lands on `tree` at `at`. */
export function chop(tree: Standing, at: Point, { post, play }: { post: Post; play?: Play }) {
  const store = useGameStore.getState(), me = store.playerRigidBodyRef?.current?.translation() ?? at;
  const dx = tree.x - me.x, dz = tree.z - me.z, far = Math.hypot(dx, dz) || 1;
  driven = { x: dx / far, z: dz / far };
  const what = tree.stump ? 'stump' : 'tree', cell = cellOf(tree), n = strikes(what, cell), need = BLOWS[isTitan(tree.seed) ? 'great' : tree.kind][tree.stump ? 1 : 0];
  play?.(at, BLOCK_ID.wood);
  store.triggerCameraShake?.(0.22, driven.x, driven.z);
  GameMethods.scatter?.breakUp(BLOCK_ID.wood, n % 2 ? PALE : barkOf(tree.kind), at.x - driven.x * 0.2 - 0.5, at.y - 0.5, at.z - driven.z * 0.2 - 0.5, 0.5);
  GameMethods.trees?.strike(tree.x, tree.z, driven.x, driven.z);
  if (n < need) return;
  isDown(what, cell);
  const x = Math.floor(tree.x), z = Math.floor(tree.z), cx = chunkOf(x), cz = chunkOf(z);
  post({ type: 'fell', payload: { cx, cz, x: x - cx * CHUNK_SIZE, z: z - cz * CHUNK_SIZE, stump: tree.stump, source: 'player', take: newTake() } });
}

/** The most a tree gives, however many cells it grew. */
const MOST_WOOD = 48, MOST_LEAVES = 6;

/** The worker says that a tree is down, or a stump out. */
export function treeFelled(tree: FelledTree) {
  const { x, y, z, seed, was, wood, leaves, cells, source, take = 0 } = tree, mine = source === 'player', store = useGameStore.getState();
  isDown(was === 'whole' ? 'tree' : 'stump', cellOf(tree));
  const cut = cells.map((c) => c.join('_'));
  // A friend's word that they felled it can come between the last blow and this answer: then it is recorded, and theirs.
  if (mine && !(cut.length && cut.every((k) => store.worldBlocks.get(k) === 0))) {
    // What the blow took is an edit as any other is: the save, friends and the far land read it from here.
    if (cut.length) recordTaken(new Map(cut.map((k) => [k, take])));
    if (wood) pay(take, 'wood', Math.min(MOST_WOOD, wood));
    if (leaves) pay(take, 'leaves', Math.min(MOST_LEAVES, Math.ceil(leaves / 10)));
  }
  if (was !== 'whole') {
    GameMethods.scatter?.breakUp(BLOCK_ID.wood, PALE, x - 0.5, y, z - 0.5, 1);
    if (mine) store.playSpatialSound?.('pickup', [x, y, z]);
    return;
  }
  if (mine) GameMethods.vigil?.felled(tree);
  // Nobody knows which way another's blow went: it falls as it leans.
  const turn = drawOf(seed, 2) * Math.PI * 2;
  GameMethods.trees?.fell(tree, mine ? driven.x : Math.cos(turn), mine ? driven.z : Math.sin(turn));
}
