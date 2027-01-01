import { useRef, useEffect } from 'react';
import type { Mob } from '../ecs/entity.ts';
import { useFrame, useThree } from '@react-three/fiber';
import { useGameStore } from '../store/useGameStore';
import { playerPoint } from '../game/playerPoint.ts';
import { ecs, mobsQuery } from '../ecs/world.ts';
import { sweepExpiredCorpses } from './corpseSweep.ts';
import { countHunters, fightSize } from '../audio/musicScene.js';
import { HUB_NPCS, makeNpcEntity } from '../world/npcSpawn.ts';
import { HEARTH_Y } from '../world/homeAnchor.js';
import { siegeParams } from '../game/dayNight.ts';
import { zoneTier } from '../world/zoneTier.ts';
import { sightings } from '../game/fieldGuide.js';
import { starlitNear } from '../game/starlit.ts';
import { runSpawnPlacement, spawnCandidates } from './spawnPlacement.ts';
import { makeSpawnMob } from './spawnMob.ts';
import { turnAwayFromCalm } from '../night/hearthCalm.ts';
import { isWorldFrozen, isWorldFrozenNow, worldNow } from '../game/worldClock.ts';
import { simStream } from '../game/simRandom.ts';
import { leadsWorld, net } from '../net/role.ts';
import { me, anyPlayerWithin } from '../net/players.ts';

/** Where an ambient or boot mob is tried: its own stream, so a roll elsewhere never moves it (game/simRandom.js). */
const SPAWN_PLACE = simStream('spawn-place');

// The boot's ring of mobs, the refill once a second, the village's people and the cull by distance.
const BOOT = { source: 'boot' } as const;
const AMBIENT = { source: 'ambient' } as const;
/** Each player's browser numbers its mobs in its own range, so two friends' never share an id. */
const MOB_IDS_EACH = 1_000_000;
/** The starlit ones the player was told of. */
const glittered = new Set<number>();
const fightMem = { size: 0, at: -Infinity };
/** The living mobs this browser runs: a friend's are theirs to count. */
const countLiving = (mobs: Iterable<Mob>) => {
  let n = 0;
  for (const e of mobs) if (e.health > 0 && !e.remote) n++;
  return n;
};

export const SpawnerSystem = () => {
  const { camera } = useThree();
  const lastSpawnCheck = useRef(0);
  const villageStands = useRef(false);

  // The one door a mob enters the world by. A game spawn names its source and meets the budget, the cap and the wards.
  const door = useRef<ReturnType<typeof makeSpawnMob> | null>(null);
  const { spawnMob, takeId } = door.current ??= makeSpawnMob({
    getState: () => useGameStore.getState(),
    add: (e) => ecs.add(e),
    liveCount: () => countLiving(mobsQuery.entities),
    player: () => playerPoint(camera.position),
    rng: simStream('spawn-roll'),
    idBase: () => me().id * MOB_IDS_EACH,
  });

  useEffect(() => {
    useGameStore.setState({ spawnMob });
    const checkInterval = setInterval(() => {
      const state = useGameStore.getState();
      // A held world skips the beat and does not end it: nothing would start it again, and the village's people come from here.
      if (isWorldFrozenNow()) return;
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
        // The village's people, once. They stand among the mobs, and hold their post (isStatic): on their terrace's own stone,
        // whatever the player has built over it and whether or not home is loaded yet.
        if (!villageStands.current) {
          villageStands.current = true;
          for (const npc of HUB_NPCS) {
            const a = makeNpcEntity(npc, takeId(), 0);
            a.position.y = HEARTH_Y + 1.5;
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
    const store = useGameStore.getState();
    const now = performance.now();

    // Every frame, not on the beat below: a dissolved body still takes a grass bend and is a target.
    sweepExpiredCorpses(mobsQuery.entities, now, (e) => ecs.remove(e));

    // A held world spawns and culls nothing; the check runs on the first live frame after.
    if (now - lastSpawnCheck.current >= 1000 && !isWorldFrozen()) {
      lastSpawnCheck.current = now;
      const here = playerPoint(camera.position); // the body's eye: a form's camera is behind it
      const playerX = here.x;
      const playerZ = here.z;

      // Dynamic spawning based on loaded chunks.
      // The siege holds this refill from its horn until its last wave stands (night/siegeRun.js), and a shrine hold for
      // its whole length (night/shrineHoldRun.js): the room each cleared for its waves stays theirs.
      if ((net.spawnsHere?.() ?? true) && !store.siege?.placing && !store.shrineHold && store.getGeneratedChunks && store.getGeneratedChunks().size > 0) {
        const activeMobs = countLiving(mobsQuery.entities);
          // The night's siege raises the cap, and so does the distance from home, by day too.
        const pTier = zoneTier(playerX, playerZ);
        const maxMobs = store.isDay ? siegeParams(0, pTier).maxMobs : siegeParams(store.nightCount, pTier).maxMobs;
        if (activeMobs < maxMobs) {
          const mobsNeeded = maxMobs - activeMobs;
          const spawnCount = Math.min(mobsNeeded, 3); // Spawn up to 3 per tick to prevent spikes
          const candidateChunks = spawnCandidates(Array.from(store.getGeneratedChunks()), playerX, playerZ);

          // In groups from the encounter table once the night's chunk is in: up to 3 groups and 3 members a tick, and a group
          // that does not fit waits whole for the next.
          const groups = store.ambientGroups;
          let used = 0;
          const tryGroup = (x: number, z: number) => {
            if (!groups || used >= spawnCount) return null;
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

      store.legendWalk?.(here);
      turnAwayFromCalm(mobsQuery.entities, store);

      const maxDistance = 100;
      for (const entity of [...mobsQuery.entities]) {
        // A dissolving corpse belongs to the per-frame sweep above, not to this 1Hz pass.
        if (entity.dyingUntil) continue;
        if (entity.health <= 0) continue;
        if (entity.mission) continue; // a mission keeps and clears its own guardians, by every player near them (missions/kit.js)
        if (entity.missionLord) continue; // one that is left behind goes to the Hearth and drinks it (night/lords/fight.ts thirsts)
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
      for (const { position: { x, y, z } } of starlitNear(mobsQuery.entities, playerX, playerZ, glittered)) {
        store.playSpatialSound?.('rareDrop', [x, y, z], 1.35, 60);
        if (store.binds) store.addNotification?.('notice.starlit', 'quest', { vars: { key: 'X' } });
      }
      // Written only when it changes: the music subscribes to it. A load ends the fight of the world before.
      fightMem.size = store.fightSize;
      const fight = fightSize(fightMem, store.isAlive ? countHunters(mobsQuery.entities, playerX, playerZ) : 0, worldNow()); // who stands over the fallen fights nobody
      if (store.fightSize !== fight) useGameStore.setState({ fightSize: fight });
    }
  });
  return null;
};
