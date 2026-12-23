import { makeWorldNoise, vegRandom as vegRandomFor } from './worldNoise.js';
import { DEFAULT_WORLD_SEED, resolveWorldSeed } from './worldSeed.js';
import { stampHomeAnchor, stampHub, hearthDistance, HEARTH_CLEAR } from './homeAnchor.js';
import { SEA_LEVEL, seaFillsCell } from './oceanProfile.js';
import { pickBiome, BIOME_TINT } from './biomeTable.js';
import { stampChunkRadius, blueprintHalfExtent, isDungeonChunk, DUNGEON_CENTRE_OFFSET, DUNGEON_FLOOR_Y } from './dungeonStamp.js';
import { applyCaveCA } from './caveCA.js';
// How many y layers the cave CA covers. Caves are a below-y20 feature; smoothing above that would chew
// at the surface silhouette.
const CAVE_CA_RANGE_HEIGHT = 20;
import { pineShape, acaciaShape, swampShape, jungleShape } from './foliage.js';
import { computeHeight, landBeforeMissions } from './heightAt.js';
import { stampMissions, wardAt } from '../missions/stamp.js';
import { missionTreeless } from '../missions/sites.js';
import { riftTreeless } from '../missions/rift/site.ts';
import { onPupTrail } from '../missions/pup/where.ts';
import { seaKeepsWhole, seaTreeless } from '../sea/seaColumn.js';
import { aboveTreeLine } from './columnSurface.js';
import { oreCodeFor } from './oreGen.js';
import { linearRgbToHex } from '../game/colorHex.js';
import { columnTops, GRASS_CODE } from './grassField.js';
import { meadowClumps, standingGround, MEADOW_LAYERS } from './meadow.js';
import { generateMesh } from './mesher.js';
import { TREE_KIND } from './treeKinds.js';
import { treeRecord, standingTrees } from './treeSpots.js';
import { packMesh, packIndices } from './chunkPayload.js';
import { groundHeight, cubeIsGround, APRON, SPAN } from './smoothMesher.js';
import { chunkSurface, chunkColumns, meshSmoothChunk, slotOf, groundMask, isGround, clearGround, meadowGround } from './smoothChunk.js';
import { GROUND_SMOOTH } from './groundMode.js';
import { CHUNK_SIZE, CHUNK_HEIGHT, CHUNK_VOLUME, CHUNK_AREA, voxelIndex, columnIndex, chunkOf, layersUsed } from './chunkLayout.js';

// Constants: the chunk geometry and the block layout are chunkLayout.js's (R7.2/R7.3).
const VOLUME = CHUNK_VOLUME;
// Caves are carved below this height only. The home valley's surface tops out near y 60, so every cave there is
// carved as before; under a wild-lands range the rock above it stays solid and costs no 3D noise.
const CAVE_TOP = 72;

let noise2D;
let noise3D;

// In-memory chunk storage (so we can re-mesh on block updates)
// Map of chunkKey ("cx_cz") to Uint8Array
const chunks = new Map();
// Q14: per-chunk biome ids, cached ALONGSIDE `chunks` rather than folded into it. `chunks` stores a raw
// Uint8Array that several call sites index directly (`blocks[index]`), so changing its shape to carry a
// second array would have broken every one of them — a parallel map is the smaller blast radius.
const biomeChunks = new Map();
const chunkModifications = new Map();
// Every chunk's grown trees (world/treeSpots.js records), kept and evicted in lockstep with `chunks`.
const treeChunks = new Map();
// The tree the foliage pass is growing: the cells it writes and what it writes there (growCell).
const treeCells = [];
const treeVals = [];
function growCell(blocks, index, block) {
  blocks[index] = block;
  treeCells.push(index);
  treeVals.push(block);
}
// Smooth ground (World W2, the default; `?ground=cubes` turns it off, world/groundMode.js). With it on, every chunk
// also keeps its ground mask (one bit a cell: which cells are natural ground, world/smoothChunk.js) and its apron
// columns' surface, both evicted in lockstep with `chunks`. A chunk's smooth surface reads one cell into each
// neighbour, so the worker builds the blocks of all eight neighbours before it meshes a chunk, and keeps a chunk's
// blocks while it or any neighbour is loaded (`loadedKeys`): a seam is then meshed from the same cells on both sides,
// whatever order chunks arrive in. Off, none of this runs and the worker posts exactly what it did before.
let smoothGround = false;
const groundChunks = new Map();
const columnChunks = new Map();
// Every chunk's own columns (world/smoothChunk.js chunkSurface), which its generation and its neighbours' aprons read.
const surfaceChunks = new Map();
const loadedKeys = new Set();
// The `seq` of the last placement edit applied (world/placeAtHit.js numbers each through world/placedCellColliders.js).
// Every mesh posted after it holds that edit and every earlier one, since messages are handled in order; the main thread
// retires a placed cell's stand-in collider only on a mesh of its chunk stamped at or past the cell's seq.
let lastEditSeq = 0;
// What the game holds of each chunk it was sent: its meadow's digest and layers, and whether its trees are the ones it has. A re-mesh
// leaves out the meadow and the trees an edit did not touch (world/chunkStreamer.js keepUnchanged puts back the ones
// that stand), so the game rebuilds no grass, no tree and no tree collider for them.
const sentMeadow = new Map();
// How many of the meadow's layers the game's quality tier draws at most (`meadow_layers`), so how many are built and sent:
// two at low, four at medium, all twelve at high.
let meadowLayers = MEADOW_LAYERS;
const treesHeld = new Set();

// The world's seed: the noise and the vegetation hash both derive from it. Vegetation hashes the world column rather
// than drawing Math.random(), so the same seed regenerates the same world in any chunk order.
let worldSeed = DEFAULT_WORLD_SEED;
function vegRandom(worldX, worldZ, salt) {
  return vegRandomFor(worldSeed, worldX, worldZ, salt);
}

