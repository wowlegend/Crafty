import { useRef, useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useGameStore } from '../store/useGameStore';
import { playerPoint } from '../game/playerPoint.js';
import { ecs, mobsQuery, alliesQuery } from '../ecs/world';
import { sweepExpiredCorpses } from './corpseSweep.js';
import { countLiveHostiles } from './hostileCount.js';
import { countHunters, fightSize } from '../audio/musicScene.js';
import { HUB_NPCS, makeNpcEntity } from '../world/npcSpawn.js';
import { HEARTH_Y } from '../world/homeAnchor.js';
import { AT_HOME_M } from '../game/lights.js';
import { isCaptureMode } from '../devtest/captureMode';
import { siegeParams } from '../game/dayNight.js';
import { zoneTier } from '../world/zoneTier.js';
import { sightings } from '../game/fieldGuide.js';
import { runSpawnPlacement, spawnCandidates, spawnPick } from './spawnPlacement.js';
import { registerTestHook } from '../devtest/testBridge.js';
import { makeSpawnMob } from './spawnMob.js';
import { turnAwayFromCalm } from '../night/hearthCalm.js';
import { isWorldFrozen, isWorldFrozenNow, worldNow } from '../game/worldClock.js';
import { simStream, pinSimRolls } from '../game/simRandom.js';
import { leadsWorld, net } from '../net/role.js';
import { me, anyPlayerWithin } from '../net/players.js';

// DEV: pin every game roll (the no-crit e2e specs). Registered here, not in game/simRandom.js: a test-bridge import
// in that shared module splits the boot chunk into seventeen and costs 1.4 KB of chunk overhead.
registerTestHook('pinSimRolls', pinSimRolls);

/** Where an ambient or boot mob is tried: its own stream, so a roll elsewhere never moves it (game/simRandom.js). */
const SPAWN_PLACE = simStream('spawn-place');

// SpawnerSystem -- the boot ring, the 1 Hz ambient refill, the one-time hub NPCs and the distance cull. Every mob enters
// through the door it publishes as store.spawnMob (systems/spawnMob.js).
const BOOT = Object.freeze({ source: 'boot' });
const AMBIENT = Object.freeze({ source: 'ambient' });
/** Each player's browser numbers its mobs in its own range, so two friends' never share an id. */
const MOB_IDS_EACH = 1_000_000;
const fightMem = { size: 0, at: -Infinity };
/** The living mobs this browser runs: a friend's are theirs to count. */
const countLiving = (mobs) => {
  let n = 0;
  for (const e of mobs) if (e.health > 0 && !e.remote) n++;
  return n;
};

