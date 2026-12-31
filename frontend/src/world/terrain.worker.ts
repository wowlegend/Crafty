import { isStacked, makeWorldNoise, vegRandom as vegRandomFor, type Noise, type Noise3 } from './worldNoise.ts';
import { FIRST_WORLD_SEED, resolveWorldSeed } from './worldSeed.ts';
import { stampHomeAnchor, stampHub } from './homeAnchor.ts';
import { climateNoise, seedClimate } from './climate.ts';
import { forgetBuilt } from './coverClear.ts';
import { SEA_LEVEL, seaFillsCell } from './oceanProfile.ts';
import { isDungeonChunk, roomCovered, DUNGEON_CENTRE_OFFSET, DUNGEON_FLOOR_Y, DUNGEON_CEILING_Y, DUNGEON_HALF_EXTENT } from './dungeonStamp.ts';
import { applyCaveCA } from './caveCA.ts';
// How many y layers the cave CA covers: above them it would chew at the surface's silhouette.
const CAVE_CA_RANGE_HEIGHT = 20;
import { plantChunk, treeCells } from './treePlanting.ts';
import { settleLand } from './settleLand.ts';
import { ringSpot } from './ringSpot.ts';
import { landBeforeMissions } from './heightAt.ts';
import { missionsOver, stampMissions, wardAt } from '../missions/stamp.ts';
import { riftClothes } from '../missions/rift/site.ts';
import { seaKeepsWhole } from '../sea/seaColumn.ts';
import { roofs } from './caveRoof.ts';
import { holeAt, openWater } from './seaStacks.ts';
import { cavesNear } from './caves/where.ts';
import { caveFor, mapFor, squareFor } from './askedOfLand.ts';
import { FUNGUS_GLOW_M, fungusGlows, lampsRooted } from './caves/growth.ts';
import { carveCaves, pocketVeins, type Hollowed } from './caves/carve.ts';
import { brightOf, isOpen, lightChunk, type LitChunk } from './caves/chunkLight.ts';
import { wayOut } from './caves/wayOut.ts';
import { litAgain, LANTERN } from './caves/litAgain.ts';
import { isOre } from './caves/ore.ts';
import { debrisColour } from './debrisColour.ts';
import { coverTile } from './coverTile.ts';
import { coverProps } from './coverProps.ts';
import type { Cover } from './loadedCover.ts';
import type { Breaker, BrokenBlock, ChunkNews, FromLand, ToLand } from './landMessages.ts';
import { carveCliffs, EASY } from './relief.ts';
import { reliefRests, type Trunk } from './reliefRests.ts';
import { trunkRadius } from './treeCut.ts';
import { digest, forgetAllSent, forgetSent, forgetTrees, heldOf, holdsTrees, leaveOut } from './sentChunks.ts';
import { withSolids } from './coverSolids.ts';
import { cactusRecord, plantCacti, standingCacti, settleCactus, type CactusRecord, type CactusSpot } from './cactusSpots.ts';
import { generateMesh } from './mesher.ts';
import { TREE_KIND, TREE_KINDS } from './treeKinds.ts';
import { treeRecord, standingTrees, settleTree, stumpHolds, cutLayer, rootOf, withTrunks, type TreeRecord } from './treeSpots.ts';
import { arrayBuffers, packMesh, packIndices } from './chunkPayload.ts';
import { groundHeight, cubeIsGround, APRON, SPAN } from './smoothMesher.ts';
import { lanternCells } from './lanternCells.ts';
import { chunkSurface, chunkColumns, meshSmoothChunk, slotOf, groundMask, isGround, clearGround, type Cells, type Columns, type Surface } from './smoothChunk.ts';
import { GROUND_SMOOTH } from './groundMode.ts';
import { CHUNK_SIZE, CHUNK_HEIGHT, CHUNK_VOLUME, CHUNK_AREA, voxelIndex, columnIndex, chunkOf, opensFloor } from './chunkLayout.ts';

const VOLUME = CHUNK_VOLUME;
// Caves are carved below this height only. The home valley's surface tops out near y 60, so every cave there is
// carved as before; under a wild-lands range the rock above it stays solid and costs no 3D noise.
const CAVE_TOP = 72;

let noise2D: Noise;
let noise3D: Noise3;

// In-memory chunk storage (so we can re-mesh on block updates)
const chunks = new Map<string, Uint8Array>();
// Each chunk's biome ids, one a column, beside its blocks.
const biomeChunks = new Map<string, Uint8Array>();
/** What players changed: chunk key to cell to block. */
const chunkModifications = new Map<string, Map<number, number>>();
// Every chunk's grown trees (world/treeSpots.ts records), kept and evicted in lockstep with `chunks`.
const treeChunks = new Map<string, TreeRecord[]>();
// And every chunk's cacti (world/cactusSpots.ts), the same way.
const cactusChunks = new Map<string, CactusRecord[]>();
// Smooth ground (World W2, the default; `?ground=cubes` turns it off, world/groundMode.ts). With it on, every chunk
// also keeps its ground mask (one bit a cell: which cells are natural ground, world/smoothChunk.ts) and its apron
// columns' surface, both evicted in lockstep with `chunks`. A chunk's smooth surface reads one cell into each
// neighbour, so the worker builds the blocks of all eight neighbours before it meshes a chunk, and keeps a chunk's
// blocks while it or any neighbour is loaded (`loadedKeys`): a seam is then meshed from the same cells on both sides,
// whatever order chunks arrive in. Off, none of this runs and the worker posts exactly what it did before.
let smoothGround = false;
const groundChunks = new Map<string, Uint8Array>();
const columnChunks = new Map<string, Columns>();
// Every chunk's own columns (world/smoothChunk.ts chunkSurface), which its generation and its neighbours' aprons read.
const surfaceChunks = new Map<string, Surface>();
// How far in a cave's air every cell is, for the chunks a cave with a mouth runs through (world/caves/carve.ts).
const hollowChunks = new Map<string, Hollowed>();
// And the chunks a mission's own cave runs through, whose mouth lets the day in as theirs does.
const missionCaves = new Set<string>();
// Each chunk's ore as it was made, whether a dungeon's hall lies under it, where lanterns shine in it, and the light along its borders when it was last meshed (world/caves/chunkLight.ts).
const oreChunks = new Map<string, readonly number[]>();
const hallChunks = new Set<string>();
const lanterns = lanternCells();
const lightChunks = new Map<string, number[]>();
/** Neighbours whose light an edit changed, to be meshed again with it. */
const relit = new Map<string, At>();
const loadedKeys = new Set<string>();
// The `seq` of the last placement edit applied (world/placeAtHit.ts numbers each through world/placedCellColliders.ts).
// Every mesh posted after it holds that edit and every earlier one, since messages are handled in order; the main thread
// retires a placed cell's stand-in collider only on a mesh of its chunk stamped at or past the cell's seq.
let lastEditSeq = 0;