// A seed is a world: its chunks and its block edits are that world's, so a re-seed drops both (an edit is a cell of
// the world it was made in). A world load re-seeds first and then reads its own edits in (load_modifications).
function seedWorld(seed) {
  worldSeed = resolveWorldSeed(seed);
  ({ noise2D, noise3D } = makeWorldNoise(worldSeed));
  chunkModifications.clear();
  chunks.clear();
  biomeChunks.clear();
  treeChunks.clear();
  surfaceChunks.clear();
  clearDerived();
}

function clearDerived() {
  sentMeadow.clear();
  treesHeld.clear();
  groundChunks.clear();
  columnChunks.clear();
}

/** @type {(message: import('./landMessages.ts').FromLand, buffers?: Transferable[]) => void} */
const tell = (message, buffers) => self.postMessage(message, buffers);

/** @param {MessageEvent<import('./landMessages.ts').ToLand>} e */
self.onmessage = function(e) {
  const { type, payload } = e.data;

  if (type === 'init') {
    smoothGround = !!payload && payload.ground === GROUND_SMOOTH;
    meadowLayers = payload?.meadowLayers ?? MEADOW_LAYERS;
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
  // A removal's block_broken carries back who asked for it (`source`) and what they are owed in place of the block
  // (`drop`), so the main thread pays, counts and sounds the block this broke, never a click that broke nothing
  // (world/mineAtHit.js creditBrokenBlock).
  else if (type === 'update_block') {
    const { cx, cz, x, y, z, blockType, seq, source, drop } = payload;
    if (typeof seq === 'number') lastEditSeq = seq;
    const key = `${cx}_${cz}`;
    const blocks = chunkBlocks(cx, cz, key);
    const index = getIndex(x, y, z);
    if (index >= 0 && index < VOLUME) {
      const prevBlock = blocks[index];
      const groundChanged = writeVoxel(cx, cz, x, z, blocks, index, blockType);
      if (blockType === 0 && prevBlock !== 0) {
        tell({ type: 'block_broken', payload: { ...brokenBlock(cx, cz, x, y, z, prevBlock), source, drop } });
      }
      postChunkMesh(cx, cz, key);
      if (groundChanged) for (const [ncx, ncz] of seamNeighbours(cx, cz, x, z)) remeshIfLoaded(ncx, ncz);
    }
  }
  // A batch of cell edits (world/cellEdits.js): a cell changes only into the other kind, so a block fills only air or
  // water and a removal (blockType 0) takes only a solid block. A footprint therefore never replaces one block with
  // another, never drains water, and never writes outside the world. The reply names the cells changed, and carries the
  // blocks a removal took in place of a block_broken for each, before the meshes; then every chunk the batch names is
  // re-meshed once, the edited ones before a neighbour whose seam they changed, stamped with the batch's last seq, so the stand-in of a cell that was not changed retires on that
  // mesh like the rest (world/placedCellColliders.js).
  else if (type === 'edit_cells') {
    const { id, blockType, cells } = payload;
    const applied = [];
    const broken = [];
    const named = new Map(), seams = new Map();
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
      const empty = prevBlock === 0 || prevBlock === 9;
      if (blockType === 0 ? empty : !empty) return;
      if (writeVoxel(cx, cz, x, z, blocks, index, blockType)) for (const [ncx, ncz] of seamNeighbours(cx, cz, x, z)) seams.set(`${ncx}_${ncz}`, [ncx, ncz]);
      if (blockType === 0) broken.push(brokenBlock(cx, cz, x, c.y, z, prevBlock));
      applied.push(i);
    });
    tell({ type: 'cells_edited', payload: { id, applied, broken } });
    for (const [key, [cx, cz]] of named) postChunkMesh(cx, cz, key);
    for (const [key, [ncx, ncz]] of seams) if (!named.has(key)) remeshIfLoaded(ncx, ncz);
  }
  // The tier changed. Stepped down, the chunks there keep the layers they have and draw fewer; stepped up, each chunk with
  // too few is sent its meadow again, one a turn, so an edit waits for one of them at most.
  else if (type === 'meadow_layers') {
    meadowLayers = payload.layers;
    if (!regrowing) regrowNext();
  }
  // Cells a friend changed (net/worldSync.js), wherever they are: every one is kept for when its chunk loads, and only a
  // chunk drawn now is written and meshed again.
  else if (type === 'friend_edits') {
    const drawn = new Map();
    // Null puts a cell back as it was made, which only making its chunk again can tell.
    const remade = new Set();
    for (const [x, , z, blockType] of payload.cells) if (blockType === null) remade.add(`${chunkOf(x)}_${chunkOf(z)}`);
    for (const [x, y, z, blockType] of payload.cells) {
      const cx = chunkOf(x), cz = chunkOf(z);
      const lx = x - cx * CHUNK_SIZE, lz = z - cz * CHUNK_SIZE;
      const key = `${cx}_${cz}`;
      const blocks = remade.has(key) ? null : chunks.get(key);
      const index = getIndex(lx, y, lz);
      if (blockType === null) chunkModifications.get(key)?.delete(index);
      else if (blocks) {
        const was = blocks[index];
        const groundChanged = writeVoxel(cx, cz, lx, lz, blocks, index, blockType);
        if (blockType === 0 && was !== 0) tell({ type: 'block_broken', payload: { ...brokenBlock(cx, cz, lx, y, lz, was), source: 'friend' } });
        drawn.set(key, [cx, cz]);
        if (groundChanged) for (const [ncx, ncz] of seamNeighbours(cx, cz, lx, lz)) drawn.set(`${ncx}_${ncz}`, [ncx, ncz]);
      } else {
        if (!chunkModifications.has(key)) chunkModifications.set(key, new Map());
        chunkModifications.get(key).set(index, blockType);
      }
    }
    for (const key of remade) {
      if (!chunks.has(key)) continue;
      const [cx, cz] = key.split('_').map(Number);
      dropChunk(key);
      forgetSent(key);
      drawn.set(key, [cx, cz]);
    }
    for (const [key, [cx, cz]] of drawn) if (smoothGround ? loadedKeys.has(key) : chunks.has(key) || remade.has(key)) postChunkMesh(cx, cz, key);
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
    chunkModifications.clear();
    chunks.clear();
    biomeChunks.clear(); // same lockstep as the delete above
    treeChunks.clear();
    surfaceChunks.clear();
    clearDerived();

    if (Array.isArray(modifications)) {
      for (const [cx, cz, index, blockType] of modifications) {
        const modKey = `${cx}_${cz}`;
        if (!chunkModifications.has(modKey)) {
          chunkModifications.set(modKey, new Map());
        }
        chunkModifications.get(modKey).set(index, blockType);
      }
    }
    tell({ type: 'load_modifications_done' });
  }
};

