// chunkStreamer.ts — which chunks the world holds, in what order they are asked for, and when each one lands. No React,
// no worker and no Rapier import: terrainStream.ts hands it the ways to ask, drop and publish.
//
// THE WORKER IS THE PACE, NOT A CLOCK. The next chunk is asked for the moment one comes back, with IN_FLIGHT asked for at a
// time, so the worker always has its next chunk waiting and never a long queue: a block edit waits behind at most those.
// It used to be two requests every 150 ms, about 13 a second whatever the machine: 6 s to fill the high tier's square
// for a worker that builds it in about 1, and slower than the 14.7 a second a fire form's run needs on a diagonal.
//
// THE GROUND UNDER THE PLAYER STAYS. The world follows the eye, and a film's eye can look about sixty metres from the body: at a phone's reach
// the chunk under their feet was given up while they watched, and they fell out of the world (`feet`).
//
// NEAREST FIRST. The four chunks under the player's feet come first, then outward, the way they are facing a little ahead
// of the way they came from, so the ground a player can reach or see is never last.
//
// LANDING IS SPREAD OVER FRAMES. A chunk that lands costs the frame a mesh, its GPU upload and a Rapier trimesh, and the
// worker can finish several inside one frame. In play a new chunk lands LAND_PER_FRAME a frame, more only when the backlog
// says the machine draws slower than the worker builds. Nothing is held back before the world is built (there is no
// frame to protect), and an edit's re-mesh is never held back: a click must show at once.
import { CHUNK_SIZE, chunkOf } from './chunkLayout.ts';
import type { ChunkMesh, ChunkNews } from './landMessages.ts';

/** Chunks asked for and not answered, at most. One is being built and one waits; the third covers a slow message. */
export const IN_FLIGHT = 3;
/** New chunks landed in one frame of play. */
export const LAND_PER_FRAME = 1;
/** Backlog at which a second one lands with it, and each multiple another: a page drawing 10 frames a second still fills. */
const BACKLOG_STEP = 4;
/** Metres of distance a chunk straight ahead is forgiven against one at the side (and charged behind). */
const AHEAD_M = 12;
/** Rings kept past the tier's radius, so a player pacing over a border does not rebuild the same chunk each time. */
const KEEP_RINGS = 2;
// A tier step down leaves far more chunks standing than the new tier asks for, all inside KEEP_RINGS (at low its band is the
// high tier's whole square), so past this share over the square one ring of the band is given up, a few a tick.
const RECLAIM_SHARE = 1.5;
const RECLAIM_PER_TICK = 4;

export const chunkKey = (cx: number, cz: number) => `${cx}_${cz}`;

/**
 * PURE. The square of chunks `radius` round (x, z), nearest first: by the distance from the point to the chunk (0 inside
 * it), less AHEAD_M along the heading (hx, hz), a unit vector or zero. Ties go by cx, then cz.
 */
export function chunkOrder(x: number, z: number, radius: number, hx = 0, hz = 0) {
  const ccx = chunkOf(x), ccz = chunkOf(z);
  const out: [near: number, cx: number, cz: number][] = [];
  for (let cx = ccx - radius; cx <= ccx + radius; cx++) {
    for (let cz = ccz - radius; cz <= ccz + radius; cz++) {
      const dx = Math.max(cx * CHUNK_SIZE - x, 0, x - (cx + 1) * CHUNK_SIZE);
      const dz = Math.max(cz * CHUNK_SIZE - z, 0, z - (cz + 1) * CHUNK_SIZE);
      const d = Math.hypot(dx, dz);
      // The chunks a body touches are the ground it stands on: no heading moves them.
      const mx = (cx + 0.5) * CHUNK_SIZE - x, mz = (cz + 0.5) * CHUNK_SIZE - z;
      const l = Math.hypot(mx, mz) || 1;
      out.push([d < 1 ? d - 1000 : d - AHEAD_M * ((mx * hx + mz * hz) / l), cx, cz]);
    }
  }
  out.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
  return out.map(([, cx, cz]): [cx: number, cz: number] => [cx, cz]);
}

