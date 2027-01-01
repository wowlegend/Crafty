import { stepActs } from './secondAct.ts';
import { stepMenders } from './traitFight.ts';
import { playerFight } from '../fight/playerFight.ts';
import { useRef, useEffect } from 'react';
import type { Mob } from '../ecs/entity.ts';
import { useFrame, useThree } from '@react-three/fiber';
import type { Camera } from 'three';
import { useGameStore } from '../store/useGameStore';
import { mobsQuery } from '../ecs/world.ts';
import { cheering, hearVictories } from '../world/villageCheer.ts';
import { makeDay, MEETS, stepDay, type Day } from '../world/villageDay.ts';
import type { NeighbourRole } from '../world/hubLayout.ts';
import { currentBeat, PAYS } from '../night/questSpine.ts';
import { floorsFor, heightGridAt, snapMob } from '../game/localPath.ts';
import { floorUnderPoint, withBuilt } from '../game/mobFloor.ts';
import { strikesToApply, holdStagger } from '../game/perfectDodge.ts';
import { playerSensePoint } from './playerSensePoint.ts';
import { dryFor, staysAshore } from './shore.ts';

// The point the tick posts, and the one an arrow or a leap aims at: scratch, written in place.
const _sense = { x: 0, y: 0, z: 0 };
const _target = { x: 0, y: 0, z: 0 };

/** The player a mob's attack is meant for: this browser's (null), or a friend's record (net/players.js). */
const friendPrey = (attack: MobAttack) => players().find((p) => !p.self && p.id === attack.prey) ?? null;

const _days = new WeakMap<Mob, Day>(); // how far each neighbour is with theirs
const ROLES: readonly NeighbourRole[] = ['smith', 'merchant', 'guide', 'healer'];
const _four: Partial<Record<NeighbourRole, { e: Mob; day: Day }>> = {};
import { spellSlowFactor } from '../game/freeze.ts';
import AIWorker from '../workers/ai.worker.ts?worker';
import { sureWorker } from '../utils/sureWorker.ts';
import { drainKnockback } from '../game/shove.ts';
import { isSliding, stepSlides } from '../game/mobSlide.ts';
import { leaderNow, worldDelta, worldNow } from '../game/worldClock.ts';
import { takeTick } from '../game/frameStep.ts';
import { damageArgsForAttack } from '../game/mobDamage.ts';
import { castHazard } from '../game/mobHazards.ts';
import { kindOf } from '../game/mobMoves.ts';
import { makeChaseWays } from '../game/chaseWays.ts';
import { bloodMoonUp } from '../game/bloodMoon.ts';
import { GameMethods } from '../GameMethods.ts';
import { childAt } from '../game/heroes.ts';
import { DECOY, hunted, inHerLight, LOW, type Prey } from '../game/mobPrey.ts';
import type { GameState } from '../store/gameState.ts';
import type { Triple } from '../types/place.ts';
import { buildMobPayload, applyMobUpdate, type MindReply, type MindTick, type MobAttack } from '../game/mobStateSync.ts';
import { EVENTS, emit } from '../game/eventBus.ts';
import { noticeCry } from '../audio/voicePick.ts';
import { simSeed } from '../game/simRandom.ts';
import { depthOf } from '../game/dark.ts';
import { net } from '../net/role.ts';
import { inCompany, players } from '../net/players.ts';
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
  return !s.isDay && (bloodMoonUp(s) || s.nightCount >= 3) ? 3 + (s.siege ? depthOf(s.dark).turns : 0) : 2;
}

