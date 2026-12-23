import { useRef, useEffect } from 'react';
import type { Camera } from 'three';
import type { Mob } from '../ecs/entity.ts';
import type { GameState } from '../store/gameState.ts';
import type { Triple } from '../types/place.ts';
import { useFrame, useThree } from '@react-three/fiber';
import { useGameStore } from '../store/useGameStore';
import { mobsQuery } from '../ecs/world.ts';
import { isCaptureMode } from '../devtest/captureMode';
import { routinePositionInto, npcFollowT, turnToward } from '../game/npcRoutine.ts';
import { floorsFor, mobGridsAt, snapMob } from '../game/localPath.ts';
import { groundForMover } from '../game/mobFloor.ts';
import { strikesToApply, holdStagger, isHeld } from '../game/perfectDodge.ts';
import { isDefeated } from '../combat/targeting.ts';
import { playerSensePoint } from './playerSensePoint.ts';

// The point the tick posts, and the one an arrow or a leap aims at: scratch, written in place.
const _sense = { x: 0, y: 0, z: 0 };
const _target = { x: 0, y: 0, z: 0 };

/** The player a mob's attack is meant for: this browser's (null), or a friend's record (net/players.js). */
const friendPrey = (attack: MobAttack) => players().find((p) => !p.self && p.id === attack.prey) ?? null;

// Per-frame scratch + ground cadence for the ambient hub-NPC routine below: its lerp moves each NPC a few centimetres.
const _npcTarget = { x: 0, z: 0 };
const NPC_GREET_M = 4; // a neighbour stops and turns to a player this near
const NPC_GROUND_PROBE_EVERY = 10; // ~6Hz at 60fps, staggered per NPC
import { spellSlowFactor } from '../game/freeze.ts';
import AIWorker from '../workers/ai.worker.ts?worker';
import { drainKnockback } from '../game/captureRest.ts';
import { isSliding, leapAt, stepSlides } from '../game/mobSlide.ts';
import { worldDelta, worldNow } from '../game/worldClock.ts';
import { takeTick } from '../game/frameStep.ts';
import { damageArgsForAttack, mobLockoutKey } from '../game/mobDamage.ts';
import { buildMobPayload, applyMobUpdate, type MindReply, type MindTick, type MobAttack } from '../game/mobStateSync.ts';
import { EVENTS, emit } from '../game/eventBus.ts';
import { noticeVoice } from '../audio/voicePick.ts';
import { simSeed } from '../game/simRandom.ts';
import { net } from '../net/role.ts';
import { players } from '../net/players.ts';
import { pickPrey, type Prey } from '../game/mobPrey.ts';
import { LEAP_RANGE, canReach } from '../game/mobSenses.ts';
import { blowLands, feetOf, feetUnderEye } from '../combat/blowPath.ts';

// AIWorkerSystem: hands every mob to its mind in a worker 15 times a second and does what comes back (moves, blows, who it
// is after), spends the shoves on this thread, and walks the hub's people through their day.

/** The mind's rate, not the screen's (see the second useFrame below). */
const AI_TICK_SEC = 1 / 15;

// Enemy-presence audio: a single global cooldown so a whole siege turning aggro snarls ONCE, not 20x.
const AGGRO_GROWL_COOLDOWN_SEC = 2.5;
let _lastAggroGrowl = -Infinity;

/** A blow lands: on this browser's player, or on a friend, whose own browser holds their dodge, armour and health. */
function landBlow(attack: MobAttack, friend: ReturnType<typeof friendPrey>) {
  if (friend) { net.strike?.(friend.id, attack); return; }
  const store = useGameStore.getState();
  store.damagePlayer?.(...damageArgsForAttack(attack));
  store.playSpatialSound?.('attack', attack.position, 1.1, 15);
}

/** A leap comes down this far before its prey, and bites it if it is still this near. */
const LAND_SHORT_M = 1.2;
const LAND_BITE_M = 1.8;
/** The leaps that end this frame bite whoever still stands there. */
function landLeaps(camera: Camera, floorAt: GameState['getMobFloor']) {
  for (const e of mobsQuery.entities) {
    if (!e.pounce || isSliding(e)) continue;
    const attack = e.pounce;
    e.pounce = null;
    if (isDefeated(e) || e.gripped || isHeld(e, worldNow())) continue;
    const friend = friendPrey(attack);
    const p = friend ?? playerSensePoint(camera, _target);
    if (!canReach(p.x - e.position.x, p.y - e.position.y, p.z - e.position.z, LAND_BITE_M)) continue;
    if (!blowLands(floorAt, e.position, feetOf(e), p, feetUnderEye(p.y))) continue;
    attack.position = [e.position.x, e.position.y, e.position.z];
    landBlow(attack, friend);
  }
}