// The world's seed: the noise and the vegetation hash both derive from it. Vegetation hashes the world column rather
// than drawing Math.random(), so the same seed regenerates the same world in any chunk order.
let worldSeed = FIRST_WORLD_SEED;
function vegRandom(worldX: number, worldZ: number, salt: number) {
  return vegRandomFor(worldSeed, worldX, worldZ, salt);
}

// A seed is a world: its chunks and its block edits are that world's, so a re-seed drops both (an edit is a cell of
// the world it was made in). A world load re-seeds first and then reads its own edits in (load_modifications).
function seedWorld(seed?: number) {
  worldSeed = resolveWorldSeed(seed);
  seedClimate(worldSeed); // where the landmarks stand (world/landmarkGround.ts)
  noise2D = climateNoise(); // one noise for both: where the sea and the missions lie is kept by which noise it is, and takes long to find
  ({ noise3D } = makeWorldNoise(worldSeed));
  forgetBuilt();
  chunkModifications.clear();
  lanterns.clear();
  chunks.clear();
  biomeChunks.clear();
  treeChunks.clear();
  cactusChunks.clear();
  surfaceChunks.clear();
  clearDerived();
}

function clearDerived() {
  forgetAllSent();
  groundChunks.clear();
  columnChunks.clear();
  hollowChunks.clear();
  oreChunks.clear();
  hallChunks.clear();
  missionCaves.clear();
  lightChunks.clear();
}

const tell = (message: FromLand, buffers: Transferable[] = []) => (self as unknown as Worker).postMessage(message, buffers);

/** An edit kept for whenever its chunk is made. A lantern's light `waits`, as it was. */
function keepEdit(key: string, index: number, blockType: number, waits = false) {
  let edits = chunkModifications.get(key);
  if (!edits) chunkModifications.set(key, edits = new Map());
  edits.set(index, blockType);
  lanterns.put(key, index, blockType, waits);
}

