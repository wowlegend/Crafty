// land.ts — a standing chunk, everywhere the game keeps it: drawn (landMesh.ts), solid (its Rapier trimeshes), asked for its
// floor (groundIndex.ts), and named in the registries other systems read. One call puts a chunk in all of them and one takes
// it out, so no frame has the ground drawn and not solid, or solid and not drawn. The exception is land out of the player's
// reach: a chunk's trimesh is the dearest part of landing it, so theirs are made one at a time, on frames that land nothing
// (firm). No React: a chunk that came as a component
// was a commit, four objects in the scene and a body @react-three/rapier copied at every step, for land that never moves.
import { CHUNK_SIZE, markChunkLoaded, markChunkUnloaded } from './loadedChunks.ts';
import { loadedTrees } from './loadedTrees.ts';
import { grownColliders } from './chop.ts';
import { loadedCover } from './loadedCover.ts';
import { loadedOre } from './caves/loadedOre.ts';
import { markShadowWorldChanged } from '../render/shadowSchedule.ts';
import { LandMesh, roomForView } from './landMesh.ts';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { Material } from 'three';
import type { Standing, StandingChunk } from './chunkStreamer.ts';
import type { createGroundIndex } from './groundIndex.ts';
import type { ChunkMesh } from './landMessages.ts';
import type { createPlacedCellColliders } from './placedCellColliders.ts';

/** Chunks each way of the player whose ground is solid the moment it stands. */
const FIRM_NOW = 1;
/** And whose ground is made solid one a frame; past them, one in FAR_EVERY frames. */
const FIRM_SOON = 2, FAR_EVERY = 4;

interface At { cx: number; cz: number }
/** What a trimesh is made of, in chunk-local metres. */
interface Triangles { positions: Float32Array; indices: Uint16Array | Uint32Array }

const NONE = new Float32Array(0);
/** The page keeps a standing chunk's light and its tiles' places once: in the buffers they are drawn from. Here they go from the mesh as it was sent,
 *  80 KB a chunk; the streamer holds that mesh for as long as the chunk stands, for its shape. */
function written(meshData: ChunkMesh) { meshData.normals = meshData.uvs = meshData.ao = meshData.colors = NONE; meshData.cliffs = null; }