/** The ways to each player, and how each has moved since the last tick. */
const _ways = makeChaseWays({ slice: 800 });
const hunts = (e: Mob) => e.isAggro && e.health > 0 && !e.remote && e.missionFloor == null;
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
      const { type, now: asked, updates, attacks } = e.data;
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
          if (entity.health <= 0 || entity.remote || entity.missionSleeps) continue; // it lay down while the mind was at work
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
            applyMobUpdate(entity, update, asked);
            // A blow is throwing it (game/mobSlide.js): this reply was computed from where it stood before.
            if (isSliding(entity) || entity.gripped) { entity.position.x = slidX; entity.position.z = slidZ; }
            holdStagger(entity, worldNow()); // a reply from before a perfect dodge must not relight its windup (R8.1)
            if (refused.has(entity.id)) { // the world would not take its mark: it does not strike without one
              Object.assign(entity, { act: '', actPhase: '', windupUntil: 0, readyAt: worldNow() + 500 });
            }

            // The snap REFUSES a climb (review #4, R5.3/R5.6): every mover — the worker's chase or wander, a
            // knockback shove, the first aggro tick — lands here, so the wall rule holds for all of them. It snaps
            // to the FLOOR under the feet, not the column top — a roof or a canopy (review #6, R7.1).
            if (entity.gripped) entity.position.y = gripY; // held or thrown (powers/bodies.ts)
            else snapMob(entity, store.getMobFloor && dryFor(entity, floorsFor(entity, store.getMobFloor)), store.getMobGroundLevel, worldNow());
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

  // The village's four, whom the mind and every shove pass over, go about their day (world/villageDay.ts) and are set on the
  // ground wherever they stand.
  const npcProbeFrame = useRef(0);
  useEffect(hearVictories, []);
  useFrame((state, frameDelta) => {
    const delta = worldDelta(frameDelta); // hub NPCs hold through a hitstop like the rest of the world (R4.6)
    const store = useGameStore.getState();
    const t = leaderNow() / 1000; // one round, on every friend's screen
    const frame = npcProbeFrame.current++;
    const talks = !!(store.spineCard || store.showTradingInterface || store.showForge), people = players();
    for (const e of mobsQuery.entities) {
      if (!e?.isNPC || e.homeX === undefined || !e.role) continue;
      let day = _days.get(e);
      if (!day) { _days.set(e, day = makeDay()); _four[e.role] = { e, day }; }
      // Each friend is at their own place in the story, so with friends in it keeps nobody home: whoever walks up to a post is met there.
      const beat = inCompany() ? null : currentBeat(store.questSpine), meets = MEETS[e.role];
      stepDay(day, e, { t, dt: delta, isDay: store.isDay, people, waits: !!beat && PAYS[beat].giver === e.role, talks, mate: meets && _four[meets], cheers: cheering(ROLES.indexOf(e.role)) });
      // The floor under their feet (one under an awning stays under it, R7.1), asked as a point, every step or so and now and
      // then at rest: their ways brush the houses, whose columns are a wall to a body (world/groundIndex.ts).
      if (store.getMobGroundLevel && (day.gone > 0.12 || frame % 60 === 0)) {
        const floor = floorUnderPoint(store.getMobFloor, store.getMobGroundLevel, e.position.x, e.position.z, e.position.y);
        if (floor != null && Number.isFinite(floor)) { day.floor = floor + 0.5; day.gone = 0; }
      }
      if (Number.isFinite(day.floor)) e.position.y += (day.floor - e.position.y) * (1 - Math.exp(-9 * delta));
    }
  });

  useFrame((state, frameDelta) => {
    const delta = worldDelta(frameDelta); // 0 through a hitstop: the AI clock stops with the world (R2.6)
    if (!camera || !workerRef.current) return;
    const now = worldNow(); // the WORLD clock: the worker's timers hold through a hitstop (R2.7)
    // Hitstop holds the WORLD (EXTERNAL-BASELINE #3). The knockback shove is a ONE-frame impulse, spent in
    // full by whichever frame drains it — draining it at a frozen scale would spend it at zero length and
    // the hit would never shove. So a frozen frame HOLDS it, and it lands the frame the freeze ends: the
    // blow connects, the world holds its breath, then the mob flies.
    if (delta > 0) {
      drainKnockback(mobsQuery.entities, useGameStore.getState().getMobFloor);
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
    _ways.work();
    const tickDelta = takeTick(tickAccumRef, AI_TICK_SEC);
    if (tickDelta === 0) return;

    const store = useGameStore.getState();
    const { getMobFloor } = store;
    // The mind measures every sense and reach test from this point, and the combat stance reads the same one
    // (game/mobSenses.ts mobSensePoint), so the two cannot disagree about which mobs can reach the player.
    const sense = playerSensePoint(camera, _sense);
    const everyone = players();
    const awake = everyone.length > 1 ? everyone.filter((p) => p.alive && !p.away) : everyone;
    // Until their first fight is over a new player is shown how to fight, by what comes for them.
    const prey = hunted((awake.length ? awake : everyone).map((p) => withPace({ spared: childAt(p.hero) && store.hearthLit !== false && !store.crates?.first, id: p.id, x: p.self ? sense.x : p.x, y: p.self ? sense.y : p.y, z: p.self ? sense.z : p.z, low: (p.health ?? 1) < LOW, holds: p.self && playerFight.me.move?.clip === 'charge' && playerFight.me.ms > 160 }, tickDelta)));
    if (mobsQuery.entities.some(hunts)) _ways.update(prey, now, getMobFloor, store.getGroundRev?.());

    stepMenders();
    stepActs();
    // Nobody has come in from the title yet: what hunts waits where it stands, or a hero saved among monsters wakes in the midst of them.
    const nobodyYet = store.atTitle && !inCompany(), floors = getMobFloor && withBuilt(getMobFloor, store.worldBlocks);
    const lights = store.isDay === false ? everyone.filter((p) => p.alive && childAt(p.hero)) : [];
    const mobs = mobsQuery.entities.filter((e) => e && e.health > 0 && !e.isStatic && !e.remote && !e.missionSleeps && (e.passive || !nobodyYet)).map((e) => {
      const { x, y, z } = e.position;
      // One held or thrown (powers/bodies.ts), or whose body is still on its way (render/MobModel.tsx), or who sings, does nothing at all.
      const slow = e.gripped || e.unmade || e.sings ? 0 : spellSlowFactor(e, now) * inHerLight(e.position, lights), ashore = staysAshore(e, e.isAggro ? markOf(e, prey) : null);
      if (e.passive || !(e.isAggro || Number.isFinite(e.marchX))) return buildMobPayload(e, { slow, now });
      // Of FLOORS as its feet see them: a roof over a column is not a wall in it.
      const heightGrid = floors ? heightGridAt(x, z, y - FEET_M, dryFor(e, floorsFor(e, floors))) : [];
      // One that keeps to a height of its own (floorsFor), or out of the water, finds its own way: the shortest may be over the edge.
      const way = e.isAggro && e.missionFloor == null && !ashore ? _ways.step(e.prey ?? 0, x, z, y - FEET_M) : null;
      if (e.isAggro) lookFirst(e, prey, now, store.arrowFlies);
      return buildMobPayload(e, { slow, heightGrid, way, walled: walledOff(e, prey, getMobFloor), now });
    });

    const tick: MindTick = {
      type: 'TICK',
      playerPos: [sense.x, sense.y, sense.z],
      players: prey,
      now,
      shared: leaderNow(),
      delta: tickDelta,
      mobs,
      turns: turnsNow(store, mobsQuery.entities),
      night: store.isDay === false,
      // The worker is its own module realm, so the run's seed (game/simRandom.ts, `?seed=`) reaches its wander
      // re-roll only by message: a replayed seed then replays where an idle mob strolls, not only what spawned.
      wanderSeed: `sim:${simSeed()}`,
    };
    workerRef.current.postMessage(tick);
  });

  return null;
};
