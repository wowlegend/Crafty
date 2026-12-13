import { useRef, useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../store/useGameStore';
import { playerPoint } from '../game/playerPoint.js';
import { ecs, mobsQuery, alliesQuery } from '../ecs/world';
import { sweepExpiredCorpses } from './corpseSweep.js';
import { countLiveHostiles } from './hostileCount.js';
import { HUB_NPCS, makeNpcEntity } from '../world/npcSpawn.js';
import { HEARTH_Y } from '../world/homeAnchor.js';
import { isCaptureMode } from '../devtest/captureMode';
import { siegeParams } from '../game/dayNight.js';
import { zoneTier } from '../world/zoneTier.js';
import { weightedPick } from '../game/spawnWeights';
import { MOB_TYPES, mobEntity } from '../game/mobTypes';
import { sightings } from '../game/fieldGuide.js';
import { surfaceBlockAt } from '../world/climate.js';
import { runSpawnPlacement } from './spawnPlacement.js';
import { spawnGroundAt } from '../game/mobFloor.js';
import { CHUNK_SIZE } from '../world/chunkLayout.js';
import { isWorldFrozen, isWorldFrozenNow } from '../game/worldClock.js';

// SpawnerSystem -- siege/day mob spawning + the one-time static hub-NPC spawn + distance-cull.
// Extracted VERBATIM from SimplifiedNPCSystem.jsx (v6 de-monolith A1.3); behavior unchanged.
// Self-contained: only top-level imports, no shared module-local state from the former host file.
export const SpawnerSystem = () => {
  const { camera } = useThree();
  const lastSpawnCheck = useRef(0);
  const nextId = useRef(0);
  const _npcSpawned = useRef(false); // M-NPCS.2: spawn the static hub NPCs exactly once

  // `opts.tag` is merged onto the new mob before it enters the world (so a renderer that reads a field at mount sees it),
  // and `opts.onAdd(entity)` hears the mob that was placed: the siege director (night/siegeRun.js) tags and tracks its
  // waves this way. The return stays a boolean, since dev and test callers hand it across page.evaluate.
  const spawnMob = (x, z, forceType = null, explicitY = null, opts = null) => {
    const store = useGameStore.getState();
    let y = explicitY;
    if (y === null) {
      if (!store.getMobGroundLevel) return false;
      // Ground only — never on or under a canopy, a roof or a bridge (R7.9b; game/mobFloor.js).
      y = spawnGroundAt(store.getMobFloor, store.getMobGroundLevel, x, z);
      if (y === null || isNaN(y)) {
        return false;
      }
    }

    const mobTypeKeys = Object.keys(MOB_TYPES);
    let type = forceType;
    if (!type) {
      // The creature roster is placed by the lands of the column (game/creatures.js), ahead of the generic pick, which
      // never rolls a creature (their weight is 0). The pick is on the store once the creature chunk is in
      // (creatures/creatureChunk.js); before then only the generic pick runs.
      type = store.creatureSpawn?.({
        biome: surfaceBlockAt(x, z).biome, isDay: store.isDay, rolls: [Math.random(), Math.random()],
        // A legendary walks once: wild, or bound in the squad.
        liveTypes: store.isDay ? undefined : new Set([...mobsQuery.entities, ...alliesQuery.entities].map((e) => e.type)),
      }) ?? null;
    }
    if (!type) {
      // M3b: at night the hostile-spawn bias ramps with nightCount (siegeParams);
      // day stays the calm baseline (this branch only fires when !store.isDay).
      // S7: the spawn point's distance zone-tier ADDS to the bias -> the frontier is more hostile far out.
      const nightHostileChance = siegeParams(store.nightCount, zoneTier(x, z)).hostileChance;
      // the mob-variety pass: WEIGHTED picks (a 220hp brute must not roll like a zombie)
      const entriesFor = (keys) => keys.map((k) => [k, MOB_TYPES[k].weight ?? 1]);
      if (!store.isDay && Math.random() < nightHostileChance) {
        const hostileTypes = mobTypeKeys.filter(k => !MOB_TYPES[k].passive);
        type = weightedPick(entriesFor(hostileTypes), Math.random());
      } else {
        type = weightedPick(entriesFor(mobTypeKeys), Math.random());
      }
    }
    const mobConfig = MOB_TYPES[type];
    if (!mobConfig) return false; // weightedPick returned an unknown key -> don't spawn an undefined mob (NaN cascade)

    // Explicit-Y placement (visual-capture fixtures) faces the mob toward +Z so the
    // camera, posed on the +Z side, sees the front (eyes). Gameplay spawns stay random.
    const mob = mobEntity(type, nextId.current++, new THREE.Vector3(x, y + 0.5, z),
      explicitY !== null ? 0 : Math.random() * Math.PI * 2, Math.random() * 3);
    if (opts?.tag) Object.assign(mob, opts.tag);
    ecs.add(mob);
    opts?.onAdd?.(mob);
    return true;
  };

  useEffect(() => {
    useGameStore.setState({ spawnMob: spawnMob });
    const checkInterval = setInterval(() => {
      const state = useGameStore.getState();
      // Dev capture mode: suppress mob spawns so frames are byte-stable. No-op in gameplay.
      // SKIP the tick — do NOT clearInterval. This interval is the sole caller of the one-shot hub-NPC
      // bootstrap below, and the effect's deps are [], so nothing ever remounts it: tearing it down on the
      // first capture tick killed the spawner for the rest of the session. Cost of staying armed through a
      // capture is one getState() read every 500ms; it still self-clears at the end of a successful spawn.
      if (isCaptureMode() || isWorldFrozenNow()) return;
      if (state.getMobGroundLevel && state.getGeneratedChunks && state.getGeneratedChunks().size > 0 && state.isSpawnChunkLoaded) {
        for (let i = 0; i < 20; i++) {
          const angle = (i / 20) * Math.PI * 2;
          const distance = 30 + Math.random() * 20;
          const x = Math.cos(angle) * distance;
          const z = Math.sin(angle) * distance;
          spawnMob(x, z);
        }
        // M-NPCS.2: spawn the 4 static hub NPCs ONCE (non-capture path — line 164 returns under capture,
        // so they never appear in the deterministic baselines). They reuse the mob render, and the minimap
        // and compass find them in mobsQuery as type 'villager'; the worker tick + knockback loop skip them
        // (isStatic) so they hold their post. Placed on the flushed grade via the ground raycast.
        if (!_npcSpawned.current) {
          _npcSpawned.current = true;
          for (const npc of HUB_NPCS) {
            const a = makeNpcEntity(npc, nextId.current++, 0);
            const gy = state.getMobGroundLevel(a.homeX, a.homeZ);
            a.position.y = (gy != null && !isNaN(gy)) ? gy + 0.5 : HEARTH_Y + 1;
            ecs.add(a);
          }
        }
        clearInterval(checkInterval);
      }
    }, 500);
    return () => {
      clearInterval(checkInterval);
      useGameStore.setState({ spawnMob: null });
    };
  }, []);

  useFrame(() => {
    if (!camera) return;
    const store = useGameStore.getState();
    const now = performance.now();

    // EVERY FRAME, outside the throttle below. This sweep used to live inside it, so the 320ms death
    // dissolve became a 320-1320ms corpse lifetime -- an invisible entity (scaled to 0.001) still sitting
    // in mobsQuery, holding one of grass-bending's 8 bend slots and answering every targeter that walks
    // that query. Cheap and time-critical has no business sharing a throttle with expensive and periodic.
    sweepExpiredCorpses(mobsQuery.entities, now, (e) => ecs.remove(e));

    // A held world spawns and culls nothing; the check runs on the first live frame after.
    if (now - lastSpawnCheck.current >= 1000 && !isWorldFrozen()) {
      lastSpawnCheck.current = now;
      const here = playerPoint(camera.position); // the body's eye: a form's camera is behind it
      const playerX = here.x;
      const playerZ = here.z;

      // Dynamic spawning based on loaded chunks.
      // Dev capture mode: suppress this per-frame spawner so capture frames are
      // byte-stable (otherwise mobs pop in at random chunk positions during the
      // capture settle window -> run-to-run jitter). Companion to the setInterval
      // spawner gate above. No-op in normal gameplay.
      // The siege holds this refill from its horn until its last wave stands (night/siegeRun.js).
      if (!isCaptureMode() && !store.siege?.placing && store.getGeneratedChunks && store.getGeneratedChunks().size > 0) {
        const activeMobs = mobsQuery.entities.filter(e => e.health > 0).length;
        // M3b: the night siege raises the max-mob cap with nightCount (siegeParams);
        // day holds the calm baseline (siegeParams(0).maxMobs === DAY_MAX_MOBS).
        // S7: the player's distance zone-tier ADDS to the cap in BOTH day + night -> the frontier is
        // busier far from spawn even by day (zoneTier 0 near spawn = unchanged baseline).
        const pTier = zoneTier(playerX, playerZ);
        const maxMobs = store.isDay ? siegeParams(0, pTier).maxMobs : siegeParams(store.nightCount, pTier).maxMobs;
        if (activeMobs < maxMobs) {
          const mobsNeeded = maxMobs - activeMobs;
          const spawnCount = Math.min(mobsNeeded, 3); // Spawn up to 3 per tick to prevent spikes
          const loadedChunkKeys = Array.from(store.getGeneratedChunks());

          // Pre-filter chunks whose center distance to the player is in [20, 90]
          let candidateChunks = loadedChunkKeys.filter(key => {
            const [cx, cz] = key.split('_').map(Number);
            const centerX = cx * CHUNK_SIZE + CHUNK_SIZE / 2;
            const centerZ = cz * CHUNK_SIZE + CHUNK_SIZE / 2;
            const chunkDist = Math.sqrt((centerX - playerX) ** 2 + (centerZ - playerZ) ** 2);
            return chunkDist >= 20 && chunkDist <= 90;
          });

          if (candidateChunks.length === 0) {
            candidateChunks = loadedChunkKeys;
          }

          // Bounded placement loop (extracted to systems/spawnPlacement.js so its termination is
          // testable): maxAttempts caps TOTAL picks, so a candidate set skewed entirely too-near or
          // too-far can never spin the frame.
          runSpawnPlacement({
            candidateChunks,
            spawnCount,
            maxAttempts: 12,
            playerX,
            playerZ,
            rng: Math.random,
            trySpawn: spawnMob,
          });
        }
      }

      const maxDistance = 100;
      for (const entity of [...mobsQuery.entities]) {
        // A dissolving corpse belongs to the per-frame sweep above, not to this 1Hz pass.
        if (entity.dyingUntil) continue;
        if (entity.health <= 0) continue;
        if (entity.isStatic) continue; // hub NPCs hold their post — never distance-culled (no respawn path; mirrors the AI-tick + serializer isStatic skips)
        const dist = Math.sqrt((entity.position.x - playerX)**2 + (entity.position.z - playerZ)**2);
        if (dist > maxDistance) {
          ecs.remove(entity);
        }
      }
      // The creatures the player has come near enough to see go into the Field Guide (game/fieldGuide.js).
      const seen = sightings(store.fieldGuide, mobsQuery.entities, playerX, playerZ);
      if (seen.length) store.noteCreatures(seen, []);
      // Written only when it changes: the music subscribes to it, and an unchanged write would re-render that provider.
      const hostiles = countLiveHostiles(mobsQuery.entities);
      if (store.activeHostilesCount !== hostiles) store.setActiveHostilesCount(hostiles);
    }
  });
  return null;
};