export function createLand({ world, rapier, material, placedCells, ground, radius = 2, touch = false, from = null }: {
  world: RAPIER.World;
  rapier: typeof RAPIER;
  material: Material;
  placedCells: ReturnType<typeof createPlacedCellColliders>;
  ground: ReturnType<typeof createGroundIndex>;
  /** How many chunks each way the player sees. */
  radius?: number;
  /** A phone or a tablet, which has less to spare for it (landMesh.ts). */
  touch?: boolean;
  /** The chunk they start in; without it every chunk is solid at once. */
  from?: At | null;
}) {
  const room = roomForView(radius, touch);
  const mesh = new LandMesh(material, room.vertices, room.indices);
  const held = new Map<string, { meshData: ChunkMesh; solid: RAPIER.Collider | null; trees: RAPIER.Collider | null }>();
  const soft = new Map<string, At & { grown?: boolean }>(); // the chunks that stand and are not solid yet, and whether their trees are
  let at = from, landed = false, turn = 0;
  const away = ({ cx, cz }: At) => (at ? Math.max(Math.abs(cx - at.cx), Math.abs(cz - at.cz)) : 0);

  const trimesh = ({ positions, indices }: Triangles, cx: number, cz: number) => world.createCollider(
    rapier.ColliderDesc.trimesh(positions, indices as Uint32Array).setTranslation(cx * CHUNK_SIZE, 0, cz * CHUNK_SIZE));
  const grown = (meshData: ChunkMesh, cx: number, cz: number) => {
    const collider = meshData.treeShape ? trimesh(meshData.treeShape, cx, cz) : null;
    if (collider) grownColliders.add(collider.handle);
    return collider;
  };
  const remove = (collider: RAPIER.Collider | null | undefined) => {
    if (!collider) return;
    grownColliders.delete(collider.handle);
    if (world.getCollider(collider.handle)) world.removeCollider(collider, true);
  };

  const isEmpty = (meshData: ChunkMesh) => !(meshData.positions?.length && meshData.indices?.length);
  const settled = ({ cx, cz, editSeq }: ChunkMesh, solid: RAPIER.Collider | null) => placedCells.landed(cx, cz, editSeq ?? 0, solid);

  /** Makes a standing chunk solid: its trees and its ground, or for `half` the one in this frame and the other in the next it is asked for. */
  function harden(key: string, half = false) {
    const now = held.get(key), where = soft.get(key);
    if (!now || !where) { soft.delete(key); return; }
    const { meshData } = now, { cx, cz } = where;
    if (!where.grown) {
      now.trees = grown(meshData, cx, cz);
      where.grown = true;
      if (half && now.trees) return;
    }
    soft.delete(key);
    now.solid = isEmpty(meshData) ? null : trimesh(meshData, cx, cz);
    settled(meshData, now.solid);
  }

  function put(key: string, { cx, cz, meshData }: StandingChunk) {
    const was = held.get(key);
    const now = { meshData, solid: was?.solid ?? null, trees: was?.trees ?? null };
    held.set(key, now);
    landed = true;
    if (!was && away({ cx, cz }) > FIRM_NOW) soft.set(key, { cx, cz });
    const waits = soft.get(key), later = !!waits;
    if ((!waits || waits.grown) && was?.meshData.treeShape !== meshData.treeShape) {
      remove(was?.trees);
      now.trees = grown(meshData, cx, cz);
    }
    if (was?.meshData.trees !== meshData.trees) {
      if (meshData.trees?.length) loadedTrees.set(key, meshData.trees);
      else loadedTrees.delete(key);
    }
    if (was?.meshData.cover !== meshData.cover) {
      if (meshData.cover) loadedCover.set(key, meshData.cover);
      else loadedCover.delete(key);
    }
    if (was?.meshData.ores !== meshData.ores) {
      if (meshData.ores?.length) loadedOre.set(key, meshData.ores);
      else loadedOre.delete(key);
    }
    if (was?.meshData.positions === meshData.positions) { // its shape stands
      if (was.meshData.ao !== meshData.ao) { mesh.relight(key, meshData); written(meshData); }
      if (was.meshData.treeShape !== meshData.treeShape) { ground.setChunk(cx, cz, meshData); markShadowWorldChanged(); }
      if (!later) settled(meshData, null); // and its collider, which holds every edit up to this one
      return;
    }
    const empty = isEmpty(meshData);
    // Out before in: Rapier finds a new collider before its next step only where it takes a removed one's place, and a
    // frame that finds no ground under the player ends in a landing, with its thud and its dip.
    if (!later) {
      remove(was?.solid);
      now.solid = empty ? null : trimesh(meshData, cx, cz);
    }
    if (empty) { mesh.dropChunk(key); markChunkUnloaded(key); } else { mesh.setChunk(cx, cz, meshData); written(meshData); markChunkLoaded(key); }
    ground.setChunk(cx, cz, meshData);
    if (!later) settled(meshData, now.solid);
    markShadowWorldChanged();
  }

  function drop(key: string) {
    const was = held.get(key);
    if (!was) return;
    const { meshData: { cx, cz }, solid, trees } = was;
    held.delete(key);
    soft.delete(key);
    remove(solid);
    remove(trees);
    mesh.dropChunk(key);
    markChunkUnloaded(key);
    loadedTrees.delete(key);
    loadedCover.delete(key);
    loadedOre.delete(key);
    ground.dropChunk(cx, cz);
    placedCells.dropChunk(cx, cz);
    markShadowWorldChanged();
  }

  return {
    mesh,
    /** The chunks that stand now (chunkStreamer.ts publish): what changed since the last call is put in or taken out. */
    show(chunks: Standing) {
      for (const key of held.keys()) if (!chunks[key]) drop(key);
      for (const key in chunks) { const c = chunks[key]; if (c && held.get(key)?.meshData !== c.meshData) put(key, c); }
    },
    /** One frame, with the player in chunk (cx, cz): the ground they can reach is solid, and some of the rest becomes so. */
    firm(cx: number, cz: number) {
      at = { cx, cz };
      const busy = landed;
      landed = false;
      if (soft.size === 0) return;
      let nearest: string | null = null, least = Infinity;
      for (const [key, c] of [...soft]) {
        const d = away(c);
        if (d <= FIRM_NOW) harden(key);
        else if (d < least) { least = d; nearest = key; }
      }
      turn += 1;
      if (nearest !== null && !busy && (least <= FIRM_SOON || turn % FAR_EVERY === 0)) harden(nearest, true);
    },
    /** The land goes, but the chunks may be shown again on another. */
    dispose() {
      for (const [key, { meshData }] of [...held]) { mesh.handBack(key, meshData); drop(key); }
      mesh.dispose();
    },
  };
}