/** PURE. The chunks a body at (x, z) can touch: the four round a corner, two on an edge, else the one it stands in. */
export function footingChunks(x: number, z: number, reach = 1) {
  const out = [];
  for (let cx = chunkOf(x - reach); cx <= chunkOf(x + reach); cx++) for (let cz = chunkOf(z - reach); cz <= chunkOf(z + reach); cz++) out.push(chunkKey(cx, cz));
  return out;
}

/**
 * A chunk's mesh made whole. A re-mesh leaves out what the edit did not touch and names it in `kept` (terrain.worker.ts
 * postChunkMesh): `held`, the chunk's last mesh, has it, and its very arrays are taken, so nothing built from them is
 * built again. Null where no mesh is held: such a re-mesh answers an edit made before the chunk was asked for afresh,
 * and the whole answer to that is behind it.
 */
export function keepUnchanged(payload: ChunkNews, held: ChunkMesh | null | undefined): ChunkMesh | null {
  if (!payload.kept?.length) return payload as ChunkMesh;
  if (!held) return null;
  return { ...payload, kept: [], ...Object.fromEntries(payload.kept.map((k) => [k, held[k]])) } as ChunkMesh;
}

export interface StandingChunk { cx: number; cz: number; meshData: ChunkMesh }
export type Standing = Readonly<Record<string, StandingChunk | undefined>>;
type Place = { cx: number; cz: number };

