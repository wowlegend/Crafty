import { useRef, useEffect } from 'react';
import type { Mob } from '../ecs/entity.ts';
import { useFrame, useThree } from '@react-three/fiber';
import type { Camera } from 'three';
import { useGameStore } from '../store/useGameStore';
import { mobsQuery } from '../ecs/world.ts';
import { isCaptureMode } from '../devtest/captureMode';
import { routinePositionInto, npcFollowT, turnToward } from '../game/npcRoutine.ts';
import { floorsFor, heightGridAt, snapMob } from '../game/localPath.ts';
import { floorUnderPoint } from '../game/mobFloor.ts';
import { strikesToApply, holdStagger } from '../game/perfectDodge.ts';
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
import { sureWorker } from '../utils/sureWorker.ts';
import { drainKnockback } from '../game/captureRest.ts';
import { isSliding, stepSlides } from '../game/mobSlide.ts';
import { leaderNow, worldDelta, worldNow } from '../game/worldClock.ts';
import { takeTick } from '../game/frameStep.ts';
import { damageArgsForAttack } from '../game/mobDamage.ts';
import { castHazard } from '../game/mobHazards.ts';
import { kindOf } from '../game/mobMoves.ts';
import { makeChaseWays } from '../game/chaseWays.ts';
import { bloodMoonUp } from '../game/bloodMoon.ts';
import { GameMethods } from '../GameMethods.ts';
import { DECOY } from '../game/mobPrey.ts';
import type { Prey } from '../game/mobPrey.ts';
import type { GameState } from '../store/gameState.ts';
import type { Triple } from '../types/place.ts';
import { buildMobPayload, applyMobUpdate, type MindReply, type MindTick, type MobAttack } from '../game/mobStateSync.ts';
import { EVENTS, emit } from '../game/eventBus.ts';
import { noticeCry } from '../audio/voicePick.ts';
import { simSeed } from '../game/simRandom.ts';
import { net } from '../net/role.ts';
import { players } from '../net/players.ts';
import { blowLands, feetOf, feetUnderEye } from '../combat/blowPath.ts';

// AIWorkerSystem: hands every mob to its mind in a worker 15 times a second and does what comes back (moves, blows, who it
// is after), spends the shoves on this thread, and walks the hub's people through their day.

/** The mind's rate, not the screen's (see the second useFrame below). */
const AI_TICK_SEC = 1 / 15;

/** How many monsters attack one player at a time: the rest circle and wait. Later nights press harder, and an arena, where a
 *  player went to fight (`missionFloor`: the Ember Rift's own), hardest of all once it is full. */
function turnsNow(s: GameState, mobs: readonly Mob[]) {
  let arena = 0;
  for (const e of mobs) if (e.missionFloor != null && e.health > 0) arena += 1;
  if (arena) return arena > 6 ? 4 : 3;
  return !s.isDay && (bloodMoonUp(s) || s.nightCount >= 3) ? 3 : 2;
}

/** The ways to each player, and how each has moved since the last tick. */
const _ways = makeChaseWays();
const _moved = new Map<number, { x: number; z: number; vx: number; vz: number }>();
/** Player `p` with their pace, metres a second, eased over a few ticks: what an archer leads by. */
function withPace(p: Prey, dt: number): Prey {
  const was = _moved.get(p.id);
  const now = was ?? { x: p.x, z: p.z, vx: 0, vz: 0 };
  const leapt = was ? Math.hypot(p.x - was.x, p.z - was.z) > 40 * dt + 1 : true; // a blink or a respawn is no pace
  now.vx = leapt ? 0 : now.vx + ((p.x - now.x) / dt - now.vx) * 0.5;
  now.vz = leapt ? 0 : now.vz + ((p.z - now.z) / dt - now.vz) * 0.5;
  now.x = p.x;
  now.z = p.z;
  _moved.set(p.id, now);
  return { ...p, vx: now.vx, vz: now.vz };
}

