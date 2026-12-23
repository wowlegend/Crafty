// playerTravel.js: the Player loop's side of travel (Components.jsx): reads the world for travel.js and says what the
// player should hear. One reused frame record, no allocation in flight.
import { useGameStore } from '../store/useGameStore';
import { GameMethods } from '../GameMethods';
import { emit, EVENTS } from '../game/eventBus.js';
import { loadedChunkSet, chunkOf } from '../world/loadedChunks.js';
import { surfaceBlockAt, surfaceBlockUnderfoot } from '../world/climate.js';
import { isWorldFrozen } from '../game/worldClock.js';
import { SEA_LEVEL } from '../world/oceanProfile.js';
import { hasPower } from './powers.js';
import { updraftAt } from './updrafts.js';
import { stepTravel, noteKite } from './travel.js';

const FEET_M = 0.9; // the base capsule's half height
const DOWN = Object.freeze({ x: 0, y: -1, z: 0 });
const CLEARANCE_RAY_M = 8;
const HELD = Object.freeze({ on: true, vel: Object.freeze({ x: 0, y: 0, z: 0 }), opened: false, closed: null });

const frame = {
  pos: null, vel: { x: 0, y: 0, z: 0 },
  clearance() {
    const hit = GameMethods.castWorldRay?.(frame.pos, DOWN, CLEARANCE_RAY_M);
    return hit ? hit.toi - FEET_M : Infinity;
  },
  ready: (x, z) => loadedChunkSet().has(`${chunkOf(x)}_${chunkOf(z)}`),
  landY: (x, z) => surfaceBlockAt(x, z).groundY + FEET_M,
};

/**
 * This frame's travel. `now` is { dt, grounded, live, jumped, input, camera, pos, vx, vy, vz }. Returns stepTravel's
 * answer, or null when nothing of it is on and nothing carries over.
 */
export function travelPlayer(tr, now) {
  const owns = hasPower('glider');
  const press = noteKite(tr, now.input.kite);
  if (tr.mode && isWorldFrozen()) return HELD; // a pause or a hitstop holds the kite where it hangs
  if (!tr.mode && !tr.guard && !(owns && press)) { tr.pressed = false; return null; }
  const s = useGameStore.getState();
  const { pos, camera, input } = now;
  frame.dt = now.dt;
  frame.grounded = now.grounded;
  frame.live = now.live;
  frame.down = input.kite;
  frame.jumped = now.jumped;
  frame.pos = pos;
  frame.vel.x = now.vx; frame.vel.y = now.vy; frame.vel.z = now.vz;
  frame.allowed = owns && !s.beastFormActive && !s.beastCharging;
  camera.rotation.order = 'YXZ';
  frame.yaw = camera.rotation.y;
  frame.pitch = camera.rotation.x;
  frame.left = input.moveL; frame.right = input.moveR; frame.back = input.moveB;
  frame.updraft = updraftAt(pos.x, pos.y, pos.z, s.litShrines);
  frame.water = pos.y - FEET_M < SEA_LEVEL + 0.4 && surfaceBlockUnderfoot(pos.x, pos.z).isWater;
  const trip = stepTravel(tr, frame);
  if (trip.opened) {
    emit(EVENTS.verbUsed, 'glide');
    s.playSpatialSound?.('kiteOpen', [pos.x, pos.y, pos.z], 1, 20);
  } else if (trip.closed) {
    s.playSpatialSound?.('kiteFold', [pos.x, pos.y, pos.z], 1, 12);
  }
  return trip;
}
