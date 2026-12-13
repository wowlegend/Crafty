import { useRef, useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useGameStore } from '../store/useGameStore';
import { mobsQuery } from '../ecs/world';
import { isCaptureMode } from '../devtest/captureMode';
import { routinePositionInto, npcFollowT } from '../game/npcRoutine.js';
import { mobGridsAt, snapMob } from '../game/localPath.js';
import { groundForMover } from '../game/mobFloor.js';
import { strikesToApply, holdStagger } from '../game/perfectDodge.js';
import { playerSensePoint } from './playerSensePoint.js';

// The point the tick posts, and the one an arrow or a leap aims at: scratch, written in place.
const _sense = { x: 0, y: 0, z: 0 };
const _target = { x: 0, y: 0, z: 0 };

// Per-frame scratch + probe cadence for the ambient hub-NPC routine below. The routine ran a Rapier
// castRay PER NPC PER RENDER FRAME and allocated two object literals per NPC per frame, for a lerp that
// moves each NPC a few centimetres.
const _npcTarget = { x: 0, z: 0 };
const NPC_GROUND_PROBE_EVERY = 10; // ~6Hz at 60fps, staggered per NPC
import { spellSlowFactor } from '../game/freeze.js';
// `?worker` — Vite's worker import, the SAME construction src/world/Terrain.jsx has always used for
// terrain.worker.js (which imports ten modules). This replaced `new Worker(new URL(...))`, whose only
// practical consequence here was that ai.worker.js was hand-maintaining inline COPIES of three pure
// modules because a comment claimed a "classic Worker cannot import". Vite bundles the worker either
// way; the copies were never necessary. See ai.worker.js's header.
import AIWorker from '../workers/ai.worker.js?worker';
import { drainKnockback } from '../game/captureRest.js';
import { worldDelta, worldNow } from '../game/worldClock.js';
import { takeTick } from '../game/frameStep.js';
import { damageArgsForAttack } from '../game/mobDamage.js';
import { buildMobPayload, applyMobUpdate } from '../game/mobStateSync.js';
import { EVENTS, emit } from '../game/eventBus.js';

// AIWorkerSystem -- bridges mob AI to a Web Worker at 15Hz (movement/attacks/aggro), processes
// knockback main-thread, and runs the ambient hub-NPC routine. Extracted VERBATIM from
// SimplifiedNPCSystem.jsx (v6 de-monolith A1.4); behavior unchanged. The three module consts below
// are AIWorker-only and moved with it. The Worker URL is now `../workers/...` (file in src/systems/).

// S2-B2-pre-M2 perf: the AI worker bridge ticks at this rate, not render rate (see AIWorkerSystem).
const AI_TICK_SEC = 1 / 15;

// A fixed, documented seed for capture runs. Named rather than inline so it cannot quietly differ
// between the two places that would otherwise have to agree.
const CAPTURE_AI_SEED = 'crafty-capture-ai-v1';

// Enemy-presence audio: a single global cooldown so a whole siege turning aggro snarls ONCE, not 20x.
const AGGRO_GROWL_COOLDOWN_SEC = 2.5;
let _lastAggroGrowl = -Infinity;