/** The mob's side of pickPrey, which reads a flat record: scratch. */
const _seeker = { x: 0, y: 0, z: 0, prey: 0, isAggro: false };
/** Past an archer's range nobody asks what stands in the way. */
const ARROW_M = 13;
/** Whether something solid keeps this mob from the player it would strike: an arrow, or past a blow's reach nobody asks. */
function walledOff(e: Mob, prey: readonly Prey[], store: GameState) {
  if (e.passive) return false;
  _seeker.x = e.position.x; _seeker.y = e.position.y; _seeker.z = e.position.z;
  _seeker.prey = e.prey ?? 0;
  _seeker.isAggro = e.isAggro;
  const p = pickPrey(_seeker, prey);
  const d = Math.hypot(p.x - e.position.x, p.z - e.position.z);
  if (e.type === 'skeleton') return d < ARROW_M && !!store.arrowFlies && !store.arrowFlies([_seeker.x, _seeker.y, _seeker.z], [p.x, p.y, p.z]);
  return d <= LEAP_RANGE && !blowLands(store.getMobFloor, e.position, feetOf(e), p, feetUnderEye(p.y));
}

export const AIWorkerSystem = () => {
  const tickAccumRef = useRef(0);
  const { camera } = useThree();
  const workerRef = useRef<Worker | null>(null);

  useEffect(() => {
    const worker = workerRef.current = new AIWorker();

    worker.onmessage = (e: MessageEvent<MindReply>) => {
      const { type, updates, attacks } = e.data;
      if (type === 'TICK_RESULT') {
        const store = useGameStore.getState();

        // Handle attacks — minus any from a mob the player's perfect dodge staggered after this reply was computed.
        const byId = (id: number) => mobsQuery.entities.find((ent) => ent.id === id);
        for (const attack of strikesToApply(attacks, byId, worldNow())) {
          const friend = friendPrey(attack);
          if (attack.type === 'projectile') {
            const p = friend ?? playerSensePoint(camera, _target);
            const at: Triple = [p.x, p.y, p.z];
            if (store.spawnEnemyProjectile?.(attack.position, at, { damage: attack.damage, key: mobLockoutKey(attack) })) net.arrow?.(attack.position, at, attack.id, attack.damage);
          } else if (attack.type === 'leap') {
            // Sprung at where its prey stands now: the blow is for the landing, so a step aside is a miss.
            const entity = byId(attack.id);
            if (!entity) continue;
            const p = friend ?? playerSensePoint(camera, _target);
            leapAt(entity, p.x, p.z, LAND_SHORT_M, worldNow());
            entity.pounce = attack;
          } else landBlow(attack, friend);
        }

        // Apply updates
        const entityMap = new Map<number, Mob>();
        for (const entity of mobsQuery.entities) {
          if (entity.health <= 0 || entity.remote) continue;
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
                store.playSpatialSound(noticeVoice(entity.type), [entity.position.x, entity.position.y, entity.position.z], 0.9, 22);
              }
            }
            // Position, heading, aggro and EVERY worker-owned state field, from the one list the payload
            // below also reads (game/mobStateSync.js). The growl above runs first because it needs the
            // OLD aggro value. windupUntil drives the render's charge pose; wanderRoll and the charge
            // latch only work if they come back next tick, which is what the shared list guarantees.
            const windupBefore = entity.windupUntil;
            const { x: slidX, y: gripY, z: slidZ } = entity.position;
            applyMobUpdate(entity, update);
            // A blow is throwing it (game/mobSlide.js): this reply was computed from where it stood before.
            if (isSliding(entity) || entity.gripped) { entity.position.x = slidX; entity.position.z = slidZ; }
            holdStagger(entity, worldNow()); // a reply from before a perfect dodge must not relight its windup (R8.1)

            // The snap REFUSES a climb (review #4, R5.3/R5.6): every mover — the worker's chase or wander, a
            // knockback shove, the first aggro tick — lands here, so the wall rule holds for all of them. It snaps
            // to the FLOOR under the feet, not the column top — a roof or a canopy (review #6, R7.1).
            if (entity.gripped) entity.position.y = gripY; // in Voidhand's hand, or thrown from it (arms/voidGrip.ts)
            else snapMob(entity, store.getMobFloor && floorsFor(entity, store.getMobFloor), store.getMobGroundLevel, worldNow());
            // A windup the stagger above has not cancelled, and not the one already winding: its voice plays at the mob.
            if ((entity.windupUntil ?? 0) > 0 && entity.windupUntil !== windupBefore) {
              emit(EVENTS.windupStart, entity.type, [entity.position.x, entity.position.y, entity.position.z], entity);
            }
          }
        }
      }
    };

    return () => worker.terminate();
  }, []);

  // M-AMBIENT.2: gentle ambient routine for the static hub NPCs (the AI worker + knockback skip them).
  // Each isNPC follows its routine (work at its post, a lap round it, home at night; game/npcRoutine.ts), stops and turns
  // to a player who comes near, and re-reads ground Y so it stays FLUSH even at the patrol extremes (the M-HUB float
  // class). Capture-suppressed -> NPCs freeze + don't even spawn in capture, so baselines are byte-stable.
  const npcProbeFrame = useRef(0);
  useFrame((state, frameDelta) => {
    const delta = worldDelta(frameDelta); // hub NPCs hold through a hitstop like the rest of the world (R4.6)
    const store = useGameStore.getState();
    const isDay = store.isDay;
    const seconds = worldNow() / 1000;
    const capture = isCaptureMode();
    // SNAP, do not stop. Under capture this used to `return` before the lerp, which freezes each NPC
    // wherever it happened to be -- and capture is entered after a boot of run-dependent length, so the
    // frozen pose is itself run-dependent. A capture guard must RESET TO A DECLARED VALUE. This is a
    // no-op today (SpawnerSystem never spawns the hub NPCs under capture, so the query is empty), which
    // is exactly why it was safe to leave wrong and why fixing it costs no baseline.
    const frame = npcProbeFrame.current++;
    const player = store.playerPosition;
    const follow = npcFollowT(delta); // per SECOND, not per frame: the pace no longer depends on the refresh rate
    let i = 0;
    for (const e of mobsQuery.entities) {
      if (!e?.isNPC || e.homeX === undefined || e.homeZ === undefined) continue;
      routinePositionInto(_npcTarget, e.homeX, e.homeZ, seconds, isDay);
      if (capture) {
        e.position.x = _npcTarget.x;
        e.position.z = _npcTarget.z;
      } else {
        const px = player ? player.x - e.position.x : 0;
        const pz = player ? player.z - e.position.z : 0;
        e.met = !!player && px * px + pz * pz < NPC_GREET_M * NPC_GREET_M;
        let face = e.met ? Math.atan2(px, pz) : e.facing ?? 0;
        if (!e.met) {
          const dx = _npcTarget.x - e.position.x;
          const dz = _npcTarget.z - e.position.z;
          e.position.x += dx * follow;
          e.position.z += dz * follow;
          if (dx * dx + dz * dz > 0.01) face = Math.atan2(dx, dz);
        }
        e.rotation = turnToward(e.rotation, face, Math.min(1, delta * 4));
      }
      // At a 0.04 lerp an NPC moves a few centimetres a frame, so asking every frame answers the same question sixty
      // times a second. Staggered by index so the four hub NPCs do not all ask on the same frame.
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
    if (delta > 0) {
      drainKnockback(mobsQuery.entities, false, useGameStore.getState().getMobFloor);
      stepSlides(mobsQuery.entities, delta, useGameStore.getState().getMobFloor);
      landLeaps(camera, useGameStore.getState().getMobFloor);
    }

    // S2-B2-pre-M2 perf (STATE-REVIEW-2026-06-10 #3): the AI bridge ticks at 15Hz, not render
    // rate. The mobsData rebuild (~20 fields × N mobs), the structured-clone postMessage, the
    // 81-cell aggro heightGrids and the reply ground snaps all drop from 60-120Hz to 15Hz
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
    // The worker measures every sense and reach test from this point, and the combat stance reads the same one
    // (game/mobSenses.js mobSensePoint), so the two cannot disagree about which mobs can reach the player.
    const sense = playerSensePoint(camera, _sense);
    const everyone = players();
    const awake = everyone.length > 1 ? everyone.filter((p) => p.alive && !p.away) : everyone;
    const prey = (awake.length ? awake : everyone).map((p) => (p.self ? { id: p.id, x: sense.x, y: sense.y, z: sense.z } : { id: p.id, x: p.x, y: p.y, z: p.z }));
    const mobsData = mobsQuery.entities.filter(e => e && e.health > 0 && !e.isStatic && !e.remote).map(e => {
      let grids: Omit<Parameters<typeof buildMobPayload>[1], 'speed'> = { heightGrid: null, sightGrid: null };
      if (!e.passive && (e.isAggro || Number.isFinite(e.marchX))) {
        // The one grid framing (game/localPath.js, review #4 R5.1), of FLOORS as the mob's feet see them — a roof
        // over a column is not a wall in it (review #6, R7.1) — and the sight grid beside it, which keeps a wall's
        // true top where the floor says Infinity.
        grids = getMobFloor ? mobGridsAt(e.position.x, e.position.z, e.position.y - 0.5, floorsFor(e, getMobFloor), store.getMobGroundLevel) : { heightGrid: [], sightGrid: null };
      }
      const walled = walledOff(e, prey, store);
      if (walled) e.walledAt = now;
      return buildMobPayload(e, {
        speed: e.speed * (e.zoneSlowMult || 1) * spellSlowFactor(e, now), // zone slow + iceball spell-freeze (separate channels)
        ...grids,
        walled,
      });
    });

    const tick: MindTick = {
      type: 'TICK',
      playerPos: [sense.x, sense.y, sense.z],
      players: prey,
      now,
      delta: tickDelta,
      mobs: mobsData,
      // The worker is its own module realm, so the run's seed (game/simRandom.js, `?seed=`) reaches its wander
      // re-roll only by message: a replayed seed then replays where an idle mob strolls, not only what spawned.
      wanderSeed: `sim:${simSeed()}`,
    };
    workerRef.current.postMessage(tick);
  });

  return null;
};