export function createChunkStreamer({ request, unload, publish }: {
  /** Ask the worker for a chunk. */
  request(cx: number, cz: number): void;
  /** Tell the worker one is gone. */
  unload(cx: number, cz: number): void;
  /** The standing chunks changed: a new object each time, one call for everything that changed together. */
  publish(chunks: Standing): void;
}) {
  let standing: Standing = {};
  let count = 0;
  const asked = new Set<string>(); // asked for and not standing: in the worker's hands, or here waiting to land
  const landing = new Map<string, ChunkMesh>(); // key -> payload, in the order they came
  const threw = new Set<string>(); // the worker has thrown on it
  let waiting = 0; // asked for and not yet answered
  let order: [cx: number, cz: number][] = [];
  let at: { x: number; z: number; hx: number; hz: number; radius: number } | null = null; // what the order was made for
  let next = 0; // everything before it in the order stands or is asked for
  let feet: Place | null = null; // the chunk the body stands in

  const beside = (c: Place, p: Place) => Math.max(Math.abs(c.cx - p.cx), Math.abs(c.cz - p.cz));
  const underfoot = (c: Place) => !!feet && beside(c, feet) <= 1;
  const within = (c: Place, rings: number) => !!at && (beside(c, { cx: chunkOf(at.x), cz: chunkOf(at.z) }) <= at.radius + rings || underfoot(c));

  function ask() {
    while (waiting < IN_FLIGHT && next < order.length) {
      const [cx, cz] = order[next];
      const key = chunkKey(cx, cz);
      if (!standing[key] && !asked.has(key)) {
        asked.add(key);
        waiting += 1;
        request(cx, cz);
      }
      next += 1;
    }
  }

  function land(payloads: readonly ChunkMesh[]) {
    if (!payloads.length) return;
    const nextStanding: Record<string, StandingChunk | undefined> = { ...standing };
    for (const p of payloads) {
      const key = chunkKey(p.cx, p.cz);
      if (!nextStanding[key]) count += 1;
      nextStanding[key] = { cx: p.cx, cz: p.cz, meshData: p };
      asked.delete(key);
      landing.delete(key);
    }
    standing = nextStanding;
    publish(standing);
  }

  return {
    /** Where the world is wanted: the eye (or the place a load will stand the player), its heading and the tier's radius; and where the body
     *  stands, whose chunk and those round it are wanted wherever the eye is. */
    follow({ x, z, hx = 0, hz = 0, radius, body = null }: { x: number; z: number; hx?: number; hz?: number; radius: number; body?: { x: number; z: number } | null }) {
      const stands = body && { cx: chunkOf(body.x), cz: chunkOf(body.z) };
      const moved = !at || chunkOf(at.x) !== chunkOf(x) || chunkOf(at.z) !== chunkOf(z) || at.radius !== radius || stands?.cx !== feet?.cx || stands?.cz !== feet?.cz;
      const turned = at && next < order.length && at.hx * hx + at.hz * hz < 0.7;
      if (moved || turned) {
        at = { x, z, hx, hz, radius };
        order = chunkOrder(x, z, radius, hx, hz);
        feet = stands;
        const eye = { cx: chunkOf(x), cz: chunkOf(z) };
        if (body) order.unshift(...chunkOrder(body.x, body.z, 1).filter(([cx, cz]) => beside({ cx, cz }, eye) > radius));
        next = 0;
      }
      ask();
    },
    /** A mesh from the worker. `hold`: a new chunk waits for its frame (landFrame) rather than landing now. */
    arrived(message: ChunkNews, { hold = false } = {}) {
      const key = chunkKey(message.cx, message.cz);
      const payload = keepUnchanged(message, landing.get(key) ?? standing[key]?.meshData);
      if (!payload) return;
      if (standing[key]) { land([payload]); return; } // an edit's re-mesh, or a neighbour's
      if (asked.has(key) && !landing.has(key)) waiting = Math.max(0, waiting - 1);
      if (at && !within(payload, KEEP_RINGS)) { // asked for, then left behind before it was built
        asked.delete(key);
        landing.delete(key);
        unload(payload.cx, payload.cz);
      } else if (hold) {
        landing.set(key, payload); // a re-mesh of a chunk still waiting replaces it, in its place in the queue
      } else {
        land([payload]);
      }
      ask();
    },
    /** The worker threw on a request, which is the oldest it has not answered: it answers no more to it. That chunk is asked for
     *  once more at once, and one that throws again when the order is next made, so its place goes to the next. */
    lost() {
      waiting = Math.max(0, waiting - 1);
      for (const key of asked) {
        if (landing.has(key)) continue;
        asked.delete(key);
        if (!threw.has(key)) next = 0;
        threw.add(key);
        break;
      }
      ask();
    },
    /** One frame of play: lands what this frame can carry. */
    landFrame() {
      if (landing.size === 0) return;
      const n = LAND_PER_FRAME + Math.floor(landing.size / BACKLOG_STEP);
      const batch = [];
      for (const p of landing.values()) { batch.push(p); if (batch.length >= n) break; }
      land(batch);
    },
    /** Lands the one that has waited longest. Returns whether more wait. */
    landOne() {
      const [first] = landing.values();
      if (first) land([first]);
      return landing.size > 0;
    },
    /** Lands everything waiting (the page stopped drawing, or play has not begun). */
    landAll() { land([...landing.values()]); },
    /** Drops the chunks out of reach of where follow() last stood. */
    cull() {
      if (!at) return;
      const over = count > ((2 * at.radius + 1) ** 2) * RECLAIM_SHARE;
      let reclaimed = 0;
      let left: Record<string, StandingChunk | undefined> | null = null;
      for (const key in standing) {
        const c = standing[key];
        if (!c) continue;
        if (within(c, KEEP_RINGS)) {
          if (!over || reclaimed >= RECLAIM_PER_TICK || within(c, KEEP_RINGS - 1)) continue; // never the one underfoot
          reclaimed += 1;
        }
        left ??= { ...standing };
        delete left[key];
        count -= 1;
        unload(c.cx, c.cz);
      }
      for (const [key, p] of landing) if (!within(p, KEEP_RINGS)) { landing.delete(key); asked.delete(key); unload(p.cx, p.cz); }
      if (left) { standing = left; publish(standing); }
    },
    /** The world was wiped (a load): nothing stands and nothing is asked for, so everything is asked for again. What the
     *  worker still held of the old world was answered before the wipe that calls this. */
    wipe() {
      asked.clear();
      threw.clear();
      landing.clear();
      waiting = 0;
      count = 0;
      standing = {};
      at = null;
      order = [];
      next = 0;
      publish(standing);
    },
    has: (key: string) => !!standing[key],
    /** Asked for and not standing. */
    pending: () => asked.size,
  };
}