export const AIWorkerSystem = () => {
  const tickAccumRef = useRef(0);
  const { camera } = useThree();
  const workerRef = useRef();

  useEffect(() => {
    workerRef.current = new AIWorker();

    workerRef.current.onmessage = (e) => {
      const { type, updates, attacks } = e.data;
      if (type === 'TICK_RESULT') {
        const store = useGameStore.getState();

        // Handle attacks — minus any from a mob the player's perfect dodge staggered after this reply was computed.
        const byId = (id) => mobsQuery.entities.find((ent) => ent.id === id);
        for (const attack of strikesToApply(attacks, byId, worldNow())) {
          if (attack.type === 'projectile') {
            // Phase 12: Archer System - Spawn Arrow
            if (store.spawnEnemyProjectile) {
              const p = playerSensePoint(camera, _target);
              store.spawnEnemyProjectile(attack.position, [p.x, p.y, p.z]);
            }
          } else if (attack.type === 'leap') {
            // Phase 12: Leap System - Physics Impulse
            const entity = mobsQuery.entities.find(ent => ent.id === attack.id);
            if (entity) {
                const p = playerSensePoint(camera, _target);
                const dir = [
                    p.x - entity.position.x,
                    0, // no vertical term: the knockback consumer (below) applies X/Z only, so the leap is horizontal
                    p.z - entity.position.z
                ];
                const mag = Math.sqrt(dir[0]*dir[0] + dir[2]*dir[2]) || 1; // guard: mob directly under player -> 0 -> NaN position
                entity.knockback = [dir[0]/mag * 15, dir[1], dir[2]/mag * 15]; // Reuse knockback for leap
            }
          } else if (store.damagePlayer) {
            // (amount, displaySource, sourcePos -> directional hit cue, ATTACKER KEY). This passed only
            // (damage, type, position) and discarded `attack.id`, so every melee mob in the world shared
            // the lockout key 'melee' and a pack of six was rate-limited as one attacker. The mapping
            // lives in game/mobDamage.js so the producer is testable — inline here, reverting it would
            // leave the whole suite green.
            store.damagePlayer(...damageArgsForAttack(attack));

            // Phase 11: Spatial Attack Sound
            if (store.playSpatialSound) {
              store.playSpatialSound('attack', attack.position, 1.1, 15);
            }
          }
        }

        // Apply updates
        const entityMap = new Map();
        for (const entity of mobsQuery.entities) {
          if (entity.health <= 0) continue;
          entityMap.set(entity.id, entity);
        }

        for (const update of updates) {
          const entity = entityMap.get(update.id);
          if (entity && entity.health > 0) {
            // AUDIO (enemy-presence split): the false->true aggro edge SNARLS spatially — you HEAR a
            // hostile notice you before it reaches you (global cooldown so a siege turn isn't a wall of growls).
            if (!entity.passive && !entity.isAggro && update.isAggro && store.playSpatialSound) {
              const nowS = performance.now() / 1000;
              if (nowS - _lastAggroGrowl > AGGRO_GROWL_COOLDOWN_SEC) {
                _lastAggroGrowl = nowS;
                store.playSpatialSound('aggroGrowl', [entity.position.x, entity.position.y, entity.position.z], 0.9, 22);
              }
            }
            // Position, heading, aggro and EVERY worker-owned state field, from the one list the payload
            // below also reads (game/mobStateSync.js). The growl above runs first because it needs the
            // OLD aggro value. windupUntil drives the render's charge pose; wanderRoll and the charge
            // latch only work if they come back next tick, which is what the shared list guarantees.
            const windupBefore = entity.windupUntil;
            applyMobUpdate(entity, update);
            holdStagger(entity, worldNow()); // a reply from before a perfect dodge must not relight its windup (R8.1)

            // The snap REFUSES a climb (review #4, R5.3/R5.6): every mover — the worker's chase or wander, a
            // knockback shove, the first aggro tick — lands here, so the wall rule holds for all of them. It snaps
            // to the FLOOR under the feet, not the column top — a roof or a canopy (review #6, R7.1).
            snapMob(entity, store.getMobFloor, store.getMobGroundLevel, worldNow());
            // A windup the stagger above has not cancelled, and not the one already winding: its voice plays at the mob.
            if (entity.windupUntil > 0 && entity.windupUntil !== windupBefore) {
              emit(EVENTS.windupStart, entity.type, [entity.position.x, entity.position.y, entity.position.z], entity);
            }
          }
        }
      }
    };

    return () => {
      if (workerRef.current) {
        workerRef.current.terminate();
      }
    };
  }, []);

  // M-AMBIENT.2: gentle ambient routine for the static hub NPCs (the AI worker + knockback skip them).
  // Each isNPC lerps toward routinePosition (a slow daytime patrol around its post; retreat home at
  // night) and re-raycasts ground Y so it stays FLUSH even at the patrol extremes (the M-HUB float
  // class). Capture-suppressed -> NPCs freeze + don't even spawn in capture, so baselines are byte-stable.
  const npcProbeFrame = useRef(0);
  useFrame((state, frameDelta) => {
    const delta = worldDelta(frameDelta); // hub NPCs hold through a hitstop like the rest of the world (R4.6)
    const store = useGameStore.getState();
    const isDay = store.isDay;
    const gameTime = store.gameTime || 0;
    const capture = isCaptureMode();
    // SNAP, do not stop. Under capture this used to `return` before the lerp, which freezes each NPC
    // wherever it happened to be -- and capture is entered after a boot of run-dependent length, so the
    // frozen pose is itself run-dependent. A capture guard must RESET TO A DECLARED VALUE. This is a
    // no-op today (SpawnerSystem never spawns the hub NPCs under capture, so the query is empty), which
    // is exactly why it was safe to leave wrong and why fixing it costs no baseline.
    const frame = npcProbeFrame.current++;
    const follow = npcFollowT(delta); // per SECOND, not per frame: the pace no longer depends on the refresh rate
    let i = 0;
    for (const e of mobsQuery.entities) {
      if (!e || !e.isNPC) continue;
      routinePositionInto(_npcTarget, e.homeX, e.homeZ, gameTime, isDay);
      if (capture) {
        e.position.x = _npcTarget.x;
        e.position.z = _npcTarget.z;
      } else {
        e.position.x += (_npcTarget.x - e.position.x) * follow;
        e.position.z += (_npcTarget.z - e.position.z) * follow;
      }
      // The ground probe is a Rapier castRay, and it ran PER NPC PER RENDER FRAME. At a 0.04 lerp an NPC
      // moves a few centimetres a frame, so a 60Hz ray answers the same question sixty times a second.
      // Staggered by index so the four hub NPCs do not all probe on the same frame.
      if (store.getMobGroundLevel && (capture || (frame + i) % NPC_GROUND_PROBE_EVERY === 0)) {
        // The floor under its feet (a hub NPC under an awning stays under it, R7.1); the patrol is scripted, not
        // stepped, so a floorless column falls back to its top as a climber's would.
        const gy = groundForMover(store.getMobFloor, store.getMobGroundLevel, e.position.x, e.position.z, e.position.y - 0.5, true);
        if (gy != null && Number.isFinite(gy)) {
          // Under capture, SNAP to the ground too -- a lerp toward it is another run-dependent pose.
          e.position.y = capture ? gy + 0.5 : e.position.y + ((gy + 0.5) - e.position.y) * 0.1;
        }
      }
      i++;
    }
  });

  useFrame((state, frameDelta) => {
    const delta = worldDelta(frameDelta); // 0 through a hitstop: the AI clock stops with the world (R2.6)
    if (!camera || !workerRef.current) return;
    if (isCaptureMode()) {
      // CLEAR without displacing — that IS the declared reset. Returning past the drain left any impulse
      // stamped in the instant before the flag flipped sitting on the entity for the whole capture (this
      // loop is its only reader) to fire on the way out. Whether a mob carries one at capture time is a
      // race, i.e. exactly the run-dependence the guard exists to remove.
      drainKnockback(mobsQuery.entities, true);
      return; // AI/movement stays frozen so capture frames are byte-stable
    }
    const now = worldNow(); // the WORLD clock: the worker's timers hold through a hitstop (R2.7)
    // Hitstop holds the WORLD (EXTERNAL-BASELINE #3). The knockback shove is a ONE-frame impulse, spent in
    // full by whichever frame drains it — draining it at a frozen scale would spend it at zero length and
    // the hit would never shove. So a frozen frame HOLDS it, and it lands the frame the freeze ends: the
    // blow connects, the world holds its breath, then the mob flies.
    if (delta > 0) drainKnockback(mobsQuery.entities, false, useGameStore.getState().getMobFloor);

    // S2-B2-pre-M2 perf (STATE-REVIEW-2026-06-10 #3): the AI bridge ticks at 15Hz, not render
    // rate. The mobsData rebuild (~20 fields × N mobs), the structured-clone postMessage, the
    // 81-cell aggro heightGrids and the reply ground-snap raycasts all drop from 60-120Hz to 15Hz
    // (4-8× cut; 120Hz ProMotion iPads no longer pay double). MobModel's render-side damp keeps
    // 15Hz authority updates reading as smooth motion. The worker receives the ACCUMULATED
    // seconds since the last tick (movement-speed parity). Each frame's delta is already capped (worldDelta), and a
    // tick takes at most one capped step and carries the rest, so the mobs get the same time the player walked.
    // (Knockback above stays render-rate — instant hit feel.)
    tickAccumRef.current += delta; // the AI clock stops with the world
    const tickDelta = takeTick(tickAccumRef, AI_TICK_SEC);
    if (tickDelta === 0) return;

    const store = useGameStore.getState();
    const getMobFloor = store.getMobFloor;
    const mobsData = mobsQuery.entities.filter(e => e && e.health > 0 && !e.isStatic).map(e => {
      let grids = { heightGrid: null, sightGrid: null };
      if (!e.passive && (e.isAggro || Number.isFinite(e.marchX))) {
        // The one grid framing (game/localPath.js, review #4 R5.1), of FLOORS as the mob's feet see them — a roof
        // over a column is not a wall in it (review #6, R7.1) — and the sight grid beside it, which keeps a wall's
        // true top where the floor says Infinity.
        grids = getMobFloor ? mobGridsAt(e.position.x, e.position.z, e.position.y - 0.5, getMobFloor, store.getMobGroundLevel) : { heightGrid: [], sightGrid: null };
      }
      return buildMobPayload(e, {
        speed: e.speed * (e.zoneSlowMult || 1) * spellSlowFactor(e, performance.now()), // zone slow + iceball spell-freeze (separate channels)
        ...grids,
      });
    });

    // The worker measures every sense and reach test from this point, and the combat stance reads the same one
    // (game/mobSenses.js mobSensePoint), so the two cannot disagree about which mobs can reach the player.
    const sense = playerSensePoint(camera, _sense);
    workerRef.current.postMessage({
      type: 'TICK',
      playerPos: [sense.x, sense.y, sense.z],
      now,
      delta: tickDelta,
      mobs: mobsData,
      // DECLARE determinism to the worker rather than letting it infer. A worker is its own module
      // realm, so isCaptureMode() is structurally unreachable inside ai.worker.js — its wander logic was
      // deterministic only because the early return above means this post never happens under capture.
      // That is an accident, not a guarantee: move that return and the nondeterminism returns silently,
      // inside a worker, where the visual harness would show it as an unexplained flapping frame. Null in
      // normal play, so mobs wander freely for real players.
      // DEAD UNTIL THE SUPPRESSION BECOMES SUBSTITUTION, and deliberately kept. The useFrame this
      // sits in early-returns on isCaptureMode() ~69 lines above, so this ternary has evaluated its
      // capture branch exactly zero times and always yields null. It is scaffolding for the
      // capture-clock work: the moment that early return is replaced by a seeded tick, the seed has
      // to already be here. Deleting it would mean re-deriving it later; leaving it undocumented
      // meant the next reader took it for working plumbing, which is how the CONSUMER of this seed
      // (the wander re-roll) shipped a constant sequence nobody could observe.
      captureSeed: isCaptureMode() ? CAPTURE_AI_SEED : null
    });
  });

  return null;
};
