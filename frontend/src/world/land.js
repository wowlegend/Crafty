// land.js — a standing chunk, everywhere the game keeps it: drawn (landMesh.js), solid (its Rapier trimeshes), asked for its
// floor (groundIndex.js), and named in the registries other systems read. One call puts a chunk in all of them and one takes
// it out, so no frame has the ground drawn and not solid, or solid and not drawn. No React: a chunk that came as a component
// was a commit, four objects in the scene and a body @react-three/rapier copied at every step, for land that never moves.
import { CHUNK_SIZE, markChunkLoaded, markChunkUnloaded } from './loadedChunks.js';
import { loadedTrees } from './loadedTrees.js';
import { loadedCover } from './loadedCover.js';
import { markShadowWorldChanged } from '../render/shadowSchedule.js';
import { LandMesh, roomForView } from './landMesh.js';

/**
 * @param {object} io
 * @param {import('@dimforge/rapier3d-compat').World} io.world
 * @param {typeof import('@dimforge/rapier3d-compat')} io.rapier
 * @param {import('three').Material} io.material
 * @param {ReturnType<typeof import('./placedCellColliders.js').createPlacedCellColliders>} io.placedCells
 * @param {ReturnType<typeof import('./groundIndex.js').createGroundIndex>} io.ground
 * @param {number} [io.radius] how many chunks each way the player sees
 */
export function createLand({ world, rapier, material, placedCells, ground, radius = 2 }) {
  const room = roomForView(radius);
  const mesh = new LandMesh(material, room.vertices, room.indices);
  const held = new Map(); // key -> { meshData, solid, trees }

  const trimesh = ({ positions, indices }, cx, cz) => world.createCollider(
    rapier.ColliderDesc.trimesh(positions, indices).setTranslation(cx * CHUNK_SIZE, 0, cz * CHUNK_SIZE));
  const remove = (collider) => { if (collider && world.getCollider(collider.handle)) world.removeCollider(collider, true); };

  function put(key, { cx, cz, meshData }) {
    const was = held.get(key);
    const now = { meshData, solid: was?.solid ?? null, trees: was?.trees ?? null };
    held.set(key, now);
    if (was?.meshData.treeShape !== meshData.treeShape) {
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
    const empty = !(meshData.positions?.length && meshData.indices?.length);
    // Out before in: Rapier finds a new collider before its next step only where it takes a removed one's place, and a
    // frame that finds no ground under the player ends in a landing, with its thud and its dip.
    remove(was?.solid);
    now.solid = empty ? null : trimesh(meshData, cx, cz);
    if (empty) { mesh.dropChunk(key); markChunkUnloaded(key); } else { mesh.setChunk(cx, cz, meshData); markChunkLoaded(key); }
    ground.setChunk(cx, cz, meshData);
    placedCells.landed(cx, cz, meshData.editSeq ?? 0, now.solid);
    markShadowWorldChanged();
  }

  function drop(key) {
    const { meshData: { cx, cz }, solid, trees } = held.get(key);
    held.delete(key);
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
    dispose() {
      for (const key of [...held.keys()]) drop(key);
      mesh.dispose();
    },
  };
}