self.onmessage = function({ data: { type, payload } }: MessageEvent<ToLand>) {

  if (type === 'init') {
    smoothGround = !!payload && payload.ground === GROUND_SMOOTH;
    loadedKeys.clear(); // a new worker's game has loaded nothing yet
    seedWorld(payload && payload.seed);
    tell({ type: 'init_done' });
  }
  else if (type === 'generate') {
    const { cx, cz } = payload;
    const key = `${cx}_${cz}`;
    
    if (smoothGround) loadedKeys.add(key);
    forgetSent(key); // the game asks for a chunk it does not hold
    postChunkMesh(cx, cz, key);
  }
  // A removal's block_broken carries back who asked (`source`), as which of their takes (`take`) and what they get in place of the block (`drop`):
  // the page pays, counts and sounds what this broke, never a click that broke nothing (world/mineAtHit.ts creditBrokenBlock).
  else if (type === 'update_block') {
    const { cx, cz, x, y, z, blockType, seq, source, drop, take } = payload;
    if (typeof seq === 'number') lastEditSeq = seq;
    const key = `${cx}_${cz}`;
    const blocks = chunkBlocks(cx, cz, key);
    const index = getIndex(x, y, z);
    if (index >= 0 && index < VOLUME && !opensFloor(index, blockType)) {
      const prevBlock = blocks[index];
      const groundChanged = writeVoxel(cx, cz, x, z, blocks, index, blockType);
      if (blockType === 0 && prevBlock !== 0) {
        tell({ type: 'block_broken', payload: { ...brokenBlock(cx, cz, x, y, z, prevBlock), source, drop, take } });
      }
      settleGrown(source, take);
      postChunkMesh(cx, cz, key);
      if (groundChanged) for (const [ncx, ncz] of seamNeighbours(cx, cz, x, z)) relit.set(`${ncx}_${ncz}`, [ncx, ncz]);
      relight([key]);
    }
  }
  // The last blow on a tree or on its stump (world/chop.ts), by the column its trunk stands in: the trunk is cut through just over
  // the stump, or the stump is taken, and the rest is the tree's own to do (settleGrown).
  else if (type === 'fell') {
    const { cx, cz, x, z, stump, source, take } = payload;
    const key = `${cx}_${cz}`, blocks = chunkBlocks(cx, cz, key);
    // As the page saw it: a click that is still on the tree as it goes down takes nothing of the stump.
    const rec = treeChunks.get(key)?.find((t) => t.x === x && t.z === z && t.left === (stump ? 'stump' : 'whole'));
    if (!rec) return;
    const cells = cutLayer(rec);
    let wood = 0;
    for (const i of cells) {
      if (blocks[i] === 6) wood += 1;
      writeVoxel(cx, cz, i % CHUNK_SIZE, Math.floor(i / CHUNK_SIZE) % CHUNK_SIZE, blocks, i, 0);
    }
    settleGrown(source, take, { rec, wood, cells: cells.map((i) => [cx * CHUNK_SIZE + (i % CHUNK_SIZE), Math.floor(i / CHUNK_AREA), cz * CHUNK_SIZE + (Math.floor(i / CHUNK_SIZE) % CHUNK_SIZE)]) });
    postChunkMesh(cx, cz, key);
    relight([key]);
  }
  // A batch of cell edits (world/cellEdits.ts): a cell changes only into the other kind, so a block fills only air or
  // water, or the foot of a stump, which it takes out, and a removal (blockType 0) takes only a solid block. A footprint therefore never replaces one block with
  // another, never drains water, and never writes outside the world. The reply names the cells changed, and carries the
  // blocks a removal took in place of a block_broken for each, before the meshes; then every chunk the batch names is
  // re-meshed once, the edited ones before a neighbour whose seam they changed, stamped with the batch's last seq, so the stand-in of a cell that was not changed retires on that
  // mesh like the rest (world/placedCellColliders.ts).
  else if (type === 'edit_cells') {
    const { id, blockType, cells } = payload;
    const applied: number[] = [];
    const broken: BrokenBlock[] = [];
    const named = new Map<string, At>(), seams = new Map<string, At>();
    cells.forEach((c, i) => {
      if (typeof c.seq === 'number') lastEditSeq = c.seq;
      if (c.y < 0 || c.y >= CHUNK_HEIGHT) return;
      const cx = chunkOf(c.x), cz = chunkOf(c.z);
      const key = `${cx}_${cz}`;
      const blocks = chunkBlocks(cx, cz, key);
      named.set(key, [cx, cz]);
      const x = c.x - cx * CHUNK_SIZE, z = c.z - cz * CHUNK_SIZE;
      const index = getIndex(x, c.y, z);
      const prevBlock = blocks[index];
      const empty = prevBlock === 0 || prevBlock === 9 || (blockType !== 0 && !!treeChunks.get(key)?.some((rec) => stumpHolds(rec, index, chunkModifications.get(key))));
      if (blockType === 0 ? empty || opensFloor(index, blockType) : !empty) return;
      if (writeVoxel(cx, cz, x, z, blocks, index, blockType)) for (const [ncx, ncz] of seamNeighbours(cx, cz, x, z)) seams.set(`${ncx}_${ncz}`, [ncx, ncz]);
      if (blockType === 0) broken.push(brokenBlock(cx, cz, x, c.y, z, prevBlock));
      applied.push(i);
    });
    tell({ type: 'cells_edited', payload: { id, applied, broken } });
    settleGrown();
    for (const [key, [cx, cz]] of named) postChunkMesh(cx, cz, key);
    for (const [key, at] of seams) relit.set(key, at);
    relight(named.keys());
  }
  else if (type === 'map') mapFor(payload, worldSeed, tell);
  else if (type === 'square') squareFor(payload, worldSeed, tell);
  else if (type === 'cave_in') caveFor(payload, worldSeed, tell);
  else if (type === 'light_at') {
    const { cx, cz, x, y, z } = payload, known = smoothGround && loadedKeys.has(`${cx}_${cz}`) && y >= 0;
    const { at, letIn } = known ? litRound(cx, cz) : { at: [], letIn: null };
    const bright = known ? brightOf(at, letIn, x, y, z) : 1;
    const out = bright < 1 ? wayOut(airNow(), surfaceTopAt, [cx * CHUNK_SIZE + Math.floor(x), Math.floor(y), cz * CHUNK_SIZE + Math.floor(z)]) : null;
    tell({ type: 'light_is', payload: { bright, out: out && { x: out[0] + 0.5, y: out[1] + 0.5, z: out[2] + 0.5 } } });
  }
  // Cells a friend changed (net/worldSync.ts), anywhere: all are kept for when their chunk loads, and one drawn now is written and meshed again.
  else if (type === 'friend_edits') {
    const { waits } = payload, drawn = new Map<string, At>(), seams = new Map<string, At>(), built: BrokenBlock[] = [];
    // Null puts a cell back as it was made, which only making its chunk again can tell. A chunk beside it drew its edge
    // round what the cell held, so it is meshed again too.
    const remade = new Set<string>(), were: [cx: number, cz: number, index: number, was: number, grew: boolean][] = [];
    for (const [x, , z, blockType] of payload.cells) if (blockType === null) remade.add(`${chunkOf(x)}_${chunkOf(z)}`);
    for (const [x, y, z, blockType] of payload.cells) {
      const cx = chunkOf(x), cz = chunkOf(z);
      const lx = x - cx * CHUNK_SIZE, lz = z - cz * CHUNK_SIZE;
      const key = `${cx}_${cz}`;
      const blocks = remade.has(key) ? null : chunks.get(key);
      const index = getIndex(lx, y, lz);
      if (remade.has(key) && chunks.has(key)) {
        const ground = groundChunks.get(key);
        were.push([cx, cz, index, chunkBlocks(cx, cz, key)[index], !!ground && !!isGround(ground, index)]);
        for (const [ncx, ncz] of seamNeighbours(cx, cz, lx, lz)) seams.set(`${ncx}_${ncz}`, [ncx, ncz]);
      }
      if (blockType !== null && opensFloor(index, blockType)) continue;
      if (blockType === null) { chunkModifications.get(key)?.delete(index); lanterns.put(key, index, null, waits); }
      else if (blocks) {
        const was = blocks[index];
        const groundChanged = writeVoxel(cx, cz, lx, lz, blocks, index, blockType, waits);
        if (blockType === 0 && was !== 0) tell({ type: 'block_broken', payload: { ...brokenBlock(cx, cz, lx, y, lz, was), source: 'friend' } });
        else if (blockType !== 0 && blockType !== was) built.push(brokenBlock(cx, cz, lx, y, lz, blockType));
        drawn.set(key, [cx, cz]);
        if (groundChanged) for (const [ncx, ncz] of seamNeighbours(cx, cz, lx, lz)) drawn.set(`${ncx}_${ncz}`, [ncx, ncz]);
      } else {
        keepEdit(key, index, blockType, waits);
      }
    }
    for (const key of remade) {
      if (!chunks.has(key)) continue;
      const [cx, cz] = key.split('_').map(Number), lit = lightChunks.get(key);
      dropChunk(key);
      if (lit) lightChunks.set(key, lit); // so that the chunks beside it hear of the light it loses
      forgetSent(key);
      drawn.set(key, [cx, cz]);
    }
    if (built.length) tell({ type: 'friend_built', payload: built });
    for (const [cx, cz, index, was, grew] of were) {
      const key = `${cx}_${cz}`, now = chunkBlocks(cx, cz, key)[index], ground = groundChunks.get(key);
      if (ground) lightMoved(cx, cz, index, was, now, grew || !!isGround(ground, index), waits);
    }
    settleGrown('friend');
    for (const [key, at] of seams) if (!drawn.has(key)) drawn.set(key, at);
    for (const [key, [cx, cz]] of drawn) if (smoothGround ? loadedKeys.has(key) : chunks.has(key) || remade.has(key)) postChunkMesh(cx, cz, key);
    relight(drawn.keys());
  }
  // The light of these cells is now as they stand.
  else if (type === 'lanterns') {
    const drawn = new Map<string, At>();
    for (const [x, y, z] of payload.cells) {
      const cx = chunkOf(x), cz = chunkOf(z), key = `${cx}_${cz}`, lx = x - cx * CHUNK_SIZE, lz = z - cz * CHUNK_SIZE, index = getIndex(lx, y, lz);
      lanterns.light(key, index, chunkModifications.get(key)?.get(index));
      if (!(smoothGround ? loadedKeys : chunks).has(key)) continue;
      drawn.set(key, [cx, cz]);
      if (smoothGround) lightMoved(cx, cz, index, LANTERN, LANTERN, false);
    }
    for (const [key, [cx, cz]] of drawn) postChunkMesh(cx, cz, key);
    relight(drawn.keys());
  }
  else if (type === 'unload') {
    const { cx, cz } = payload;
    forgetSent(`${cx}_${cz}`);
    if (smoothGround) {
      // A chunk's blocks stay while a loaded neighbour's surface still reads its edge cells.
      loadedKeys.delete(`${cx}_${cz}`);
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (!neighbourLoaded(cx + dx, cz + dz)) dropChunk(`${cx + dx}_${cz + dz}`);
    } else {
      dropChunk(`${cx}_${cz}`);
    }
  }
  else if (type === 'load_modifications') {
    const { modifications } = payload;
    // A world load carries that world's seed (the store's loadModificationsMessage).
    if ('seed' in payload) seedWorld(payload.seed);
    settleLand(payload.ring ?? ringSpot(), payload.shut ?? []);
    chunkModifications.clear();
    lanterns.clear();
    chunks.clear();
    biomeChunks.clear(); // same lockstep as the delete above
    treeChunks.clear();
    cactusChunks.clear();
    touchedTrees.clear();
    touchedCacti.clear();
    surfaceChunks.clear();
    clearDerived();

    if (Array.isArray(modifications)) {
      for (const [cx, cz, index, blockType] of modifications) {
        keepEdit(`${cx}_${cz}`, index, blockType);
      }
    }
    tell({ type: 'load_modifications_done' });
  }
};

