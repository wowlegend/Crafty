// sameGame.ts — whether two browsers hold the same game, for friends about to share a world (net/session.ts).
//
// Only the seed and the edits cross to a friend: each page makes the ground from its own code. The game is deployed many times
// a day, so a build's number would keep out friends whose games agree. This says what must agree instead: the ground a seed
// gives, what grows on it and the caves in it, the blocks' numbers, the state packet's layout and what is told by its place in a list. Two pages whose marks differ would
// each stand in the other's hills.
import { BLOCK_ID } from '../world/blockIds.js';
import { carveCaves, pocketVeins } from '../world/caves/carve.ts';
import { FIELD_M, cavesNear, homeCaves } from '../world/caves/where.ts';
import { CHUNK_AREA, CHUNK_VOLUME, chunkOf } from '../world/chunkLayout.js';
import { columnSurface } from '../world/columnSurface.js';
import { landBeforeMissions } from '../world/heightAt.js';
import { stampHomeAnchor, stampHub } from '../world/homeAnchor.js';
import { withRingAhead } from '../world/ringSpot.ts';
import { makeWorldNoise, vegRandom } from '../world/worldNoise.js';
import { LAWS } from '../world/law.ts';
import { CARVED, FIRST_WORLD_SEED } from '../world/worldSeed.ts';
import { missionSites } from '../missions/sites.js';
import { missionRooms, otherRooms } from '../missions/stamp.ts';
import { plantCacti } from '../world/cactusSpots.ts';
import { TREE_KIND } from '../world/treeKinds.ts';
import { CUT, SCALE } from '../world/treeCut.ts';
import { greatTreesNear, plantChunk, treeCells } from '../world/treePlanting.ts';
import { encodeState } from './codec.ts';

/** The land is looked at this far out from the Hearth (past the pirate sea), on a grid this wide; near it, on a close one. */
const GRIDS = [[1650, 110], [48, 6]];

/** One world stands for all: the ground is a function of its seed, so code that changes any land changes this one's. */
function markOf(seed: number, lists: string): string {
  let h = 0x811c9dc5;
  const add = (v: number) => { h = Math.imul(h ^ v, 0x01000193); h ^= h >>> 15; };
  const { noise2D } = makeWorldNoise(seed);

  add(Math.floor(seed / CARVED)); // what a seed says beside its land: a page that does not know it takes the world for another (worldSeed.ts)
  for (const c of LAWS.join()) add(c.charCodeAt(0)); // and which laws it knows: under one it does not, it would stand on other ground
  for (const [name, id] of Object.entries(BLOCK_ID)) { for (const c of name) add(c.charCodeAt(0)); add(id); }
  for (const [far, step] of GRIDS) {
    for (let x = -far; x <= far; x += step) {
      for (let z = -far; z <= far; z += step) {
        const c = columnSurface(noise2D, x, z);
        add(c.surfaceBlock);
        add(Math.round(c.groundY * 16)); // browsers differ in the last digits of a sine
      }
    }
  }

  // What is built into it: the Hearth and the outpost, and each mission's rooms where they stand.
  const cells = (data: Uint8Array) => { for (let i = 0; i < data.length; i++) if (data[i]) { add(i); add(data[i]); } };
  const blocks = new Uint8Array(CHUNK_VOLUME);
  for (const cx of [-1, 0]) for (const cz of [-1, 0]) { blocks.fill(0); stampHomeAnchor(blocks, cx, cz); stampHub(blocks, cx, cz); cells(blocks); }
  const sites = missionSites(noise2D, landBeforeMissions(noise2D)) as Record<string, { x: number; z: number; turn: number; floor: number }>;
  for (const [id, { x, z, turn, floor }] of Object.entries(sites)) {
    for (const v of [x, z, turn, floor]) add(v);
    const rooms = missionRooms(id);
    if (rooms) cells(rooms.data);
  }

  // And what is hollowed out of it: where each cave runs, those round home and one of the country's, and one hall as it is carved, with the ore in
  // its walls and in the rock about it. All of them, also those that the world this page stands in does without.
  const caves = [...homeCaves(noise2D, true), ...cavesNear(noise2D, -FIELD_M / 2, FIELD_M * 1.5, FIELD_M / 8, true)];
  for (const { nodes, veins } of caves) for (const n of [...nodes, ...veins]) for (const v of [n.x, n.y, n.z]) add(Math.round(v * 4));
  if (caves[0]) {
    const { x, z } = caves[0].nodes[caves[0].hall], [cx, cz] = [chunkOf(x), chunkOf(z)], top = new Uint8Array(CHUNK_AREA).fill(200);
    blocks.fill(BLOCK_ID.stone);
    carveCaves(blocks, cx, cz, [caves[0]], top);
    pocketVeins(blocks, cx, cz, top, seed, () => -0.05, []);
    cells(blocks);
  }

  // What grows on it, in some chunks a good way apart and as great trees, the island in the air, and what is hollow in Skull Rock. What is kept bare is left out: old places
  // and caves are those of the world this page stands in.
  const hash = (x: number, z: number, salt: number) => vegRandom(seed, x, z, salt), surfaceAt = (x: number, z: number) => { const c = columnSurface(noise2D, x, z); return { y: c.surfaceY, block: c.surfaceBlock }; };
  for (let i = 0; i < 90; i++) {
    const here = { noise2D, hash, cx: Math.round(Math.cos(i * 2.4) * (5 + i * 3)), cz: Math.round(Math.sin(i * 2.4) * (5 + i * 3)), surfaceAt, clear: () => false };
    for (const t of plantChunk(here)) { add(t.x); add(t.z); add(TREE_KIND[t.kind]); for (const [dx, dy, dz] of treeCells(t.kind, hash(t.x, t.z, 2), t.seed).trunk) { add(dx); add(dy); add(dz); } }
    for (const c of plantCacti(here)) { add(c.x); add(c.z); add(c.cells); }
  }
  for (const t of greatTreesNear(noise2D, hash, 0, 0, 900)) { add(t.x); add(t.z); }
  for (const of of [CUT, SCALE]) for (const pair of Object.values(of)) for (const v of pair) add(Math.round(v * 100));
  for (const v of otherRooms(noise2D, landBeforeMissions(noise2D))) add(v);

  const at = { x: 1, y: 2, z: 3 };
  const packet = encodeState({
    seq: 4, time: 5, world: 6, origin: { x: 7, y: 8, z: 9 },
    players: [{ ...at, id: 10, yaw: 1.1, pitch: 1.2, flags: 13, health: 0.14, swings: 15, step: 16, guard: 2, casts: 17, spell: 18, hurts: 19 }],
    mobs: [{ ...at, id: 20, rotation: 2.1, health: 22, flags: 23, windup: 240, stagger: 250, struck: 260 }],
    boss: { ...at, yaw: 2.7, stagger: 280, down: 290 },
  });
  for (const byte of new Uint8Array(packet)) add(byte);
  for (const c of lists) add(c.charCodeAt(0));
  return (h >>> 0).toString(36);
}

let mark: string | null = null;
/** This page's game, as a friend's must also be. Worked out once, in some tens of milliseconds, so ask early (net/session.ts).
 *  `lists`: the names that cross as numbers. The ring stands elsewhere in a world that had built where it comes: that is the world's, and is told with it. */
export const gameMark = (lists = '') => (mark ??= withRingAhead(() => markOf(FIRST_WORLD_SEED, lists)));
