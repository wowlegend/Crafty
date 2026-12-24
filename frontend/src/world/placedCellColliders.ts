// placedCellColliders.ts: a placed block is solid to the player from the click, not from its chunk's new trimesh, which comes a few
// frames later: a player running into the cell meanwhile was inside it when it landed, and held. So every placed cell gets a fixed 1 m
// cuboid at the click, kept until its chunk's trimesh with that edit can be hit.
//
// Rapier answers the character controller's sweep and every ray from a tree that only a world step updates. A collider made between
// two steps is found only by luck. Hence:
//  - a cuboid or a chunk trimesh made since the last step is listed by `unindexed()`, and game/kinematicMove.ts cuts the player's
//    swept move at each one. That is for the frame that takes no step: every other one at 120 Hz;
//  - a cuboid whose chunk trimesh has landed is removed after the next step: removed at once, the cell would be open for a frame;
//  - a chunk whose mesh has landed, an empty one too, has answered while nothing is unindexed (`answered`): a ray that misses there
//    misses ground that is not there. A ray alone cannot tell that from a chunk not streamed in yet (game/spawnPlacement.ts
//    cornersAnswer).
// Retirement goes by sequence: the click's update_block carries `seq`, the worker stamps every chunk_mesh with the last seq it has
// applied (`editSeq`), and a mesh retires only its own chunk's cuboids up to that, so one made for an earlier edit never retires a
// later cell. The worker lives as long as the page, so the numbering must too: Terrain.tsx makes it at module scope.
//
// A frame with nothing unindexed allocates nothing here; each cut is one cast.
import type RAPIER from '@dimforge/rapier3d-compat';
import { CHUNK_HEIGHT, chunkOf } from './chunkLayout.ts';
import type { Point, Triple } from '../types/place.ts';

/** The ground index (world/groundIndex.js), told of each cuboid as it is made and removed, so a mob's floor and the
 *  collider under it never part. */
interface Ground { addCell(x: number, y: number, z: number): void; removeCell(x: number, y: number, z: number): void }
/** A placed cell's cuboid, until the trimesh of its chunk has `landed`. */
interface PlacedCell extends Point { collider: RAPIER.Collider; cx: number; cz: number; seq: number; landed: boolean }

/** A placement numbering: each call returns the next seq, from 1. */
export function createEditSeq() {
  let last = 0;
  return () => (last += 1);
}

/** `nextSeq` is the placement numbering (createEditSeq), as long-lived as the worker that echoes it. */
export function createPlacedCellColliders(world: RAPIER.World, rapier: typeof RAPIER, nextSeq: () => number, ground?: Ground) {
  const cells: PlacedCell[] = [];
  const unindexed: RAPIER.Collider[] = [];
  const chunks = new Set<string>(); // `${cx}_${cz}` of every chunk whose mesh has landed

  const drop = (i: number) => {
    const { collider, x, y, z } = cells[i];
    const u = unindexed.indexOf(collider);
    if (u >= 0) unindexed.splice(u, 1);
    if (world.getCollider(collider.handle)) world.removeCollider(collider, true);
    ground?.removeCell(x, y, z);
    cells.splice(i, 1);
  };

  return {
    /** Make the cell at world (x, y, z) solid now. Returns the sequence number its update_block carries. */
    add(x: number, y: number, z: number) {
      const seq = nextSeq();
      // The worker drops an edit outside the chunk's height, so no mesh would ever retire a cuboid there.
      if (y < 0 || y >= CHUNK_HEIGHT) return seq;
      const collider = world.createCollider(rapier.ColliderDesc.cuboid(0.5, 0.5, 0.5).setTranslation(x + 0.5, y + 0.5, z + 0.5));
      cells.push({ collider, x, y, z, cx: chunkOf(x), cz: chunkOf(z), seq, landed: false });
      ground?.addCell(x, y, z);
      unindexed.push(collider);
      return seq;
    },
    /**
     * The chunk's trimesh holding every edit up to `editSeq` has been created (null when the mesh is empty); the chunk's
     * cuboids up to that edit go after the next step. Until that step the trimesh itself is unindexed too.
     */
    landed(cx: number, cz: number, editSeq: number, trimesh: RAPIER.Collider | null) {
      for (const c of cells) if (c.cx === cx && c.cz === cz && c.seq <= editSeq) c.landed = true;
      chunks.add(`${cx}_${cz}`);
      if (!trimesh) return;
      // A chunk's first trimesh is made on a body that stands at the origin and moves to the chunk's place only after, and Rapier
      // carries a body's move to its colliders at a step: until then the trimesh lies over chunk 0_0, where the player spawns, and
      // the cut would sweep against it there. The body has moved by now, so this puts the trimesh where it is.
      world.propagateModifiedBodyPositionsToColliders();
      unindexed.push(trimesh);
    },
    /** A world step ran: every collider made before it is indexed now, and a landed cell's trimesh with it. */
    afterStep() {
      unindexed.length = 0;
      for (let i = cells.length - 1; i >= 0; i--) if (cells[i].landed) drop(i);
    },
    /** The colliders made since the last step (cuboids and rebuilt trimeshes): the controller's sweep cannot see them. */
    unindexed: () => unindexed,
    /** Whether chunk (cx, cz) has landed, with no collider made since the last step: its trimesh, if it has one, is indexed. */
    answered: (cx: number, cz: number) => !unindexed.length && chunks.has(`${cx}_${cz}`),
    /** The chunk unloaded: its cuboids go with it, and it has not answered until it lands again. */
    dropChunk(cx: number, cz: number) {
      chunks.delete(`${cx}_${cz}`);
      for (let i = cells.length - 1; i >= 0; i--) if (cells[i].cx === cx && cells[i].cz === cz) drop(i);
    },
    /**
     * A mission's shut door fills these cells ([x, y, z]) of the ground index until the call it answers with is made. Its own
     * collider stops the player (missions/ShutDoor.tsx), so none is made here.
     */
    shut(filled: readonly Triple[]) {
      for (const [x, y, z] of filled) ground?.addCell(x, y, z);
      return () => { for (const [x, y, z] of filled) ground?.removeCell(x, y, z); };
    },
    /** The terrain was wiped (a world load) or unmounted. */
    clear() {
      for (let i = cells.length - 1; i >= 0; i--) drop(i);
      unindexed.length = 0;
      chunks.clear();
    },
    /** How many placed cells are held solid by a cuboid. */
    size: () => cells.length,
  };
}