export const SpawnerSystem = () => {
  const { camera } = useThree();
  const lastSpawnCheck = useRef(0);
  const _npcSpawned = useRef(false); // M-NPCS.2: spawn the static hub NPCs exactly once

  // The one door a mob enters the world by (systems/spawnMob.js): a game spawn names its source and meets the budget,
  // the cap, the ward and the kindle rule; a dev or fixture placement names none. It returns the mob's id or null.
  const door = useRef(null);
  if (!door.current) {
    door.current = makeSpawnMob({
      getState: () => useGameStore.getState(),
      add: (e) => ecs.add(e),
      liveCount: () => countLiving(mobsQuery.entities),
      liveTypes: () => [...mobsQuery.entities, ...alliesQuery.entities].map((e) => e.type),
      player: () => playerPoint(camera.position),
      rng: simStream('spawn-roll'),
      idBase: () => me().id * MOB_IDS_EACH,
    });
  }
  const { spawnMob } = door.current;

  // DEV: the ambient refill's own pick, `n` times from the player's live position, placing nothing and spending no
  // budget: [x, z] where the door would stand a hostile, else null (first-night.spec.js beat (g) reads the ward by it).
  useEffect(() => {
    registerTestHook('ambientAttempts', (n) => {
      const store = useGameStore.getState();
      const here = playerPoint(camera.position);
      const loaded = store.getGeneratedChunks ? Array.from(store.getGeneratedChunks()) : [];
      if (!loaded.length) return [];
      const chunks = spawnCandidates(loaded, here.x, here.z);
      return Array.from({ length: n }, () => {
        const at = spawnPick(chunks, here.x, here.z, SPAWN_PLACE);
        return at && door.current.hostileAt(at.x, at.z, 'ambient');
      });
    });
  }, [camera]);

  useEffect(() => {
    useGameStore.setState({ spawnMob, recentSpawns: door.current.recent });
    const checkInterval = setInterval(() => {
      const state = useGameStore.getState();
      // Dev capture mode: suppress mob spawns so frames are byte-stable. No-op in gameplay.
      // SKIP the tick — do NOT clearInterval. This interval is the sole caller of the one-shot hub-NPC
      // bootstrap below, and the effect's deps are [], so nothing ever remounts it: tearing it down on the
      // first capture tick killed the spawner for the rest of the session. Cost of staying armed through a
      // capture is one getState() read every 500ms; it still self-clears at the end of a successful spawn.
      if (isCaptureMode() || isWorldFrozenNow()) return;
      if (state.getMobGroundLevel && state.getGeneratedChunks && state.getGeneratedChunks().size > 0 && state.isSpawnChunkLoaded) {
        for (let i = 0; i < 20 && leadsWorld(); i++) {
          const angle = (i / 20) * Math.PI * 2;
          const distance = 30 + SPAWN_PLACE() * 20;
          const x = Math.cos(angle) * distance;
          const z = Math.sin(angle) * distance;
          // In groups from the encounter table once the night's chunk has published its placer; alone until then.
          if (state.ambientGroups) state.ambientGroups.place(x, z, BOOT);
          else spawnMob(x, z, null, null, BOOT);
        }
        // M-NPCS.2: spawn the 4 static hub NPCs ONCE (non-capture path — line 164 returns under capture,
        // so they never appear in the deterministic baselines). They reuse the mob render, and the minimap
        // and compass find them in mobsQuery as type 'villager'; the worker tick + knockback loop skip them
        // (isStatic) so they hold their post. Placed on the flushed grade via the ground raycast.
        if (!_npcSpawned.current) {
          _npcSpawned.current = true;
          for (const npc of HUB_NPCS) {
            const a = makeNpcEntity(npc, door.current.takeId(), 0);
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
      useGameStore.setState({ spawnMob: null, recentSpawns: null });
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
      // The siege holds this refill at home from its horn until its last wave stands (night/siegeRun.js), and a shrine hold for
      // its whole length (night/shrineHoldRun.js): the room each cleared for its waves stays theirs.
      if (!isCaptureMode() && (net.spawnsHere?.() ?? true) && !(store.siege?.placing && Math.hypot(playerX, playerZ) <= AT_HOME_M) && !store.shrineHold && store.getGeneratedChunks && store.getGeneratedChunks().size > 0) {
        const activeMobs = countLiving(mobsQuery.entities);
        // M3b: the night siege raises the max-mob cap with nightCount (siegeParams);
        // day holds the calm baseline (siegeParams(0).maxMobs === DAY_MAX_MOBS).
        // S7: the player's distance zone-tier ADDS to the cap in BOTH day + night -> the frontier is
        // busier far from spawn even by day (zoneTier 0 near spawn = unchanged baseline).
        const pTier = zoneTier(playerX, playerZ);
        const maxMobs = store.isDay ? siegeParams(0, pTier).maxMobs : siegeParams(store.nightCount, pTier).maxMobs;
        if (activeMobs < maxMobs) {
          const mobsNeeded = maxMobs - activeMobs;
          const spawnCount = Math.min(mobsNeeded, 3); // Spawn up to 3 per tick to prevent spikes
          const candidateChunks = spawnCandidates(Array.from(store.getGeneratedChunks()), playerX, playerZ);

          // Bounded placement loop (extracted to systems/spawnPlacement.js so its termination is
          // testable): maxAttempts caps TOTAL picks, so a candidate set skewed entirely too-near or
          // too-far can never spin the frame.
          // Groups from the encounter table (night/groupPlacement.js) once the night's chunk is in: up to 3 groups and
          // 3 members a tick, a group that does not fit this tick waiting whole for the next, cut only by the cap.
          const groups = store.ambientGroups;
          let used = 0;
          const tryGroup = (x, z) => {
            if (used >= spawnCount) return null;
            const n = groups.place(x, z, { source: 'ambient', tickLeft: 3 - used, capFree: mobsNeeded - used });
            if (n != null) used += n;
            return n;
          };
          runSpawnPlacement({
            candidateChunks,
            spawnCount,
            maxAttempts: 12,
            playerX,
            playerZ,
            rng: SPAWN_PLACE,
            trySpawn: groups ? tryGroup : (x, z) => spawnMob(x, z, null, null, AMBIENT),
          });
        }
      }

      turnAwayFromCalm(mobsQuery.entities, store);

      const maxDistance = 100;
      for (const entity of [...mobsQuery.entities]) {
        // A dissolving corpse belongs to the per-frame sweep above, not to this 1Hz pass.
        if (entity.dyingUntil) continue;
        if (entity.health <= 0) continue;
        if (entity.mission) continue; // a mission keeps and clears its own guardians, by every player near them (missions/kit.js)
        if (entity.isStatic) continue; // hub NPCs hold their post — never distance-culled (no respawn path; mirrors the AI-tick + serializer isStatic skips)
        const dist = Math.sqrt((entity.position.x - playerX)**2 + (entity.position.z - playerZ)**2);
        // A remote mob comes and goes by its own browser's word, and none is dropped at a friend's feet.
        if (dist > maxDistance && !entity.remote && !anyPlayerWithin(entity.position.x, entity.position.z, maxDistance)) {
          ecs.remove(entity);
        }
      }
      // The creatures the player has come near enough to see go into the Field Guide (game/fieldGuide.js).
      const seen = sightings(store.fieldGuide, mobsQuery.entities, playerX, playerZ);
      if (seen.length) store.noteCreatures(seen, []);
      // Written only when it changes: the music subscribes to it, and an unchanged write would re-render that provider.
      const hostiles = countLiveHostiles(mobsQuery.entities);
      if (store.activeHostilesCount !== hostiles) store.setActiveHostilesCount(hostiles);
      const fight = fightSize(fightMem, countHunters(mobsQuery.entities, playerX, playerZ), worldNow());
      if (store.fightSize !== fight) useGameStore.setState({ fightSize: fight });
    }
  });
  return null;
};