const getIndex = voxelIndex;

/** A chunk's blocks and everything kept beside them, evicted in LOCKSTEP, or a parallel map is a leak. */
function dropChunk(key) {
  chunks.delete(key);
  biomeChunks.delete(key);
  treeChunks.delete(key);
  surfaceChunks.delete(key);
  groundChunks.delete(key);
  columnChunks.delete(key);
}

/** Whether chunk (cx, cz) or one of its eight neighbours is loaded. */
function neighbourLoaded(cx, cz) {
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (loadedKeys.has(`${cx + dx}_${cz + dz}`)) return true;
  return false;
}

/** The chunk's voxels, generated (with the player's edits replayed) the first time an edit reaches it. */
function chunkBlocks(cx, cz, key) {
  let blocks = chunks.get(key);
  if (!blocks) {
    blocks = generateChunkData(cx, cz);
    chunks.set(key, blocks);
  }
  return blocks;
}

/** Drops the record of what the game holds of a chunk, so its next mesh carries everything. */
function forgetSent(key) {
  sentMeadow.delete(key);
  treesHeld.delete(key);
}

/**
 * What a cell gives the smooth ground of every chunk that reads it: 0 where it is air to the field (air, water, a cube
 * standing on the ground or buried deep), else its kind and block. Two cells that read the same draw the same surface.
 */
function groundCode(ground, topY, blocks, index) {
  const b = blocks[index];
  if (isGround(ground, index)) return 256 + b;
  return cubeIsGround(b, Math.floor(index / CHUNK_AREA), topY) ? 512 + b : 0;
}

/** One voxel edit: written, and kept in the chunk's edit table. Answers whether the smooth ground there changed, which a
 *  neighbour across a seam has to be meshed again for: a block set on the ground, or a tree felled, changes none. */
function writeVoxel(cx, cz, x, z, blocks, index, blockType) {
  const key = `${cx}_${cz}`;
  const ground = groundChunks.get(key), topY = ground ? surfaceOf(cx, cz).topY[columnIndex(x, z)] : 0;
  const before = ground ? groundCode(ground, topY, blocks, index) : 0;
  blocks[index] = blockType;
  if (ground) clearGround(ground, index);
  if (treesHeld.has(key) && treeChunks.get(key).some((rec) => rec.cells.includes(index))) treesHeld.delete(key);
  if (!chunkModifications.has(key)) {
    chunkModifications.set(key, new Map());
  }
  chunkModifications.get(key).set(index, blockType);
  return !!ground && groundCode(ground, topY, blocks, index) !== before;
}

/** A removed block, for its drop and its debris: where it was, what it was, and its colour. */
function brokenBlock(cx, cz, x, y, z, prevBlock) {
  const colorArray = BLOCK_COLORS[prevBlock] || [1, 1, 1];
  return {
    x: cx * CHUNK_SIZE + x,
    y,
    z: cz * CHUNK_SIZE + z,
    color: linearRgbToHex(colorArray), // BLOCK_COLORS are LINEAR; encode to sRGB so debris isn't double-darkened
    blockType: prevBlock
  };
}

/** The blocks standingTrees splits a chunk with trees into, for the chunk being meshed. */
const treeScratch = { drawn: new Uint8Array(VOLUME), shape: new Uint8Array(VOLUME) };

/** The chunk's ground, cubes, meadow and standing trees, from its blocks as they are now. */
function buildChunk(cx, cz, key) {
  // A standing tree is drawn as its model (render/TreeField.jsx), so its cells leave the blocks the mesher draws; its
  // cells still collide, as their own trimesh (`treeShape`).
  const { drawn: blocks, spots: trees, shape } = standingTrees(chunkBlocks(cx, cz, key), treeChunks.get(key), {
    originX: cx * CHUNK_SIZE, originZ: cz * CHUNK_SIZE, footY: (rec) => treeFootY(cx, cz, key, rec), scratch: treeScratch,
  });
  const meshData = smoothGround ? smoothChunkMesh(cx, cz, key, blocks) : generateMesh(cx, cz, blocks, biomeChunks.get(key));
  const { topCodes, topYs } = columnTops(blocks, getIndex, CHUNK_SIZE, layersUsed(blocks));
  return { meshData, meadow: chunkMeadow(cx, cz, key, blocks, topCodes, topYs, meshData), trees, shape };
}

/** A chunk's mesh, with its meadow (an edit regrows it as generation grows it) and its trees where the game does not hold
 *  them already, stamped with the last placement seq applied. */