const getIndex = voxelIndex;

/** A chunk's blocks and everything kept beside them, evicted in LOCKSTEP, or a parallel map is a leak. */
function dropChunk(key: string) {
  chunks.delete(key);
  biomeChunks.delete(key);
  treeChunks.delete(key);
  cactusChunks.delete(key);
  surfaceChunks.delete(key);
  groundChunks.delete(key);
  columnChunks.delete(key);
  hollowChunks.delete(key);
  oreChunks.delete(key);
  hallChunks.delete(key);
  missionCaves.delete(key);
  lightChunks.delete(key);
}

/** Whether chunk (cx, cz) or one of its eight neighbours is loaded. */
function neighbourLoaded(cx: number, cz: number) {
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (loadedKeys.has(`${cx + dx}_${cz + dz}`)) return true;
  return false;
}

/** The chunk's voxels, generated (with the player's edits replayed) the first time an edit reaches it. */
function chunkBlocks(cx: number, cz: number, key: string) {
  let blocks = chunks.get(key);
  if (!blocks) {
    blocks = generateChunkData(cx, cz);
    chunks.set(key, blocks);
  }
  return blocks;
}

/**
 * What a cell gives the smooth ground of every chunk that reads it: 0 where it is air to the field (air, water, a cube
 * standing on the ground or buried deep), else its kind and block. Two cells that read the same draw the same surface.
 */
function groundCode(ground: Uint8Array, topY: number, blocks: Uint8Array, index: number) {
  const b = blocks[index];
  if (isGround(ground, index)) return 256 + b;
  return cubeIsGround(b, Math.floor(index / CHUNK_AREA), topY) ? 512 + b : 0;
}

/** Whether ore the land grew is at a cell of the world. */
function growsOre(x: number, y: number, z: number) {
  const cx = chunkOf(x), cz = chunkOf(z), key = `${cx}_${cz}`, index = getIndex(x - cx * CHUNK_SIZE, y, z - cz * CHUNK_SIZE), ground = groundChunks.get(key);
  return y >= 0 && y < CHUNK_HEIGHT && !!ground && isOre(chunks.get(key)?.[index] ?? 0) && !!isGround(ground, index);
}
/** A cell of the chunk went from `was` to `now` (caves/litAgain.ts): the chunks whose walls lose a light by it, or get one, are meshed again. A lantern's
 *  light that `waits` moves in its turn. */
function lightMoved(cx: number, cz: number, index: number, was: number, now: number, grew: boolean, waits = false) {
  const x = index % CHUNK_SIZE, y = Math.floor(index / CHUNK_AREA), z = Math.floor(index / CHUNK_SIZE) % CHUNK_SIZE, x0 = cx * CHUNK_SIZE, z0 = cz * CHUNK_SIZE;
  const oreAt = (ox: number, oy: number, oz: number) => growsOre(x0 + ox, oy, z0 + oz);
  const rooted = () => lampsRooted(cavesNear(noise2D, x0 + x, z0 + z, 1), x0 + x, y, z0 + z).map((l) => ({ x: l.x - x0, z: l.z - z0 }));
  for (const [dx, dz] of litAgain(x, y, z, was, now, grew, waits, oreAt, rooted)) relit.set(`${cx + dx}_${cz + dz}`, [cx + dx, cz + dz]);
}
/** Whether a chunk's cell is by ground so steep that a block there decides how the stone behind it is drawn (reliefRests.ts), in the next chunk too. */
function bySteep(cx: number, cz: number, key: string, x: number, y: number, z: number) {
  const { scale, topY } = columnsOf(cx, cz, key);
  let steep = false, low = Infinity, high = -Infinity;
  for (let k = Math.max(-APRON, z - 2); k <= Math.min(CHUNK_SIZE + APRON - 1, z + 2); k++) for (let i = Math.max(-APRON, x - 2); i <= Math.min(CHUNK_SIZE + APRON - 1, x + 2); i++) {
    const c = (k + APRON) * SPAN + i + APRON;
    steep ||= scale[c] < EASY; low = Math.min(low, topY[c]); high = Math.max(high, topY[c]);
  }
  return steep && y >= low - 2 && y <= high + 3;
}
/** One voxel edit: written, and kept in the chunk's edit table. Answers whether the smooth ground there changed, or how its stone is drawn, which a
 *  neighbour across a seam has to be meshed again for: a block set on level ground, or a tree felled, changes none. */
function writeVoxel(cx: number, cz: number, x: number, z: number, blocks: Uint8Array, index: number, blockType: number, waits = false) {
  const key = `${cx}_${cz}`;
  const ground = groundChunks.get(key), topY = ground ? surfaceOf(cx, cz).topY[columnIndex(x, z)] : 0;
  const before = ground ? groundCode(ground, topY, blocks, index) : 0, stood = !isOpen(blocks[index]);
  if (ground) lightMoved(cx, cz, index, blocks[index], blockType, !!isGround(ground, index), waits);
  blocks[index] = blockType;
  if (ground) clearGround(ground, index);
  keepEdit(key, index, blockType, waits);
  for (const rec of treeChunks.get(key) ?? []) if (rootOf(rec) === index || rec.cells.includes(index)) { forgetTrees(key); touchedTrees.set(rec, { cx, cz, key }); }
  for (const rec of cactusChunks.get(key) ?? []) if (rec.x === x && rec.z === z) touchedCacti.set(rec, { cx, cz, key });
  return !!ground && (groundCode(ground, topY, blocks, index) !== before || (stood === isOpen(blockType) && bySteep(cx, cz, key, x, Math.floor(index / CHUNK_AREA), z)));
}

/** The trees and the cacti that edits have met and that have not been brought up to them yet. */
const touchedTrees = new Map<TreeRecord, { cx: number; cz: number; key: string }>(), touchedCacti = new Map<CactusRecord, { cx: number; cz: number; key: string }>();
/** What the edits since the last call brought down comes down: nothing that grew stands on air. A tree says that it fell
 *  (`tree_felled`), with what its fall gives; of a cactus each piece breaks as a block does. */
function settleGrown(source?: Breaker, take?: number, by?: { rec: TreeRecord; wood: number; cells: [x: number, y: number, z: number][] }) {
  for (const [rec, { cx, cz, key }] of touchedTrees) {
    const blocks = chunks.get(key), was = rec.left, took = blocks && settleTree(blocks, rec, chunkModifications.get(key));
    if (!took) continue;
    const own = by?.rec === rec ? by : null;
    tell({ type: 'tree_felled', payload: {
      x: cx * CHUNK_SIZE + rec.x + 0.5, y: treeFootY(cx, cz, key, rec), z: cz * CHUNK_SIZE + rec.z + 0.5, kind: rec.kind, seed: rec.seed,
      was, left: rec.left, wood: took.wood + (own?.wood ?? 0), leaves: took.leaves, cells: own?.cells ?? [], source, take,
    } });
  }
  touchedTrees.clear();
  for (const [rec, { cx, cz, key }] of touchedCacti) {
    const blocks = chunks.get(key);
    if (blocks) for (const y of settleCactus(blocks, rec, chunkModifications.get(key))) tell({ type: 'block_broken', payload: { ...brokenBlock(cx, cz, rec.x, y, rec.z, 8), source, take } });
  }
  touchedCacti.clear();
}

