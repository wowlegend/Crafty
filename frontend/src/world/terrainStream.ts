// terrainStream.ts — the terrain worker and the streamer that keeps it busy, for the page's whole life. Building land
// needs neither the renderer nor Rapier, so it starts with the title (index.tsx), while their megabytes are still on the
// line: the chunks round the player wait here for world/Terrain.jsx to mount, which cannot happen before all of that has
// arrived. Nothing here imports three.
import { hearEyeLight } from './caves/eyeLight.ts';
import { caveFound, lookedOverBy } from './caves/where.ts';
import { climateNoise, getClimateSeed } from './climate.ts';
import TerrainWorker from './terrain.worker.ts?worker';
import { sureWorker } from '../utils/sureWorker.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { openingTier } from '../render/deviceTier.ts';
import { renderDistanceFor } from '../render/tierGovernor.ts';
import { createChunkStreamer, footingChunks, type Standing } from './chunkStreamer.ts';
import type { FromLand, LandWorker } from './landMessages.ts';
import { groundMode } from './groundMode.ts';

const SPAWN_CORNER = Object.freeze({ x: 0, z: 0 });

/** Who draws the land. */
interface View { publish(chunks: Standing): void; wiped(): void }
/** Where the world is wanted, which way it is headed, where the player's body stands, and how far ahead of a fast traveller (travel/travel.ts). */
interface Follow { x: number; z: number; hx: number; hz: number; body?: { x: number; z: number } | null; leadFor?: (radius: number) => { x: number; z: number } | null | undefined }

let started: ReturnType<typeof start> | null = null;

/**
 * Starts the worker on the store's world, so after that world is loaded (startGame.tsx); a second call returns the same.
 */
export function startTerrain() {
  started ??= start();
  return started;
}

function start() {
  const state = useGameStore.getState;
  const worker: LandWorker = sureWorker(() => new TerrainWorker());
  let view: View | null = null; // the mounted Terrain (show, below)
  let standing: Standing = {};
  let wiped = false; // a wipe no Terrain has been told of
  let landing = false; // landWaiting is at work

  const streamer = createChunkStreamer({
    request: (cx, cz) => worker.postMessage({ type: 'generate', payload: { cx, cz } }),
    unload: (cx, cz) => worker.postMessage({ type: 'unload', payload: { cx, cz } }),
    publish: (chunks) => { standing = chunks; view?.publish(chunks); },
  });

  // The world is built once the ground a body will stand on is in and drawn: every chunk round the spawn's corner, or
  // round the place a load stands the player (footingChunks), not the origin's chunk alone.
  const markSpawnReady = () => {
    const st = state();
    if (!view || st.isSpawnChunkLoaded) return;
    const at = st.resumeSpawn ?? SPAWN_CORNER;
    if (footingChunks(at.x, at.z).every((key) => streamer.has(key))) st.setIsSpawnChunkLoaded(true);
  };

  // What was built before Terrain mounted lands a chunk a task, nearest first, as if the worker were sending it now: each
  // is a mesh and a Rapier trimesh, and a whole view of them in one task would hold the page half a second. The ground at
  // the player's feet comes in the first task, since the world is not built until all of it is in and a frame drawn between
  // two chunks of it, the scene's first, is the longest of all.
  const landWaiting = () => {
    do {
      landing = !!view && streamer.landOne();
      markSpawnReady();
    } while (landing && !state().isSpawnChunkLoaded);
    if (landing) setTimeout(landWaiting, 0);
  };

  // The tier App picks when it mounts (App.jsx), picked here the same way because that comes later. The heading is the
  // camera's first.
  const bootTier = openingTier().tier;
  const first = () => {
    const at = state().resumeSpawn ?? SPAWN_CORNER;
    follow({ x: at.x, z: at.z, hx: 0, hz: -1 }, bootTier, null);
  };
  function follow(at: Follow, tier = state().qualityTier, pin = state().renderDistancePin) {
    const radius = renderDistanceFor(tier, pin);
    const lead = at.leadFor?.(radius); // how far ahead of a fast traveller the land is wanted (travel/travel.ts)
    streamer.follow({ x: at.x + (lead?.x ?? 0), z: at.z + (lead?.z ?? 0), hx: at.hx, hz: at.hz, radius, body: at.body });
  }

  worker.addEventListener('message', ({ data: { type, payload } }: MessageEvent<FromLand>) => {
    if (type === 'chunk_mesh') {
      // In play a new chunk waits for its frame (landFrame). Before the world is built, behind the title (which draws 10
      // frames a second) and in a hidden tab (none) it lands as it comes.
      const st = state();
      streamer.arrived(payload, { hold: !view || landing || (st.isSpawnChunkLoaded && !st.atTitle && document.visibilityState === 'visible') });
      markSpawnReady();
    } else if (type === 'light_is') hearEyeLight(payload);
    else if (type === 'cave_is') { if (payload.seed === getClimateSeed()) caveFound(climateNoise(), payload.i, payload.j, payload.cave); }
    else if (type === 'load_modifications_done') {
      // Wipe the live world so the worker can re-stream it with the save's block edits applied.
      if (view) view.wiped();
      else wiped = true;
      streamer.wipe();
      if (!view) first();
    }
  });
  worker.addEventListener('error', streamer.lost);
  lookedOverBy((noise2D, i, j) => { if (noise2D !== climateNoise()) return false; worker.postMessage({ type: 'cave_in', payload: { i, j } }); return true; });

  worker.postMessage({ type: 'init', payload: { seed: state().worldSeed, ground: groundMode() } });
  // The store sends a loaded save's block edits here; the first chunks are asked for once the worker has read them.
  const edits = state()._worldEditsPending;
  state().setTerrainWorker(worker);
  if (!edits) first();

  return {
    worker,
    streamer,
    /** Where the world is wanted (chunkStreamer.ts follow), at the store's tier. */
    follow,
    /** One frame of play: lands what this frame can carry. */
    landFrame: () => { if (!landing) streamer.landFrame(); },
    /** The standing chunks now, for a Terrain's first render. */
    standing: () => standing,
    /**
     * Terrain has mounted: `publish(chunks)` takes every change of the standing chunks, and `wiped()` hears that a loaded
     * world replaced them, one that did so before it mounted included. Returns the leave.
     */
    show(next: View) {
      view = next;
      if (wiped) view.wiped();
      wiped = false;
      view.publish(standing);
      landWaiting();
      return () => { if (view === next) view = null; };
    },
  };
}