function postChunkMesh(cx, cz, key) {
  const { meshData, meadow, trees, shape } = buildChunk(cx, cz, key);
  const payload = { cx, cz, ...packMesh(meshData), editSeq: lastEditSeq, kept: [] };
  const digest = arrayDigest(meadow.origins);
  if (sentMeadow.get(key)?.digest !== digest) {
    payload.meadow = meadow;
    sentMeadow.set(key, { digest, layers: heldLayers(meadow) });
  } else payload.kept.push('meadow');
  if (!treesHeld.has(key)) {
    const treeShape = shape ? generateMesh(cx, cz, shape, biomeChunks.get(key)) : null;
    payload.trees = trees;
    payload.treeShape = treeShape ? { positions: treeShape.positions, indices: packIndices(treeShape.indices, treeShape.positions.length / 3) } : null;
    treesHeld.add(key);
  } else payload.kept.push('trees', 'treeShape');
  tell({ type: 'chunk_mesh', payload }, arrayBuffers(payload));
}

/** A chunk with no grass has every layer it will ever have. */
const heldLayers = (meadow) => (meadow.columns > 0 ? meadow.layers : MEADOW_LAYERS);

let regrowing = false;
/** Sends the first chunk whose meadow has fewer layers than the tier draws its whole one, and comes back for the next. */
function regrowNext() {
  regrowing = false;
  for (const [key, { layers }] of sentMeadow) {
    if (layers >= meadowLayers) continue;
    const [cx, cz] = key.split('_').map(Number);
    const { meadow } = buildChunk(cx, cz, key);
    sentMeadow.set(key, { digest: arrayDigest(meadow.origins), layers: heldLayers(meadow) });
    tell({ type: 'chunk_meadow', payload: { cx, cz, meadow } }, arrayBuffers(meadow));
    regrowing = true;
    setTimeout(regrowNext, 0);
    return;
  }
}

/** Every typed array's buffer in a message, to hand over rather than copy. */
function arrayBuffers(value, out = []) {
  if (ArrayBuffer.isView(value)) out.push(value.buffer);
  else if (value && typeof value === 'object') for (const v of Object.values(value)) arrayBuffers(v, out);
  return out;
}

/** 53 bits that tell one array of floats from another: two 32-bit hashes of its words, joined. */
function arrayDigest(floats) {
  const words = new Uint32Array(floats.buffer, floats.byteOffset, floats.length);
  let a = 0x811c9dc5 ^ words.length, b = 0x9e3779b9;
  for (let i = 0; i < words.length; i++) {
    a = Math.imul(a ^ words[i], 0x01000193); a ^= a >>> 15;
    b = Math.imul(b ^ words[i], 0x85ebca6b); b ^= b >>> 13;
  }
  return (a >>> 0) * 0x200000 + (b >>> 11);
}

/** Where a tree's model stands: on the cube ground, the top of the cell under its trunk; on the smooth ground, the
 *  surface at its column's centre, a little under it so the trunk never shows a gap. */
function treeFootY(cx, cz, key, rec) {
  if (!smoothGround) return rec.y;
  const columns = columnsOf(cx, cz, key);
  const c = (rec.z + APRON) * SPAN + (rec.x + APRON);
  return groundHeight(columns.surface[c], columns.topY[c]) - 0.15;
}

/** The chunk's meadow (world/meadow.js): its clumps on every grass column. On the smooth ground a clump stands on the
 *  chunk's own surface where its mesh lies over the clump, and on the blended column centres along the seam where only
 *  the neighbour's does, keeping off edited columns there; on cubes it stands on its column's top face. */
function chunkMeadow(cx, cz, key, blocks, topCodes, topYs, mesh) {
  const grass = new Uint8Array(CHUNK_SIZE * CHUNK_SIZE);
  for (let i = 0; i < grass.length; i++) grass[i] = topCodes[i] === GRASS_CODE ? 1 : 0;
  let groundAt;
  if (smoothGround) {
    groundAt = standingGround(mesh, meadowGround({ columns: columnsOf(cx, cz, key), blocks, ground: groundChunks.get(key) }), CHUNK_SIZE);
  } else {
    groundAt = (lx, lz) => topYs[Math.floor(lx) + Math.floor(lz) * CHUNK_SIZE] + 1;
  }
  return meadowClumps({ grass, size: CHUNK_SIZE, originX: cx * CHUNK_SIZE, originZ: cz * CHUNK_SIZE, groundAt, biomeIds: biomeChunks.get(key), biomeTint: BIOME_TINT, layers: meadowLayers });
}

/** The chunk's mesh with smooth ground (world/smoothChunk.js), read from its own blocks and its eight neighbours'. */
function smoothChunkMesh(cx, cz, key, blocks) {
  const sources = [];
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const nkey = `${cx + dx}_${cz + dz}`;
      const nb = dx === 0 && dz === 0 ? blocks : chunkBlocks(cx + dx, cz + dz, nkey);
      const ground = groundChunks.get(nkey);
      sources.push(ground ? { blocks: nb, ground } : null);
    }
  }
  const columns = columnsOf(cx, cz, key);
  const { mesh } = meshSmoothChunk({
    cx, cz, blocks, ground: groundChunks.get(key), biomeIds: biomeChunks.get(key), columns,
    chunkAt: (dx, dz) => sources[(dz + 1) * 3 + (dx + 1)], generateMesh,
  });
  return mesh;
}

/** The chunk's apron columns (world/smoothChunk.js chunkColumns), kept while the chunk is. */
function columnsOf(cx, cz, key) {
  let columns = columnChunks.get(key);
  if (!columns) {
    const around = [];
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) around.push(surfaceOf(cx + dx, cz + dz));
    columns = chunkColumns((dx, dz) => around[slotOf(dx, dz)]);
    columnChunks.set(key, columns);
  }
  return columns;
}