/** A removed block, for its drop and its debris: where it was, what it was, and its colour. */
function brokenBlock(cx: number, cz: number, x: number, y: number, z: number, prevBlock: number): BrokenBlock {
  return {
    x: cx * CHUNK_SIZE + x,
    y,
    z: cz * CHUNK_SIZE + z,
    color: debrisColour(prevBlock),
    blockType: prevBlock
  };
}

/** The blocks of a chunk without its trees, for the chunk being meshed (standingTrees). */
const treeScratch = new Uint8Array(VOLUME);

/** A chunk's mesh, with its ground cover (an edit regrows it as generation grows it) and its trees where the game does not
 *  hold them already, stamped with the last placement seq applied. */
function postChunkMesh(cx: number, cz: number, key: string) {
  // A tree is drawn as a grown one, and a felled one as its stump (render/TreeField.tsx), so its cells leave the blocks the
  // mesher draws, and what of it is solid is in a trimesh of its own (`treeShape`). On smooth land a cactus does the same.
  const all = chunkBlocks(cx, cz, key);
  const { drawn: treeless, spots: trees, tall } = standingTrees(all, treeChunks.get(key), {
    originX: cx * CHUNK_SIZE, originZ: cz * CHUNK_SIZE, footY: (rec) => treeFootY(cx, cz, key, rec), edits: chunkModifications.get(key), scratch: treeScratch,
  });
  const { spots: cacti, drawn, shape } = standingCacti(all, smoothGround ? cactusChunks.get(key) : null, treeless), blocks = lanterns.drawn(drawn, key);
  const ground = smoothGround ? groundChunks.get(key) : undefined;
  const meshData = ground ? smoothChunkMesh(cx, cz, key, blocks, ground) : generateMesh(cx, cz, blocks, biomeChunks.get(key));
  const cover = chunkCover(cx, cz, key, blocks, cacti);
  const mesh = packMesh(meshData), { ores, cliffs = null } = meshData as Pick<ChunkNews, 'ores' | 'cliffs'>;
  const payload: ChunkNews = { cx, cz, ...mesh, editSeq: lastEditSeq, kept: [], ores, cliffs };
  const held = heldOf(key);
  // What of the cover is solid (a boulder, a log) stands in the trees' trimesh, so a dug tuft alone rebuilds no collider.
  const props = cover ? digest([cover.props.data]) : 0;
  const tile = cover ? digest([cover.tile.height, cover.tile.shape, cover.tile.tip, cover.tile.root, cover.tile.mat, cover.tile.wild, cover.tile.bloom]) : 0;
  if (!held || held.tile !== tile || held.props !== props) payload.cover = cover; else payload.kept.push('cover');
  if (holdsTrees(key)) payload.kept.push('trees'); else payload.trees = trees;
  if (holdsTrees(key) && held?.props === props) payload.kept.push('treeShape');
  else {
    const grown = withTrunks(shape ? generateMesh(cx, cz, shape, biomeChunks.get(key)) : null, trees, tall, cx, cz);
    const treeShape = cover ? withSolids(grown, cover.props, cx, cz) : grown;
    payload.treeShape = treeShape ? { positions: treeShape.positions, indices: packIndices(treeShape.indices, treeShape.positions.length / 3) } : null;
  }
  leaveOut(payload, key, mesh, { tile, props });
  tell({ type: 'chunk_mesh', payload }, arrayBuffers(payload));
}

/** Meshes again every loaded chunk whose light the last edits changed, and so on out from them, but for those in `done`, which were meshed since. */
function relight(done: Iterable<string>) {
  const fresh = new Set(done);
  while (relit.size > 0) {
    const waiting = [...relit];
    relit.clear();
    for (const [key, [cx, cz]] of waiting) if (!fresh.has(key)) { fresh.add(key); remeshIfLoaded(cx, cz); }
  }
}

/** Where a tree's model stands: on the cube ground, the top of the cell under its trunk; on the smooth ground, the
 *  surface at its column's centre, a little under it so the trunk never shows a gap. */
function treeFootY(cx: number, cz: number, key: string, rec: TreeRecord) {
  if (!smoothGround) return rec.y;
  const columns = columnsOf(cx, cz, key);
  const c = (rec.z + APRON) * SPAN + (rec.x + APRON);
  return groundHeight(columns.surface[c], columns.topY[c]) - 0.15;
}

/** What grows and lies on the chunk's ground (world/coverTile.ts), for render/GroundCover.tsx. Smooth land only. */
function chunkCover(cx: number, cz: number, key: string, blocks: Uint8Array, cacti: readonly CactusSpot[]): Cover | null {
  const ground = groundChunks.get(key);
  if (!smoothGround || !ground) return null;
  const columns = columnsOf(cx, cz, key);
  const tile = coverTile({ cx, cz, noise2D, columns, blocks, ground, cave: hollowChunks.get(key) });
  const props = coverProps({ cx, cz, noise2D, columns, blocks, tile, trees: treeChunks.get(key), cacti, edits: chunkModifications.get(key) });
  const { site: _, ...sent } = tile; // what the things were placed by stays here
  return { tile: sent, props };
}

/** What the light under a chunk is worked out from (world/caves/chunkLight.ts): it and its eight neighbours, and where a mission's halls let the sky's in. */
function litRound(cx: number, cz: number, own = chunkBlocks(cx, cz, `${cx}_${cz}`)) {
  const at: LitChunk[] = [];
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const key = `${cx + dx}_${cz + dz}`;
    at.push({ blocks: dx === 0 && dz === 0 ? own : chunkBlocks(cx + dx, cz + dz, key), ground: groundChunks.get(key), topY: surfaceOf(cx + dx, cz + dz).topY, ore: oreChunks.get(key) ?? [], lanterns: lanterns.of(key), hall: hallChunks.has(key), opened: hollowChunks.has(key) || missionCaves.has(key) || chunkModifications.has(key) });
  }
  const over = missionsOver(noise2D, landBeforeMissions(noise2D), (cx - 1) * CHUNK_SIZE, (cz - 1) * CHUNK_SIZE, CHUNK_SIZE * 3);
  return { at, letIn: over && ((x: number, z: number) => over(cx * CHUNK_SIZE + x, cz * CHUNK_SIZE + z)) };
}