/** Past this nobody asks whether a wall stands between: no blow and no body thrown lands from there. */
const NEAR_M = 8;
/** Who it goes for, or the likeness that has its eye. */
const markOf = (e: Mob, prey: readonly Prey[]) => (e.prey === DECOY && e.lureAt) || (prey.find((q) => q.id === (e.prey ?? 0)) ?? prey[0]);
/** Whether something solid keeps this mob's blows from the player it goes for. */
function walledOff(e: Mob, prey: readonly Prey[], floorAt: GameState['getMobFloor']) {
  const p = markOf(e, prey);
  return Math.hypot(p.x - e.position.x, p.z - e.position.z) <= NEAR_M && !blowLands(floorAt, e.position, feetOf(e), p, feetUnderEye(p.y));
}

/** An archer about to draw at a player its arrow would not reach comes round for a moment first. */
function lookFirst(e: Mob, prey: readonly Prey[], now: number, arrowFlies: GameState['arrowFlies']) {
  if (!arrowFlies || e.act || (e.readyAt || 0) > now || kindOf(e.type).pool !== 'ranged') return;
  const p = markOf(e, prey), { x, y, z } = e.position;
  if (Math.hypot(p.x - x, p.z - z) <= kindOf(e.type).moves.shoot.to && !arrowFlies([x, y, z], [p.x, p.y, p.z])) e.blindUntil = now + LOOK_MS;
}

const FEET_M = 0.5; // a mob's origin over its feet
const HAND_M = 1; // where a thrown fire leaves it, over its origin
const EYE_M = 1.6; // a player's eye over their feet
const BLIND_MS = 2500;
const LOOK_MS = 300;

/** Put one attack into the world. False when it could not be: the mark had no room, or no ground. */
function strike(attack: MobAttack, mob: Mob, camera: Camera): boolean {
  const store = useGameStore.getState();
  const friend = friendPrey(attack);
  const { id, damage, position, at, r, warnMs, ttlMs } = attack;
  if (attack.type === 'melee') {
    if (attack.prey === DECOY) GameMethods.powers?.fooled(position);
    else if (friend) net.strike?.(friend.id, attack); // their browser holds their dodge, their armour and their health
    else {
      store.damagePlayer?.(...damageArgsForAttack(attack));
      store.playSpatialSound?.('attack', position, 1.1, 15);
    }
    return true;
  }
  if (attack.type === 'leap') {
    mob.toss = { at: worldNow(), h: attack.lift ?? 1, ms: attack.ms ?? 400 };
    store.playSpatialSound?.('swing', position, 0.7, 14);
    return true;
  }
  if (!at) return true;
  const eye = friend ?? playerSensePoint(camera, _target);
  if (attack.type === 'projectile') {
    const to: Triple = [at[0], eye.y, at[1]], shot = { damage, owner: id };
    if (store.spawnEnemyProjectile?.(position, to, shot)) net.arrow?.(position, to, shot);
    else mob.blindUntil = worldNow() + BLIND_MS;
    return true;
  }
  const feet = position[1] - FEET_M;
  const [x, z] = at;
  if (attack.type === 'slam') return !!castHazard({ kind: 'slam', x, y: feet, z, r, warnMs, damage, owner: id });
  if (attack.type === 'line') return !!castHazard({ kind: 'line', x, y: feet, z, r, warnMs, owner: id, from: [position[0], feet, position[2]] });
  if (attack.type === 'lob') {
    castHazard({ kind: 'lob', x, y: eye.y - EYE_M, z, r, warnMs, ttlMs, damage, owner: id, from: [position[0], position[1] + HAND_M, position[2]] });
    store.playSpatialSound?.('magicCast', position, 0.7, 18);
  }
  return true;
}