/** The chunk's own columns, kept while its blocks are. */
function surfaceOf(cx, cz) {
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
function seamNeighbours(cx, cz, x, z) {
  const dxs = x < APRON ? [0, -1] : x >= CHUNK_SIZE - APRON ? [0, 1] : [0];
  const dzs = z < APRON ? [0, -1] : z >= CHUNK_SIZE - APRON ? [0, 1] : [0];
  const out = [];
  for (const dz of dzs) for (const dx of dxs) if (dx !== 0 || dz !== 0) out.push([cx + dx, cz + dz]);
  return out;
}

/** Re-mesh a loaded chunk; one the game has not loaded has no mesh to correct. */
function remeshIfLoaded(cx, cz) {
  const key = `${cx}_${cz}`;
  if (loadedKeys.has(key) && chunks.has(key)) postChunkMesh(cx, cz, key);
}

const DUNGEON_BLUEPRINT = [];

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

/** Writes the dungeons; with `terrainPass`, clears each cell written there too, so a wall that matches the rock it
 *  replaced is still a cube and not ground. */
function stampStructures(blocks, cx, cz, terrainPass) {
  if (DUNGEON_BLUEPRINT.length === 0) {
    initDungeonBlueprint();
  }

  // The neighbour radius is DERIVED from the blueprint's own footprint, not hardcoded to 1. With the
  // current dungeon (half-extent 6, centred at local 8) the footprint spans local 2..14 and fits inside
  // its own chunk, so this is a single iteration — the old fixed +/-1 sweep ran NINE candidates per
  // chunk and eight of them could not write a block. If a blueprint ever grows past the seam the radius
  // follows it, instead of clipping silently the way the cave automaton once did. See world/dungeonStamp.js.
  const r = stampChunkRadius(blueprintHalfExtent(DUNGEON_BLUEPRINT), CHUNK_SIZE, DUNGEON_CENTRE_OFFSET);
  for (let dcx = cx - r; dcx <= cx + r; dcx++) {
    for (let dcz = cz - r; dcz <= cz + r; dcz++) {
      if (isDungeonChunk(dcx, dcz)) {
        const dCenterX = dcx * CHUNK_SIZE + DUNGEON_CENTRE_OFFSET;
        const dCenterY = DUNGEON_FLOOR_Y - 1; // the stone floor layer
        const dCenterZ = dcz * CHUNK_SIZE + DUNGEON_CENTRE_OFFSET;
        if (seaKeepsWhole(noise2D, dCenterX, dCenterZ, landBeforeMissions(noise2D))) continue;

        for (const [dx, dy, dz, blockType] of DUNGEON_BLUEPRINT) {
          const ax = dCenterX + dx;
          const ay = dCenterY + dy;
          const az = dCenterZ + dz;

          const lx = ax - cx * CHUNK_SIZE;
          const lz = az - cz * CHUNK_SIZE;

          if (lx >= 0 && lx < CHUNK_SIZE && lz >= 0 && lz < CHUNK_SIZE && ay >= 0 && ay < CHUNK_HEIGHT) {
            blocks[getIndex(lx, ay, lz)] = blockType;
            if (terrainPass) terrainPass[getIndex(lx, ay, lz)] = 0;
          }
        }
      }
    }
  }
}

function applyCellularAutomata(blocks) {
  // The CA itself lives in world/caveCA.js. It used to be inline here, and this file assigns
  // self.onmessage at module scope so it cannot be imported under vitest -- which is why nobody had ever
  // run it: its neighbour lookup answered SOLID for everything outside the chunk, giving every border
  // column nine phantom solid neighbours and walling caves off at every 16-block seam below y=20.
  applyCaveCA(blocks, CHUNK_SIZE, CAVE_CA_RANGE_HEIGHT);
}

function spawnSupportBeams(blocks, cx, cz) {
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
              const isAlignX = (worldX % 20 === 0);
              
              const offsetL = isAlignX ? { dx: 0, dz: -1 } : { dx: -1, dz: 0 };
              const offsetR = isAlignX ? { dx: 0, dz: 1 } : { dx: 1, dz: 0 };

              const lxL = x + offsetL.dx;
              const lzL = z + offsetL.dz;
              const lxR = x + offsetR.dx;
              const lzR = z + offsetR.dz;

              // Left Post
              if (lxL >= 0 && lxL < CHUNK_SIZE && lzL >= 0 && lzL < CHUNK_SIZE) {
                for (let py = y; py < ceilingY; py++) {
                  blocks[getIndex(lxL, py, lzL)] = 6;
                }
              }

              // Right Post
              if (lxR >= 0 && lxR < CHUNK_SIZE && lzR >= 0 && lzR < CHUNK_SIZE) {
                for (let py = y; py < ceilingY; py++) {
                  blocks[getIndex(lxR, py, lzR)] = 6;
                }
              }

              // Top horizontal support arch crossbar
              const topY = ceilingY - 1;
              for (let step = -1; step <= 1; step++) {
                const cxVal = x + (isAlignX ? 0 : step);
                const czVal = z + (isAlignX ? step : 0);
                if (cxVal >= 0 && cxVal < CHUNK_SIZE && czVal >= 0 && czVal < CHUNK_SIZE) {
                  blocks[getIndex(cxVal, topY, czVal)] = 6;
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

function generateChunkData(cx, cz) {
  const blocks = new Uint8Array(VOLUME);
  const startX = cx * CHUNK_SIZE;
  const startZ = cz * CHUNK_SIZE;
  const landAt = landBeforeMissions(noise2D);

  // 1. Raw Biome & Height Grid Generation. The columns' surfaces (height, climate biome, beach and the altitude lines) come
  // from the shared world/columnSurface.js, which reads world/heightAt.js computeHeight: climate.js reads the SAME
  // function, so the voxels and the main thread's sampler cannot drift (the heightat-single-source gate).
  const surface = surfaceOf(cx, cz);
  let highest = SEA_LEVEL;
  for (let z = 0; z < CHUNK_SIZE; z++) {
    for (let x = 0; x < CHUNK_SIZE; x++) {
      const worldX = startX + x;
      const worldZ = startZ + z;
      const c = columnIndex(x, z);
      const surfaceY = surface.topY[c];
      if (surfaceY > highest) highest = surfaceY;
      // The ground: its surface block, three of the block under it, then stone, deterministically seeded with depth-banded
      // ores (10 coal .. 13 diamond) so mining has a payoff (S6; capture-safe: deep, position-hashed).
      for (let y = 0; y < surfaceY - 3; y++) blocks[voxelIndex(x, y, z)] = oreCodeFor(worldX, y, worldZ, surfaceY);
      for (let y = Math.max(0, surfaceY - 3); y < surfaceY; y++) blocks[voxelIndex(x, y, z)] = surface.second[c];
      blocks[voxelIndex(x, surfaceY, z)] = surface.top[c];
      // Water up to the sea level over it, air above.
      for (let y = surfaceY + 1; seaFillsCell(y, surfaceY); y++) blocks[voxelIndex(x, y, z)] = 9;
      // Swiss Cheese 3D Caves Noise carving. THE CELLS AT y 0 ARE THE WORLD'S FLOOR: nothing lies under them. Carved, a
      // cave floor opened onto the void in about a fifth of the columns round the spawn (registry
      // REVIEW:l4:caves-open-the-world-floor), and a player walking a cave fell out of the world
      // (tests/gates/world-floor-gates.test.js). Under the wild lands' ranges a column is up to 200 m of rock; caves stop
      // at CAVE_TOP, so a mountain costs the generator no more 3D noise than the home valley's columns do.
      // None under the pirate sea or its islands (src/sea/seaColumn.js).
      const caveTop = seaKeepsWhole(noise2D, worldX, worldZ, landAt) ? 0 : Math.min(surfaceY - 4, CAVE_TOP);
      for (let y = 1; y < caveTop; y++) {
        if (noise3D(worldX * 0.04, y * 0.08, worldZ * 0.04) > (y < 20 ? 0.3 : 0.45)) blocks[voxelIndex(x, y, z)] = 0;
      }
    }
  }

  // 2. Smooth Deep Caves via 3D Cellular Automata (below Y < 20)
  applyCellularAutomata(blocks);
  // The terrain pass ends here: with smooth ground on, its bytes are what natural ground is (world/smoothChunk.js). It
  // filled no cell over `highest`, so only the layers up to it are kept.
  const terrainCells = (highest + 1) * CHUNK_AREA;
  const terrainPass = smoothGround ? terrainPassBuf : null;
  if (terrainPass) terrainPass.set(blocks.subarray(0, terrainCells));

  // 3. Stamp Asynchronous Blueprint Structures (Cobblestone Dungeon chambers)
  stampStructures(blocks, cx, cz, terrainPass);

  // 4. Spawn Cavern Wooden Support Arch Beams (inside tunnels)
  spawnSupportBeams(blocks, cx, cz);

  // 5. Foliage Decorators Pass (Trees / Cacti, on top surface solid blocks). Every tree is recorded (world/treeSpots.js):
  //    while its trunk stands it is drawn as its authored model, not as these blocks.
  const trees = [];
  for (let z = 0; z < CHUNK_SIZE; z++) {
    for (let x = 0; x < CHUNK_SIZE; x++) {
      const worldX = startX + x;
      const worldZ = startZ + z;
      
      if (!(vegRandom(worldX, worldZ, 1) < 0.02)) continue;
      let surfaceY = -1;
      for (let y = CHUNK_HEIGHT - 1; y >= 0; y--) {
        const type = blocks[voxelIndex(x, y, z)];
        if (type > 0 && type !== 9) {
          surfaceY = y;
          break;
        }
      }

      const fh = surfaceY > SEA_LEVEL && hearthDistance(worldX, worldZ) > HEARTH_CLEAR
        && !missionTreeless(noise2D, worldX, worldZ, landAt) && !riftTreeless(noise2D, worldX, worldZ, landAt) && !seaTreeless(noise2D, worldX, worldZ, landAt) && !onPupTrail(noise2D, worldX, worldZ)
        ? computeHeight(noise2D, worldX, worldZ) : null;
      treeCells.length = 0;
      treeVals.length = 0;
      let treeKind = -1;
      if (fh && !aboveTreeLine(surfaceY, fh.n)) { // nothing grows above the tree line (world/columnSurface.js)
        const surfaceBlock = blocks[voxelIndex(x, surfaceY, z)];
        // M4b biome-flora wiring: branch foliage on the biome's flora KIND (biomeTable), not just the
        // surface block, so grass biomes diverge (taiga pines vs forest oaks) + mesa stays bare.
        // pickBiome + computeHeight are PURE -> capture-deterministic, gen-time only (NO-RE-MESH).
        const { continent: fCont, moisture: fMoist, temperature: fTemp } = fh;
        const flora = pickBiome(fTemp, fMoist, fCont).flora;
        if (surfaceBlock === 1 && flora === 'pine') {
          treeKind = TREE_KIND.pine; // taiga: boreal pines on cool grass (not broadleaf)
          const pineH = 5 + Math.floor(vegRandom(worldX, worldZ, 4) * 4);
          const { trunk, leaves } = pineShape(pineH);
          for (const [, dy] of trunk) {
            const ny = surfaceY + dy;
            if (ny >= CHUNK_HEIGHT) break;
            const idx = getIndex(x, ny, z);
            if (blocks[idx] !== 0) break;
            growCell(blocks, idx, 6);
          }
          for (const [dx, dy, dz] of leaves) {
            const nx = x + dx, nz = z + dz, ny = surfaceY + dy;
            if (nx >= 0 && nx < CHUNK_SIZE && nz >= 0 && nz < CHUNK_SIZE && ny < CHUNK_HEIGHT) {
              const leafIdx = getIndex(nx, ny, nz);
              if (blocks[leafIdx] === 0) growCell(blocks, leafIdx, 7);
            }
          }
        } else if (surfaceBlock === 1 && flora === 'savanna') {
          treeKind = TREE_KIND.acacia; // savanna: sparse flat-canopy acacias dotting the veld
          if (vegRandom(worldX, worldZ, 5) < 0.5) {
            const aH = 5 + Math.floor(vegRandom(worldX, worldZ, 2) * 3);
            const { trunk, leaves } = acaciaShape(aH);
            for (const [, dy] of trunk) {
              const ny = surfaceY + dy;
              if (ny >= CHUNK_HEIGHT) break;
              const idx = getIndex(x, ny, z);
              if (blocks[idx] !== 0) break;
              growCell(blocks, idx, 6);
            }
            for (const [dx, dy, dz] of leaves) {
              const nx = x + dx, nz = z + dz, ny = surfaceY + dy;
              if (nx >= 0 && nx < CHUNK_SIZE && nz >= 0 && nz < CHUNK_SIZE && ny < CHUNK_HEIGHT) {
                const leafIdx = getIndex(nx, ny, nz);
                if (blocks[leafIdx] === 0) growCell(blocks, leafIdx, 7);
              }
            }
          }
        } else if (surfaceBlock === 1 && flora === 'jungle') {
          treeKind = TREE_KIND.jungle; // jungle: a tall trunk + a BROAD layered VINE-CANOPY (B1 slice 5 — distinct from temperate oak)
          const jH = 8 + Math.floor(vegRandom(worldX, worldZ, 2) * 3); // tall tropical trunk
          const { trunk, leaves } = jungleShape(jH);
          for (const [, dy] of trunk) {
            const ny = surfaceY + dy;
            if (ny >= CHUNK_HEIGHT) break;
            const idx = getIndex(x, ny, z);
            if (blocks[idx] !== 0) break;
            growCell(blocks, idx, 6);
          }
          for (const [dx, dy, dz] of leaves) {
            const nx = x + dx, nz = z + dz, ny = surfaceY + dy;
            if (nx >= 0 && nx < CHUNK_SIZE && nz >= 0 && nz < CHUNK_SIZE && ny >= 0 && ny < CHUNK_HEIGHT) {
              const leafIdx = getIndex(nx, ny, nz);
              if (blocks[leafIdx] === 0) growCell(blocks, leafIdx, 7);
            }
          }
        } else if (surfaceBlock === 1) {
          treeKind = TREE_KIND.oak; // grass broadleaf oak — forest/plains/meadow per-biome density (slice 2)
          // forest reads DENSE (every rolled column); plains/meadow read OPEN (an extra thinning
          // roll ~halves them). jungle now has its own vine-canopy branch above. Deterministic (vegRandom only).
          const sparse = flora === 'plains_tree' || flora === 'flowers';
          if (!sparse || vegRandom(worldX, worldZ, 5) < 0.5) {
            const treeHeight = 4 + Math.floor(vegRandom(worldX, worldZ, 2) * 3);
            for (let ty = 1; ty <= treeHeight; ty++) {
              const ny = surfaceY + ty;
              if (ny >= CHUNK_HEIGHT) break;
              const idx = getIndex(x, ny, z);
              if (blocks[idx] !== 0) break; // don't grow the trunk through rock/overhangs
              growCell(blocks, idx, 6);
            }
            // Leaves
            for (let lx = -1; lx <= 1; lx++) {
              for (let lz = -1; lz <= 1; lz++) {
                for (let ly = 0; ly <= 2; ly++) {
                  const nx = x + lx;
                  const nz = z + lz;
                  const ny = surfaceY + treeHeight + ly;
                  if (nx >= 0 && nx < CHUNK_SIZE && nz >= 0 && nz < CHUNK_SIZE && ny < CHUNK_HEIGHT) {
                    const leafIdx = getIndex(nx, ny, nz);
                    if (blocks[leafIdx] === 0) growCell(blocks, leafIdx, 7);
                  }
                }
              }
            }
          }
        } else if (surfaceBlock === 4 && flora === 'cactus') { // Desert cacti only — mesa (flora 'none') stays bare badlands; beaches near non-desert biomes too
          const cactusHeight = 2 + Math.floor(vegRandom(worldX, worldZ, 3) * 2);
          for (let ty = 1; ty <= cactusHeight; ty++) {
            const ny = surfaceY + ty;
            if (ny >= CHUNK_HEIGHT) break;
            const idx = getIndex(x, ny, z);
            if (blocks[idx] !== 0) break; // don't grow the cactus through rock
            blocks[idx] = 8;
          }
        } else if (surfaceBlock === 5) {
          treeKind = TREE_KIND.snowpine; // Snow Pines (M4a — the snow biome's signature flora)
          const pineH = 5 + Math.floor(vegRandom(worldX, worldZ, 4) * 4); // 5-8, deterministic
          const { trunk, leaves } = pineShape(pineH);
          for (const [, dy] of trunk) {
            const ny = surfaceY + dy;
            if (ny >= CHUNK_HEIGHT) break;
            const idx = getIndex(x, ny, z);
            if (blocks[idx] !== 0) break; // don't grow the trunk through rock/overhangs
            growCell(blocks, idx, 6); // trunk (in this column)
          }
          for (const [dx, dy, dz] of leaves) {
            const nx = x + dx, nz = z + dz, ny = surfaceY + dy;
            if (nx >= 0 && nx < CHUNK_SIZE && nz >= 0 && nz < CHUNK_SIZE && ny < CHUNK_HEIGHT) {
              const leafIdx = getIndex(nx, ny, nz);
              if (blocks[leafIdx] === 0) growCell(blocks, leafIdx, 7); // needles, air-only (like the tree)
            }
          }
        } else if (surfaceBlock === 2 && flora === 'swamp') {
          treeKind = TREE_KIND.willow; // swamp: short droopy trees on the murky dirt flats (was barren)
          const swH = 3 + Math.floor(vegRandom(worldX, worldZ, 4) * 2); // 3-4 short trunk
          const { trunk, leaves } = swampShape(swH);
          for (const [, dy] of trunk) {
            const ny = surfaceY + dy;
            if (ny >= CHUNK_HEIGHT) break;
            const idx = getIndex(x, ny, z);
            if (blocks[idx] !== 0) break;
            growCell(blocks, idx, 6);
          }
          for (const [dx, dy, dz] of leaves) {
            const nx = x + dx, nz = z + dz, ny = surfaceY + dy;
            if (nx >= 0 && nx < CHUNK_SIZE && nz >= 0 && nz < CHUNK_SIZE && ny < CHUNK_HEIGHT) {
              const leafIdx = getIndex(nx, ny, nz);
              if (blocks[leafIdx] === 0) growCell(blocks, leafIdx, 7);
            }
          }
        }
      }
      if (treeKind >= 0 && treeCells.length > 0) {
        trees.push(treeRecord(x, surfaceY + 1, z, treeKind, vegRandom(worldX, worldZ, 6), treeCells, treeVals));
      }
    }
  }

  // 5b. Stamp the crafted HOME ANCHOR plinth (origin chunks only). AFTER foliage so it clears any
  //     tree in its footprint; BEFORE the player-mod replay so player edits still win. NO-RE-MESH
  //     (baked into the chunk array here, meshed once like all gen output).
  stampHomeAnchor(blocks, cx, cz);
  // 5c. Flatten a small terrace under each frontier-outpost building so they sit flush (M-HUB). Same
  //     timing/constraints as stampHomeAnchor (after foliage, before player-mod replay). NO-RE-MESH.
  stampHub(blocks, cx, cz);
  // 5d. The missions' places (missions/stamp.js), over whatever grew there and under the player's own edits.
  stampMissions(blocks, cx, cz, terrainPass, noise2D, landAt);

  // Natural ground is what the terrain pass left and nothing after it touched; an edit below takes its cell from it.
  const ground = terrainPass ? groundMask(blocks, terrainPass, terrainCells) : null;

  // 6. Apply late player in-game block modifications over the chunk data
  const modKey = `${cx}_${cz}`;
  if (chunkModifications.has(modKey)) {
    const mods = chunkModifications.get(modKey);
    for (const [idx, type] of mods.entries()) {
      // A save from before a mission stood here may have dug or built where its walls are now: the walls win, or the room
      // would open onto the rock (nothing in play can make such an edit).
      const ward = wardAt(noise2D, landAt, startX + (idx % CHUNK_SIZE), Math.floor(idx / (CHUNK_SIZE * CHUNK_SIZE)), startZ + (Math.floor(idx / CHUNK_SIZE) % CHUNK_SIZE));
      if (ward === 'stone') continue;
      blocks[idx] = type;
      if (ground) clearGround(ground, idx);
    }
  }

  // Q14 BIOME TINT: one id per COLUMN (biome is a 2D climate property). The mesher bakes it into a free vertex channel.
  biomeChunks.set(`${cx}_${cz}`, surface.biome);
  treeChunks.set(`${cx}_${cz}`, trees);
  if (ground) groundChunks.set(`${cx}_${cz}`, ground);
  return blocks;
}

// Helper to convert an sRGB hex to linear RGB for the BLOCK_COLORS table (which tints break-debris particles).
function toLinear(hex) {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  
  const linear = (c) => c < 0.04045 ? c * 0.0773993808 : Math.pow(c * 0.9478672986 + 0.0521327014, 2.4);
  
  return [linear(r), linear(g), linear(b)];
}

// Map BlockType to RGB colors matching existing Crafty palettes (converted to Linear space)
const BLOCK_COLORS = {
  1: toLinear('#567C35'),   // Grass
  2: toLinear('#976D4D'),  // Dirt
  3: toLinear('#707070'), // Stone
  4: toLinear('#C2B280'), // Sand
  5: toLinear('#FFFFFF'), // Snow
  6: toLinear('#5D4037'), // Wood/Trunk
  7: toLinear('#2E7D32'), // Leaves
  8: toLinear('#2E7D32'), // Cactus
  9: toLinear('#3F76E4'), // Water
  10: toLinear('#2F2F2F'), // Coal ore   (S6 -- debris was shattering WHITE via the [1,1,1] fallback)
  11: toLinear('#D8AF93'), // Iron ore
  12: toLinear('#FCEE4B'), // Gold ore
  13: toLinear('#4FD0E7'), // Diamond ore
  // R4a: cobblestone + glass were offered in the HOTBAR but had NO voxel id — placing them produced STONE.
  // Ids must stay in sync with src/world/blockIds.js AND the texture-array layer index (layer == block code,
  // proceduralTextures.js numLayers). block-id-gates.test.js locks the three together.
  14: toLinear('#7F7F7F'), // Cobblestone
  15: toLinear('#F0F8FF'), // Glass (renders OPAQUE for now -- see blockIds.js; true transparency needs a
  //                          second transparent draw pass, tracked as a follow-up. Correct identity beats
  //                          a silent substitution to stone.)
  16: toLinear('#F2A93B'), // Lantern: debris in its flame's amber
  17: toLinear('#9EBEB2'), // Tidestone
  18: toLinear('#BC625C'), // Crusted stone
  255: [1, 1, 1]
};