/** The chunk's mesh with smooth ground (world/smoothChunk.ts), read from its own blocks and its eight neighbours'. */
function smoothChunkMesh(cx: number, cz: number, key: string, blocks: Uint8Array, own: Uint8Array) {
  const sources: Cells[] = [];
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const nkey = `${cx + dx}_${cz + dz}`;
      const nb = dx === 0 && dz === 0 ? blocks : chunkBlocks(cx + dx, cz + dz, nkey);
      sources.push({ blocks: nb, ground: groundChunks.get(nkey)! }); // made with the blocks
    }
  }
  const columns = columnsOf(cx, cz, key);
  const { mesh, field, height, kind, type } = meshSmoothChunk({
    cx, cz, blocks, ground: own, biomeIds: biomeChunks.get(key), columns, clothed: riftClothes(noise2D, landBeforeMissions(noise2D), cx, cz),
    chunkAt: (dx: number, dz: number) => sources[(dz + 1) * 3 + (dx + 1)], hollowAt: (dx, dz) => hollowChunks.get(`${cx + dx}_${cz + dz}`), generateMesh,
  });
  // The light under the ground, and the ore in its walls.
  const { at, letIn } = litRound(cx, cz, blocks);
  const { sides, ores } = lightChunk(mesh, at, letIn, field, height, (stands) => fungusGlows(cavesNear(noise2D, (cx + 0.5) * CHUNK_SIZE, (cz + 0.5) * CHUNK_SIZE, CHUNK_SIZE / 2 + FUNGUS_GLOW_M), cx, cz, stands));
  const was = lightChunks.get(key);
  if (was) for (let slot = 0; slot < 9; slot++) if (was[slot] !== sides[slot]) relit.set(`${cx + (slot % 3) - 1}_${cz + Math.floor(slot / 3) - 1}`, [cx + (slot % 3) - 1, cz + Math.floor(slot / 3) - 1]);
  lightChunks.set(key, sides);
  // A felled tree's stay with its stump, and after it: the ground there does not move with the axe.
  const trunks: Trunk[] = [];
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) for (const { x, z, kind: k, seed } of treeChunks.get(`${cx + dx}_${cz + dz}`) ?? []) trunks.push({ x: dx * CHUNK_SIZE + x + 0.5, z: dz * CHUNK_SIZE + z + 0.5, r: trunkRadius(TREE_KINDS[k], seed) });
  const placed = (x: number, y: number, z: number) => { const ax = chunkOf(x), az = chunkOf(z); return !!chunkModifications.get(`${cx + ax}_${cz + az}`)?.has(getIndex(x - ax * CHUNK_SIZE, y, z - az * CHUNK_SIZE)); };
  return { ...mesh, ores, cliffs: carveCliffs(mesh, cx, cz, reliefRests({ kind, type, height }, placed, trunks)) };
}

/** The chunk's apron columns (world/smoothChunk.ts chunkColumns), kept while the chunk is. */
function columnsOf(cx: number, cz: number, key: string) {
  let columns = columnChunks.get(key);
  if (!columns) {
    const around: Surface[] = [];
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) around.push(surfaceOf(cx + dx, cz + dz));
    columns = chunkColumns((dx, dz) => around[slotOf(dx, dz)]);
    columnChunks.set(key, columns);
  }
  return columns;
}

/** The chunk's own columns, kept while its blocks are. */
function surfaceOf(cx: number, cz: number) {
  const key = `${cx}_${cz}`;
  let surface = surfaceChunks.get(key);
  if (!surface) {
    surface = chunkSurface(noise2D, cx, cz);
    surfaceChunks.set(key, surface);
  }
  return surface;
}

/**
 * The chunks whose apron holds chunk-local column (x, z): the ones across each edge and corner within APRON of it. The
 * apron is the surface's and its shading's, so a neighbour whose border vertices read the column is redrawn with it.
 */
type At = [cx: number, cz: number];
function seamNeighbours(cx: number, cz: number, x: number, z: number) {
  const dxs = x < APRON ? [0, -1] : x >= CHUNK_SIZE - APRON ? [0, 1] : [0];
  const dzs = z < APRON ? [0, -1] : z >= CHUNK_SIZE - APRON ? [0, 1] : [0];
  const out: At[] = [];
  for (const dz of dzs) for (const dx of dxs) if (dx !== 0 || dz !== 0) out.push([cx + dx, cz + dz]);
  return out;
}

/** Re-mesh a loaded chunk; one the game has not loaded has no mesh to correct. */
function remeshIfLoaded(cx: number, cz: number) {
  const key = `${cx}_${cz}`;
  if (loadedKeys.has(key) && chunks.has(key)) postChunkMesh(cx, cz, key);
}

const DUNGEON_BLUEPRINT: [dx: number, dy: number, dz: number, block: number][] = [];

function initDungeonBlueprint() {
  const h = 6;
  const halfW = 6;
  const halfD = 6;

  for (let dy = 0; dy < h; dy++) {
    for (let dz = -halfD; dz <= halfD; dz++) {
      for (let dx = -halfW; dx <= halfW; dx++) {
        let blockType = 0; // Air to carve out center

        const isWall = dx === -halfW || dx === halfW || dz === -halfD || dz === halfD;
        const isFloor = dy === 0;
        const isCeiling = dy === h - 1;

        if (isFloor || isCeiling) {
          blockType = 3; // Stone floor/ceiling
        } else if (isWall) {
          blockType = 3; // Stone walls
        }

        // Corner Pillars inside the room
        const isCorner = (Math.abs(dx) === halfW - 1) && (Math.abs(dz) === halfD - 1);
        if (isCorner && !isFloor && !isCeiling) {
          blockType = 6; // Wood pillars
        }

        // Central Altar Pedestal (dy = 1)
        if (dy === 1 && Math.abs(dx) <= 1 && Math.abs(dz) <= 1) {
          if (dx === 0 && dz === 0) {
            blockType = 4; // Treasure block (Sand)
          } else {
            blockType = 5; // Marble border (Snow)
          }
        }

        // Entries
        const isDoorway = (dz === -halfD || dz === halfD) && Math.abs(dx) <= 1 && dy >= 1 && dy <= 3;
        if (isDoorway) {
          blockType = 0;
        }

        DUNGEON_BLUEPRINT.push([dx, dy, dz, blockType]);
      }
    }
  }
}

/** The top cell of the land at a world column, as this worker builds it. */
function surfaceTopAt(x: number, z: number) {
  const cx = chunkOf(x), cz = chunkOf(z);
  return surfaceOf(cx, cz).topY[columnIndex(x - cx * CHUNK_SIZE, z - cz * CHUNK_SIZE)];
}

/** Whether a world cell is air or water, in the chunks made so far; none of the rest is. For one question: it keeps the chunk it was last asked of. */
function airNow() {
  let atX = NaN, atZ = NaN, blocks: Uint8Array | undefined;
  return (x: number, y: number, z: number) => {
    const cx = chunkOf(x), cz = chunkOf(z);
    if (cx !== atX || cz !== atZ) { atX = cx; atZ = cz; blocks = chunks.get(`${cx}_${cz}`); }
    return y >= 0 && y < CHUNK_HEIGHT && !!blocks && isOpen(blocks[getIndex(x - cx * CHUNK_SIZE, y, z - cz * CHUNK_SIZE)]);
  };
}

/** Writes the chunk's dungeon room, if it has one; with `terrainPass`, clears each cell written there too, so a wall that matches the rock it
 *  replaced is still a cube and not ground. */