export const AIWorkerSystem = () => {
  const tickAccumRef = useRef(0);
  const { camera } = useThree();
  const workerRef = useRef<Worker | null>(null);

  useEffect(() => {
    const worker = workerRef.current = sureWorker(() => new AIWorker(), false);

    worker.onmessage = (e: MessageEvent<MindReply>) => {
      const { type, updates, attacks } = e.data;
      if (type === 'TICK_RESULT') {
        const store = useGameStore.getState();

        // Minus any from a mob the player's perfect dodge staggered after this reply was computed.
        const byId = (id: number) => mobsQuery.entities.find((ent) => ent.id === id);
        const refused = new Set<number>();
        for (const attack of strikesToApply(attacks, byId, worldNow())) {
          const mob = byId(attack.id);
          if (mob && !strike(attack, mob, camera)) refused.add(attack.id);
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
            // hostile notice you before it reaches you.
            if (!entity.passive && !entity.isAggro && update.isAggro && store.playSpatialSound) {
              const cry = noticeCry(entity.type, performance.now());
              if (cry) store.playSpatialSound(cry, [entity.position.x, entity.position.y, entity.position.z], 0.9, 22);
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
            if (refused.has(entity.id)) { // the world would not take its mark: it does not strike without one
              Object.assign(entity, { act: '', actPhase: '', windupUntil: 0, readyAt: worldNow() + 500 });
            }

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
    const seconds = leaderNow() / 1000; // one round, on every friend's screen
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
      routinePositionInto(_npcTarget, e.homeX, e.homeZ, seconds, isDay, e.roam);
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
        // The floor under its feet (a hub NPC under an awning stays under it, R7.1), asked as a point: the patrol is
        // scripted, not stepped, and brushes the houses, whose columns are a wall to a body (world/groundIndex.js).
        const gy = floorUnderPoint(store.getMobFloor, store.getMobGroundLevel, e.position.x, e.position.z, e.position.y);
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
    const { getMobFloor } = store;
    // The mind measures every sense and reach test from this point, and the combat stance reads the same one
    // (game/mobSenses.ts mobSensePoint), so the two cannot disagree about which mobs can reach the player.
    const sense = playerSensePoint(camera, _sense);
    const everyone = players();
    const awake = everyone.length > 1 ? everyone.filter((p) => p.alive && !p.away) : everyone;
    const prey = (awake.length ? awake : everyone).map((p) => withPace({ id: p.id, x: p.self ? sense.x : p.x, y: p.self ? sense.y : p.y, z: p.self ? sense.z : p.z }, tickDelta));
    _ways.update(prey, now, getMobFloor, store.getGroundRev?.());

    const mobs = mobsQuery.entities.filter((e) => e && e.health > 0 && !e.isStatic && !e.remote).map((e) => {
      const { x, y, z } = e.position;
      // A zone's slow and a spell's; and one in Voidhand's hand, or thrown from it, does nothing at all.
      const slow = e.gripped ? 0 : (e.zoneSlowMult || 1) * spellSlowFactor(e, now);
      if (e.passive || !(e.isAggro || Number.isFinite(e.marchX))) return buildMobPayload(e, { slow, now });
      // Of FLOORS as its feet see them: a roof over a column is not a wall in it.
      const heightGrid = getMobFloor ? heightGridAt(x, z, y - FEET_M, floorsFor(e, getMobFloor)) : [];
      // One that keeps to a height of its own (floorsFor) finds its own way: the shortest may be over the edge.
      const way = e.isAggro && e.missionFloor == null ? _ways.step(e.prey ?? 0, x, z, y - FEET_M) : null;
      if (e.isAggro) lookFirst(e, prey, now, store.arrowFlies);
      return buildMobPayload(e, { slow, heightGrid, way, walled: walledOff(e, prey, getMobFloor), now });
    });

    const tick: MindTick = {
      type: 'TICK',
      playerPos: [sense.x, sense.y, sense.z],
      players: prey,
      now,
      delta: tickDelta,
      mobs,
      turns: turnsNow(store, mobsQuery.entities),
      // The worker is its own module realm, so the run's seed (game/simRandom.ts, `?seed=`) reaches its wander
      // re-roll only by message: a replayed seed then replays where an idle mob strolls, not only what spawned.
      wanderSeed: `sim:${simSeed()}`,
    };
    workerRef.current.postMessage(tick);
  });

  return null;
};
