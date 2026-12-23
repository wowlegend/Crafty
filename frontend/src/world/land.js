// land.js — a standing chunk, everywhere the game keeps it: drawn (landMesh.js), solid (its Rapier trimeshes), asked for its
// floor (groundIndex.js), and named in the registries other systems read. One call puts a chunk in all of them and one takes
// it out, so no frame has the ground drawn and not solid, or solid and not drawn. The exception is land out of the player's
// reach: a chunk's trimesh is the dearest part of landing it, so theirs are made one at a time, on frames that land nothing
// (firm). No React: a chunk that came as a component
// was a commit, four objects in the scene and a body @react-three/rapier copied at every step, for land that never moves.
import { CHUNK_SIZE, markChunkLoaded, markChunkUnloaded } from './loadedChunks.js';
import { loadedTrees } from './loadedTrees.js';
import { loadedCover } from './loadedCover.js';
import { markShadowWorldChanged } from '../render/shadowSchedule.js';
import { LandMesh, roomForView } from './landMesh.js';

/** Chunks each way of the player whose ground is solid the moment it stands. */
const FIRM_NOW = 1;
/** And whose ground is made solid one a frame; past them, one in FAR_EVERY frames. */
const FIRM_SOON = 2, FAR_EVERY = 4;

/**
 * @param {object} io
 * @param {import('@dimforge/rapier3d-compat').World} io.world
 * @param {typeof import('@dimforge/rapier3d-compat')} io.rapier
 * @param {import('three').Material} io.material
 * @param {ReturnType<typeof import('./placedCellColliders.js').createPlacedCellColliders>} io.placedCells
 * @param {ReturnType<typeof import('./groundIndex.js').createGroundIndex>} io.ground
 * @param {number} [io.radius] how many chunks each way the player sees
 * @param {{ cx: number, cz: number } | null} [io.from] the chunk they start in; without it every chunk is solid at once
 */
export function createLand({ world, rapier, material, placedCells, ground, radius = 2, from = null }) {
  const room = roomForView(radius);
  const mesh = new LandMesh(material, room.vertices, room.indices);
  const held = new Map(); // key -> { meshData, solid, trees }
  const soft = new Map(); // key -> { cx, cz } of the chunks that stand and are not solid yet
  let at = from, landed = false, turn = 0;
  const away = ({ cx, cz }) => (at ? Math.max(Math.abs(cx - at.cx), Math.abs(cz - at.cz)) : 0);

  const trimesh = ({ positions, indices }, cx, cz) => world.createCollider(
    rapier.ColliderDesc.trimesh(positions, indices).setTranslation(cx * CHUNK_SIZE, 0, cz * CHUNK_SIZE));
  const remove = (collider) => { if (collider && world.getCollider(collider.handle)) world.removeCollider(collider, true); };

  const isEmpty = (meshData) => !(meshData.positions?.length && meshData.indices?.length);
  const settled = ({ cx, cz, editSeq }, solid) => placedCells.landed(cx, cz, editSeq ?? 0, solid);

  /** Makes a standing chunk solid. */
  function harden(key) {
    const now = held.get(key), { meshData } = now, { cx, cz } = soft.get(key);
    soft.delete(key);
    now.trees = meshData.treeShape ? trimesh(meshData.treeShape, cx, cz) : null;
    now.solid = isEmpty(meshData) ? null : trimesh(meshData, cx, cz);
    settled(meshData, now.solid);
  }

  function put(key, { cx, cz, meshData }) {
    const was = held.get(key);
    const now = { meshData, solid: was?.solid ?? null, trees: was?.trees ?? null };
    held.set(key, now);
    landed = true;
    if (!was && away({ cx, cz }) > FIRM_NOW) soft.set(key, { cx, cz });
    const later = soft.has(key);
    if (!later && was?.meshData.treeShape !== meshData.treeShape) {
      remove(was?.trees);
      now.trees = meshData.treeShape ? trimesh(meshData.treeShape, cx, cz) : null;
    }
    if (was?.meshData.trees !== meshData.trees) {
      if (meshData.trees?.length) loadedTrees.set(key, meshData.trees);
      else loadedTrees.delete(key);
    }
    if (was?.meshData.cover !== meshData.cover) {
      if (meshData.cover) loadedCover.set(key, meshData.cover);
      else loadedCover.delete(key);
    }
    if (was?.meshData.positions === meshData.positions) return; // what grows on it alone changed
    const empty = isEmpty(meshData);
    // Out before in: Rapier finds a new collider before its next step only where it takes a removed one's place, and a
    // frame that finds no ground under the player ends in a landing, with its thud and its dip.
    if (!later) {
      remove(was?.solid);
      now.solid = empty ? null : trimesh(meshData, cx, cz);
    }
    if (empty) { mesh.dropChunk(key); markChunkUnloaded(key); } else { mesh.setChunk(cx, cz, meshData); markChunkLoaded(key); }
    ground.setChunk(cx, cz, meshData);
    if (!later) settled(meshData, now.solid);
    markShadowWorldChanged();
  }

  function drop(key) {
    const { meshData: { cx, cz }, solid, trees } = held.get(key);
    held.delete(key);
    soft.delete(key);
    remove(solid);
    remove(trees);
    mesh.dropChunk(key);
    markChunkUnloaded(key);
    loadedTrees.delete(key);
    loadedCover.delete(key);
    ground.dropChunk(cx, cz);
    placedCells.dropChunk(cx, cz);
    markShadowWorldChanged();
  }

  return {
    mesh,
    /** The chunks that stand now (chunkStreamer.js publish): what changed since the last call is put in or taken out. */
    show(chunks) {
      for (const key of held.keys()) if (!chunks[key]) drop(key);
      for (const key in chunks) if (held.get(key)?.meshData !== chunks[key].meshData) put(key, chunks[key]);
    },
    /** One frame, with the player in chunk (cx, cz): the ground they can reach is solid, and some of the rest becomes so. */
    firm(cx, cz) {
      at = { cx, cz };
      const busy = landed;
      landed = false;
      if (soft.size === 0) return;
      let nearest = null, least = Infinity;
      for (const [key, c] of [...soft]) {
        const d = away(c);
        if (d <= FIRM_NOW) harden(key);
        else if (d < least) { least = d; nearest = key; }
      }
      turn += 1;
      if (nearest !== null && !busy && (least <= FIRM_SOON || turn % FAR_EVERY === 0)) harden(nearest);
    },
    dispose() {
      for (const key of [...held.keys()]) drop(key);
      mesh.dispose();
    },
  };
}