function stampStructures(blocks: Uint8Array, cx: number, cz: number, terrainPass: Uint8Array | null) {
  if (!isDungeonChunk(cx, cz)) return false;
  const middleX = cx * CHUNK_SIZE + DUNGEON_CENTRE_OFFSET, middleZ = cz * CHUNK_SIZE + DUNGEON_CENTRE_OFFSET;
  if (!roomCovered(middleX, middleZ, surfaceTopAt) || seaKeepsWhole(noise2D, middleX, middleZ, landBeforeMissions(noise2D))) return false;
  if (DUNGEON_BLUEPRINT.length === 0) initDungeonBlueprint();
  for (const [dx, dy, dz, blockType] of DUNGEON_BLUEPRINT) {
    const i = getIndex(DUNGEON_CENTRE_OFFSET + dx, DUNGEON_FLOOR_Y - 1 + dy, DUNGEON_CENTRE_OFFSET + dz); // dy 0 is the stone floor
    blocks[i] = blockType;
    if (terrainPass) terrainPass[i] = 0;
  }
  return true;
}

function spawnSupportBeams(blocks: Uint8Array, cx: number, cz: number) {
  const startX = cx * CHUNK_SIZE;
  const startZ = cz * CHUNK_SIZE;

  for (let z = 0; z < CHUNK_SIZE; z++) {
    const worldZ = startZ + z;
    if (worldZ % 10 !== 0) continue;

    for (let x = 0; x < CHUNK_SIZE; x++) {
      const worldX = startX + x;
      if (worldX % 10 !== 0) continue;

      for (let y = 1; y < 18; y++) {
        const floorIdx = getIndex(x, y - 1, z);
        const cellIdx = getIndex(x, y, z);
        
        if (blocks[cellIdx] === 0 && blocks[floorIdx] === 3) {
          let ceilingY = -1;
          for (let cy = y + 1; cy < 22; cy++) {
            const ceilingIdx = getIndex(x, cy, z);
            if (blocks[ceilingIdx] === 3) {
              ceilingY = cy;
              break;
            }
            if (blocks[ceilingIdx] !== 0) {
              break;
            }
          }

          if (ceilingY !== -1) {
            const tunnelHeight = ceilingY - y;
            if (tunnelHeight >= 3 && tunnelHeight <= 6) {
              // Along z every twentieth metre, along x between. A frame whose post falls in the next chunk is not built: that
              // chunk never writes it, and the wood hung from nothing. Nor is one in a dungeon's room, whose floor and
              // ceiling read as a tunnel's: its posts stood on the guardians' places.
              const alongZ = worldX % 20 === 0, across = alongZ ? z : x;
              const inRoom = isDungeonChunk(cx, cz) && Math.abs(x - DUNGEON_CENTRE_OFFSET) <= DUNGEON_HALF_EXTENT + 1 && Math.abs(z - DUNGEON_CENTRE_OFFSET) <= DUNGEON_HALF_EXTENT + 1
                && ceilingY >= DUNGEON_FLOOR_Y - 1 && y <= DUNGEON_CEILING_Y;
              if (across > 0 && across < CHUNK_SIZE - 1 && !inRoom) {
                for (let step = -1; step <= 1; step++) {
                  const px = alongZ ? x : x + step, pz = alongZ ? z + step : z;
                  for (let py = step === 0 ? ceilingY - 1 : y; py < ceilingY; py++) blocks[getIndex(px, py, pz)] = 6;
                }
              }
              y = ceilingY;
            }
          }
        }
      }
    }
  }
}

/** The blocks as the terrain pass left them, for the chunk being generated. */
const terrainPassBuf = new Uint8Array(VOLUME);

