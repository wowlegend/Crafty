// A day and night of the simulation in node, from one seed (QUEUE:Q45): the real spawn door, ambient refill, group
// placer, siege director, wander re-roll and melee roll, each on the named stream the game gives it, over a flat world
// with a guard at the Hearth. No physics, path or render: mobs step straight to their march point or wander target.
// What it replays is every draw the sim makes; what it returns is a hash of the state at the end.
import { setSimSeed, simSeed, simStream } from '../../src/game/simRandom.js';
import { makeSpawnMob } from '../../src/systems/spawnMob.js';
import { runSpawnPlacement, spawnCandidates } from '../../src/systems/spawnPlacement.js';
import { makeGroupPlacer } from '../../src/night/groupPlacement.js';
import { createSiegeDirector } from '../../src/night/siegeRun.js';
import { rollWander } from '../../src/game/mobWander.js';
import { solveMeleeDamage } from '../../src/combat/damage.js';
import { siegeParams, HALF_CYCLE_UNITS } from '../../src/game/dayNight.js';
import { HEARTH_BRAZIER } from '../../src/world/homeAnchor.js';

// The game clock runs 2.5 units a second (dayNight.js: 600 units a half cycle, 4 minutes).
const UNITS_PER_S = 2.5;
const DAY_S = 60;
const NIGHT_S = HALF_CYCLE_UNITS / UNITS_PER_S;
const STEP_M = 2;
const GUARD_REACH_M = 4;
const CHUNKS = (() => {
  const keys = [];
  for (let cx = -6; cx < 6; cx++) for (let cz = -6; cz < 6; cz++) keys.push(`${cx}_${cz}`);
  return keys;
})();

/** FNV-1a over a string, as 8 hex digits. */
function fnv(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

const r2 = (v) => Math.round(v * 100) / 100;

/** The state a replay is judged on: each mob's id, type, place and health, the siege, the flame and the kill log. */
export function stateHash({ mobs, state, kills }) {
  const rows = [...mobs].sort((a, b) => a.id - b.id)
    .map((e) => [e.id, e.type, r2(e.position.x), r2(e.position.z), Math.round(e.health), e.siegeRole ?? null]);
  const siege = state.siege && { wave: state.siege.wave, members: state.siege.members.map((m) => [m.id, r2(m.x), r2(m.z)]) };
  return fnv(JSON.stringify({ rows, siege, flame: r2(state.hearthFlame), kills }));
}

/** Run night `night`'s eve and night from `seed`; returns { hash, mobs, state, kills, seed }. */
export function runHeadlessNight({ seed, night = 1 }) {
  setSimSeed(seed);
  const mobs = [];
  const kills = [];
  let t = 0;
  const state = {
    isDay: true, nightCount: night - 1, gameTime: (2 * night - 2) * HALF_CYCLE_UNITS + HALF_CYCLE_UNITS - DAY_S * UNITS_PER_S,
    worldSeed: 42, siege: null, hearthLit: true, hearthFlame: 1, lanterns: [], notes: [],
    getMobGroundLevel: () => 10, getMobFloor: null, addNotification: (m) => state.notes.push(m),
  };
  const liveCount = () => mobs.filter((e) => e.health > 0).length;
  const door = makeSpawnMob({
    getState: () => state, add: (e) => mobs.push(e), liveCount, liveTypes: () => mobs.map((e) => e.type),
    player: () => ({ x: 0, z: 0 }), now: () => t, rng: simStream('spawn-roll'),
  });
  const groups = makeGroupPlacer({ getState: () => state, spawn: door.spawnMob, mobs: () => mobs, rng: simStream('groups') });
  const director = createSiegeDirector({
    getState: () => state, setState: (patch) => Object.assign(state, patch), mobs: () => mobs,
    spawn: (x, z, type, tag) => {
      let added = null;
      door.spawnMob(x, z, type, null, { source: 'siege', tag, onAdd: (m) => { added = m; } });
      return added;
    },
    players: () => [{ x: 0, z: 0 }], now: () => t, rng: simStream('siege'), landScore: () => 3, emit: () => {}, lend: () => {},
  });
  const placeAt = simStream('spawn-place');
  const ambient = () => {
    if (state.siege?.placing) return;
    const { maxMobs } = siegeParams(state.isDay ? 0 : state.nightCount, 0);
    const needed = maxMobs - liveCount();
    if (needed <= 0) return;
    let used = 0;
    runSpawnPlacement({
      candidateChunks: spawnCandidates(CHUNKS, 0, 0), spawnCount: Math.min(needed, 3), maxAttempts: 12, playerX: 0, playerZ: 0, rng: placeAt,
      trySpawn: (x, z) => {
        if (used >= 3) return null;
        const n = groups.place(x, z, { source: 'ambient', tickLeft: 3 - used, capFree: needed - used });
        if (n != null) used += n;
        return n;
      },
    });
  };
  const stepToward = (e, x, z) => {
    const dx = x - e.position.x;
    const dz = z - e.position.z;
    const d = Math.hypot(dx, dz);
    const k = d <= STEP_M ? 1 : STEP_M / d;
    e.position.x += dx * k;
    e.position.z += dz * k;
  };
  const move = () => {
    for (const e of mobs) {
      if (!(e.health > 0)) continue;
      if (e.marchX != null) {
        stepToward(e, e.marchX, e.marchZ);
        continue;
      }
      e.moveTimer = (e.moveTimer ?? 0) - 1;
      if (e.moveTimer <= 0) Object.assign(e, rollWander({ id: e.id, x: e.position.x, z: e.position.z, wanderRoll: e.wanderRoll ?? 0, wanderSeed: `sim:${simSeed()}` }));
      if (e.isMoving) stepToward(e, e.targetX, e.targetZ);
    }
  };
  // The guard at the brazier swings once a second at the nearest hostile in reach.
  const guard = () => {
    let near = null;
    for (const e of mobs) {
      if (!(e.health > 0) || e.passive) continue;
      const d = Math.hypot(e.position.x - HEARTH_BRAZIER.x, e.position.z - HEARTH_BRAZIER.z);
      if (d <= GUARD_REACH_M && (!near || d < near.d)) near = { e, d };
    }
    if (!near) return;
    const { damage, isCrit } = solveMeleeDamage({ strength: 10, agility: 10 }, 5);
    near.e.health -= damage;
    if (near.e.health <= 0) {
      kills.push([near.e.id, isCrit]);
      director.kill(near.e);
    }
  };
  const second = () => {
    t += 1000;
    state.gameTime += UNITS_PER_S;
    ambient();
    director.tick();
    move();
    guard();
  };
  for (let s = 0; s < DAY_S; s++) second();
  state.isDay = false;
  state.nightCount = night;
  director.nightfall(night);
  for (let s = 0; s < NIGHT_S; s++) second();
  return { hash: stateHash({ mobs, state, kills }), mobs, state, kills, seed };
}