function generateChunkData(cx: number, cz: number) {
  const blocks = new Uint8Array(VOLUME);
  const startX = cx * CHUNK_SIZE;
  const startZ = cz * CHUNK_SIZE;
  const landAt = landBeforeMissions(noise2D);

  // 1. Raw Biome & Height Grid Generation. The columns' surfaces (height, climate biome, beach and the altitude lines) come
  // from the shared world/columnSurface.ts, which reads world/heightAt.ts computeHeight: climate.ts reads the SAME
  // function, so the voxels and the main thread's sampler cannot drift (the heightat-single-source gate).
  const surface = surfaceOf(cx, cz), roof = roofs(noise2D, cx, cz, surface.topY);
  let highest = SEA_LEVEL;
  for (let z = 0; z < CHUNK_SIZE; z++) {
    for (let x = 0; x < CHUNK_SIZE; x++) {
      const worldX = startX + x;
      const worldZ = startZ + z;
      const c = columnIndex(x, z);
      const surfaceY = surface.topY[c];
      if (surfaceY > highest) highest = surfaceY;
      // The ground: its surface block, three of the block under it, then stone.
      for (let y = 0; y < surfaceY - 3; y++) blocks[voxelIndex(x, y, z)] = 3;
      for (let y = Math.max(0, surfaceY - 3); y < surfaceY; y++) blocks[voxelIndex(x, y, z)] = surface.second[c];
      blocks[voxelIndex(x, surfaceY, z)] = surface.top[c];
      // Water up to the sea level over it, air above.
      for (let y = surfaceY + 1; seaFillsCell(y, surfaceY); y++) blocks[voxelIndex(x, y, z)] = 9;
      // Swiss Cheese 3D Caves Noise carving. THE CELLS AT y 0 ARE THE WORLD'S FLOOR: nothing lies under them. Carved, a
      // cave floor opened onto the void in about a fifth of the columns round the spawn (registry
      // REVIEW:l4:caves-open-the-world-floor), and a player walking a cave fell out of the world
      // (tests/gates/world-floor-gates.test.js). Under the wild lands' ranges a column is up to 200 m of rock; caves stop
      // at CAVE_TOP, so a mountain costs the generator no more 3D noise than the home valley's columns do.
      // None under the pirate sea or its islands (src/sea/seaColumn.ts).
      const caveTop = seaKeepsWhole(noise2D, worldX, worldZ, landAt) ? 0 : Math.min(roof[c] - 4, CAVE_TOP);
      for (let y = 1; y < caveTop; y++) {
        if (noise3D(worldX * 0.04, y * 0.08, worldZ * 0.04) > (y < 20 ? 0.3 : 0.45)) blocks[voxelIndex(x, y, z)] = 0;
      }
    }
  }

  // 2. Smooth Deep Caves via 3D Cellular Automata (below Y < 20)
  applyCaveCA(blocks, CHUNK_SIZE, CAVE_CA_RANGE_HEIGHT);
  // 2b. The caves that open in a hillside, with their ore, through whatever the noise left there.
  const hollow = carveCaves(blocks, cx, cz, cavesNear(noise2D, startX + CHUNK_SIZE / 2, startZ + CHUNK_SIZE / 2, CHUNK_SIZE / 2), surface.topY);
  if (hollow) hollowChunks.set(`${cx}_${cz}`, hollow);
  if (isStacked(noise2D) && openWater(noise2D, startX + CHUNK_SIZE / 2, startZ + CHUNK_SIZE / 2)) {
    for (let z = 0; z < CHUNK_SIZE; z++) for (let x = 0; x < CHUNK_SIZE; x++) {
      const hole = holeAt(noise2D, startX + x, startZ + z);
      if (hole) for (let y = hole.from, top = Math.min(hole.to, surface.topY[columnIndex(x, z)]! - 6); y <= top; y++) blocks[voxelIndex(x, y, z)] = 0;
    }
  }
  const ores = hollow?.ore ?? [];
  if (!seaKeepsWhole(noise2D, startX + CHUNK_SIZE / 2, startZ + CHUNK_SIZE / 2, landAt)) pocketVeins(blocks, cx, cz, roof, worldSeed, (x, y, z) => noise3D(x * 0.04, y * 0.08, z * 0.04) - (y < 20 ? 0.3 : 0.45), ores);
  oreChunks.set(`${cx}_${cz}`, ores);
  // The terrain pass ends here: with smooth ground on, its bytes are what natural ground is (world/smoothChunk.ts). It
  // filled no cell over `highest`, so only the layers up to it are kept.
  const terrainCells = (highest + 1) * CHUNK_AREA;
  const terrainPass = smoothGround ? terrainPassBuf : null;
  if (terrainPass) terrainPass.set(blocks.subarray(0, terrainCells));

  // 3. Stamp Asynchronous Blueprint Structures (Cobblestone Dungeon chambers)
  if (stampStructures(blocks, cx, cz, terrainPass)) hallChunks.add(`${cx}_${cz}`);

  // 4. Spawn Cavern Wooden Support Arch Beams (inside tunnels)
  spawnSupportBeams(blocks, cx, cz);

  // 5. The trees (world/treePlanting.ts) and the desert's cacti. Every tree is recorded (world/treeSpots.ts), and drawn as a
  //    grown one, never as these blocks.
  const trees: TreeRecord[] = [];
  const tops = new Map<number, { y: number; block: number }>();
  /** The top solid cell of a world column of this chunk, and its block. */
  const surfaceAt = (worldX: number, worldZ: number) => {
    const x = worldX - startX, z = worldZ - startZ, c = columnIndex(x, z);
    let top = tops.get(c);
    if (!top) {
      let y = CHUNK_HEIGHT - 1, block = 0;
      for (; y >= 0; y--) {
        block = blocks[voxelIndex(x, y, z)];
        if (block > 0 && block !== 9) break;
      }
      tops.set(c, top = { y, block: y < 0 ? 0 : block });
    }
    return top;
  };
  for (const t of plantChunk({ noise2D, hash: vegRandom, cx, cz, surfaceAt })) {
    const x = t.x - startX, z = t.z - startZ, { y: surfaceY } = surfaceAt(t.x, t.z);
    const { trunk, leaves } = treeCells(t.kind, vegRandom(t.x, t.z, 2), t.seed);
    const cells: number[] = [], vals: number[] = [];
    const grow = ([dx, dy, dz]: readonly number[], block: number) => {
      const nx = x + dx, ny = surfaceY + dy, nz = z + dz;
      if (nx < 0 || nx >= CHUNK_SIZE || nz < 0 || nz >= CHUNK_SIZE || ny >= CHUNK_HEIGHT) return;
      const i = voxelIndex(nx, ny, nz);
      if (blocks[i] !== 0 && (blocks[i] !== 9 || block !== 6)) return; // never through rock, nor another tree; a trunk of the shallows stands in the water
      blocks[i] = block;
      cells.push(i);
      vals.push(block);
    };
    for (const c of trunk) grow(c, 6);
    for (const c of leaves) grow(c, 7);
    trees.push(treeRecord(x, surfaceY + 1, z, TREE_KIND[t.kind], t.seed, cells, vals));
  }
  const cacti: CactusRecord[] = [];
  for (const c of plantCacti({ noise2D, hash: vegRandom, cx, cz, surfaceAt })) {
    const x = c.x - startX, z = c.z - startZ, { y: surfaceY } = surfaceAt(c.x, c.z);
    let grown = 0;
    while (grown < c.cells && surfaceY + grown + 1 < CHUNK_HEIGHT) {
      const i = voxelIndex(x, surfaceY + grown + 1, z);
      if (blocks[i] !== 0) break; // don't grow the cactus through rock
      blocks[i] = 8;
      grown++;
    }
    if (grown > 0) cacti.push(cactusRecord(x, surfaceY + 1, z, grown));
  }

  // 5b. Stamp the crafted HOME ANCHOR plinth (origin chunks only). AFTER foliage so it clears any
  //     tree in its footprint; BEFORE the player-mod replay so player edits still win. NO-RE-MESH
  //     (baked into the chunk array here, meshed once like all gen output).
  stampHomeAnchor(blocks, cx, cz);
  // 5c. Flatten a small terrace under each frontier-outpost building so they sit flush (M-HUB). Same
  //     timing/constraints as stampHomeAnchor (after foliage, before player-mod replay). NO-RE-MESH.
  stampHub(blocks, cx, cz);
  // 5d. The missions' places (missions/stamp.ts), over whatever grew there and under the player's own edits.
  if (stampMissions(blocks, cx, cz, terrainPass, noise2D, landAt)) missionCaves.add(`${cx}_${cz}`);

  // Natural ground is what the terrain pass left and nothing after it touched; an edit below takes its cell from it.
  const ground = terrainPass ? groundMask(blocks, terrainPass, terrainCells) : null;

  // 6. Apply late player in-game block modifications over the chunk data
  const mods = chunkModifications.get(`${cx}_${cz}`);
  if (mods) {
    for (const [idx, type] of mods.entries()) {
      // A save from before a mission stood here may have dug or built where its walls are now: the walls win, or the room
      // would open onto the rock (nothing in play can make such an edit).
      const ward = wardAt(noise2D, landAt, startX + (idx % CHUNK_SIZE), Math.floor(idx / (CHUNK_SIZE * CHUNK_SIZE)), startZ + (Math.floor(idx / CHUNK_SIZE) % CHUNK_SIZE));
      if (ward === 'stone') continue;
      blocks[idx] = type;
      if (ground) clearGround(ground, idx);
    }
  }

  // What those changes brought down lies down: no crown hangs over a cut (world/treeCut.ts), and a cactus ends where it was cut.
  for (const rec of trees) settleTree(blocks, rec, mods);
  for (const rec of cacti) settleCactus(blocks, rec, mods);

  // Q14 BIOME TINT: one id per COLUMN (biome is a 2D climate property). The mesher bakes it into a free vertex channel.
  biomeChunks.set(`${cx}_${cz}`, surface.biome);
  treeChunks.set(`${cx}_${cz}`, trees);
  cactusChunks.set(`${cx}_${cz}`, cacti);
  if (ground) groundChunks.set(`${cx}_${cz}`, ground);
  return blocks;
}
