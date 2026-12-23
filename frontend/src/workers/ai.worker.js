// Web Worker for AI Pathfinding and Aggro Logic
//
// THIS WORKER IMPORTS. It used to hand-maintain inline COPIES of three pure modules, each justified by a
// comment saying "this classic Worker cannot import", with regex "sync gates" pinning the copies to the
// originals. The premise was false: src/world/terrain.worker.js imports ten modules and has since the
// world spec-ladder. The only real difference was the construction site — Terrain used Vite's `?worker`
// import while AIWorkerSystem used `new Worker(new URL(...))`. Vite bundles the worker either way.
//
// Worse than unnecessary, the mirrors were unguarded: the sync gates asserted that certain regexes were
// PRESENT in each file, never that the two implementations AGREE. A differential fuzz against a
// deliberately-drifted copy produced 21,655 behavioural mismatches out of 200,000 randomized grids and
// all four gate assertions stayed green. A mirror whose guard cannot see drift is strictly worse than no
// mirror: it carries the maintenance cost AND the false assurance.
//
// So the copies are gone and the modules are imported directly. The pure modules keep their behavioural
// tests; the gates now assert the IMPORT (a syntactic anchor gate-shape.mjs can verify is not merely
// satisfied by a comment) rather than pinning duplicated source text.
import { hasLineOfSight } from '../game/mobLineOfSight.js';
import { attackPhase } from '../game/attackTelegraph.js';
import { steerGoalCell } from '../game/mobSteering.js';
import { rollWander } from '../game/mobWander.js';
import { findLocalPath, clampMove, CLIMBERS, gridOrigin, cellOf, cellCentre } from '../game/localPath.js';
import { isStaggered } from '../game/perfectDodge.js';
import { dist3D, withinSense, canReach, LEAP_RANGE } from '../game/mobSenses.js';
import { movementGoal, chaseSpeedMult, holdsStandoff, SHOULDER_CHARGE_SPEED } from '../game/mobMovement.js';
import { archetypeFor, senseFor, marching } from '../game/mobArchetypes.js';
import { pickPrey } from '../game/mobPrey.js';

// PURE per-key stream factory only. Importing the module's FLAG would be meaningless here: a worker is
// its own module realm, so isCaptureMode() would read a separate binding that is permanently false.

// The local 9x9 A* lives in game/localPath.js (findLocalPath), with the step rule Step 4 enforces (QUEUE P1).

// 2D Line-Of-Sight height check on a local 9x9 height grid
// hasLineOfSight now IMPORTS game/mobLineOfSight.js (see the header) instead of mirroring it.

self.onmessage = function(e) {
  if (e.data.type === 'TICK') {
    const { playerPos, now, delta, mobs } = e.data;
    // The run's seed comes by message (systems/AIWorkerSystem.jsx): this realm has its own copy of every module, so
    // game/simRandom.js here would hold a fresh seed of its own. Null, as some gates send, wanders on Math.random.
    const wanderSeed = e.data.wanderSeed ?? null;
    // B4: the Y is no longer elided. It was always being SENT and thrown away here, under a comment saying
    // "the mob brain reasons on the XZ plane only" — which is exactly why pillaring up, walling in or going
    // underground gave zero protection and building was strategically pointless.
    // With friends in the world each mob goes for one of them (game/mobPrey.js); alone, `playerPos` is the one there is.
    const players = e.data.players || [{ id: 0, x: playerPos[0], y: playerPos[1], z: playerPos[2] }];
    
    // E3: aggro / melee / cooldown / leash are now PER-TYPE (game/mobArchetypes.js), resolved inside the
    // mob loop below. The defaults in that table are these exact numbers, so an undesigned type plays
    // byte-identically to before and only moss_brute / skitterling / duskhound change.
    const ARCHERY_RANGE = 12;
    const ROUND_A_WALL_MS = 3000;
    const PACK_ALERT_RADIUS_SQ = 144; // 12 units squared
    
    const updates = [];
    const attacks = [];
    
    // --- Step 1: Pack Alert Mechanics ---
    // If any mob is actively aggroed on the player, trigger nearby pack mobs within 12 units
    const activelyAggroed = mobs.filter(m => !m.passive && m.isAggro);
    if (activelyAggroed.length > 0) {
      for (let i = 0; i < mobs.length; i++) {
        const entity = mobs[i];
        if (entity.passive || entity.isAggro) continue;
        
        for (const aggroed of activelyAggroed) {
          const dx = aggroed.x - entity.x;
          const dz = aggroed.z - entity.z;
          if (dx * dx + dz * dz < PACK_ALERT_RADIUS_SQ) {
            entity.isAggro = true;
            break;
          }
        }
      }
    }
    
    // --- Step 2: Individual Mob State & Movement Pathfinding Solver ---
    for (let i = 0; i < mobs.length; i++) {
      const entity = mobs[i];
      let {
        id, passive, x, y, z, targetX, targetZ, isMoving, isAggro,
        lastAttackTime, windupUntil, damage, type, moveTimer, speed, rotation, health, maxHealth, heightGrid, sightGrid,
        wanderRoll, walled = false, walledAt = 0,
        chargeX = 0, chargeZ = 0, chargeAt = 0, chargeReadyAt = 0,
      } = entity;
      let charging = false; // the shoulder charge is under way this tick (game/mobMovement.js)
      const staggered = isStaggered(entity, now);
      let pendingAttack = null; // M2 #4: what this mob WOULD strike this tick (gated through the windup below)

      const { id: prey, x: playerX, y: playerY, z: playerZ } = pickPrey(entity, players);
      const dx = playerX - x;
      const dy = playerY - y;
      const dz = playerZ - z;
      // B4: SENSING is 3D and REACHING adds a vertical clamp (game/mobSenses.js). Every decision that used
      // the old XZ-only distance now asks one of those two questions instead, so the flat number is gone
      // entirely — eslint's no-unused-vars confirmed no site still wants it. MOVEMENT is unaffected: mobs
      // steer by setting targetX/targetZ to the player's XZ, which never consulted this value.
      const distToPlayer3D = dist3D(dx, dy, dz);
      // E3: this mob's behaviour profile. Ten silhouettes shared three behaviour arms, so five hostiles
      // were the same creature in different meshes — the moss brute looked like a tank and played like a
      // zombie. Undesigned types resolve to the former module-scope constants exactly.
      const archetype = archetypeFor(type);
      const { meleeRange: MELEE_RANGE, attackCooldown: ATTACK_COOLDOWN, verticalReach: VERTICAL_REACH_T,
              movement: MOVEMENT } = archetype;
      const { aggroRange: AGGRO_RANGE, leashMult: LEASH_MULT } = senseFor(archetype, marching(entity), entity.routed === true);
      
      // Aggro transition (+ de-aggro leash): a chased mob drops aggro once the player gets past
      // 1.5x aggro range, so it stops pursuing across the whole map and falls back to wandering below.
      // B4: SENSING is 3D. A mob forty blocks underground should not notice a player on the surface.
      // B4b: a windup must never be BANKED across an engagement. attackPhase() is only called inside the
      // `if (isAggro)` block below, so a mob that de-aggros mid-windup freezes `windupUntil` at a past
      // timestamp; when it re-engages, `now >= windupUntil` is already true and the very first tick returns
      // 'strike' — an instant blow with no telegraph to read and no window to dodge. The ~380ms windup IS
      // the fairness contract of the attack, so a banked one is worse than no telegraph at all.
      //
      // Cleared on the RISING EDGE, not only on de-aggro. Clearing on de-aggro alone was my first fix and
      // the gate caught it: these are `else if` branches, so a mob that arrives already carrying a stale
      // windup (state restored, or it left and returned without this tick ever running the de-aggro arm)
      // never passes through that branch and cashes the banked swing anyway. Resetting when aggro goes
      // false -> true is the state-machine-correct place: a fresh engagement gets a fresh telegraph,
      // however the mob got here.
      const wasAggro = isAggro;
      if (!passive && withinSense(dx, dy, dz, AGGRO_RANGE)) {
        isAggro = true;
      } else if (isAggro && distToPlayer3D > AGGRO_RANGE * LEASH_MULT) {
        isAggro = false;
        windupUntil = 0; // drop the half-charged swing on the way out, so nothing idles mid-coil
      }
      if (!wasAggro && isAggro) windupUntil = 0;
      
      let isCoverSeeking = false;
      if (isAggro) {
        // AI State Tree - Cover seeking behavior tree selection
        if (!entity.stands && health < maxHealth * 0.25 && heightGrid && heightGrid.length === 81) {
          // The one grid framing (game/localPath.js, review #4 R5.1): cells are the columns the snap probes.
          const startXGrid = gridOrigin(x);
          const startZGrid = gridOrigin(z);
          
          const relPlayerX = cellOf(playerX, startXGrid);
          const relPlayerZ = cellOf(playerZ, startZGrid);
          
          let bestCoverX = -1;
          let bestCoverZ = -1;
          let minCoverDistSq = 999;
          
          for (let cz = 0; cz < 9; cz++) {
            for (let cx = 0; cx < 9; cx++) {
              if (cx === 4 && cz === 4) continue;
              if (cx === relPlayerX && cz === relPlayerZ) continue;
              
              const hIdx = cx + cz * 9;
              const ch = heightGrid[hIdx];
              const hDiffFromMob = Math.abs(ch - y);
              if (hDiffFromMob > 2.0) continue;
              
              const inLOS = hasLineOfSight(sightGrid || heightGrid, cx, cz, relPlayerX, relPlayerZ); // true column tops where the floor is Infinity (localPath.js sightGridAt)
              if (!inLOS) {
                const dxCenter = cx - 4;
                const dzCenter = cz - 4;
                const distSq = dxCenter * dxCenter + dzCenter * dzCenter;
                if (distSq < minCoverDistSq) {
                  minCoverDistSq = distSq;
                  bestCoverX = cx;
                  bestCoverZ = cz;
                }
              }
            }
          }
          
          if (bestCoverX !== -1 && bestCoverZ !== -1) {
            targetX = cellCentre(bestCoverX, startXGrid);
            targetZ = cellCentre(bestCoverZ, startZGrid);
            isMoving = true;
            isCoverSeeking = true;
            
            const targetGridX = Math.max(0, Math.min(8, bestCoverX));
            const targetGridZ = Math.max(0, Math.min(8, bestCoverZ));
            
            const path = findLocalPath(heightGrid, 4, 4, targetGridX, targetGridZ);
            if (path && path.length > 1) {
              const nextNode = path[1];
              targetX = cellCentre(nextNode[0], startXGrid);
              targetZ = cellCentre(nextNode[1], startZGrid);
            }
          }
        }

        if (isCoverSeeking) {
          // If seeking cover, steer towards target cover point. A shoulder charge committed before the brute
          // broke off is DROPPED: left latched, it resumed toward its old overshoot point once cover-seeking
          // ended, or went straight into a winded recovery it never earned (review 2026-09-22).
          chargeAt = 0;
        } else if (type === 'skeleton') {
          // Archery Logic: Maintain tactical range. B4: engagement distance is 3D — an archer forty blocks
          // below you is not "in range", and kiting away from a player it cannot reach is pointless.
          // Shooting UP or DOWN within range stays legal; that is a fair ranged threat against a wall.
          if (walled || distToPlayer3D > ARCHERY_RANGE) {
            // Close in, and come round what stands in an arrow's way.
            targetX = playerX;
            targetZ = playerZ;
            isMoving = true;
          } else if (distToPlayer3D < 8 && now - walledAt > ROUND_A_WALL_MS) {
            // Retreat: Walk away from player. One just come round a wall looses from there first, or it would back off
            // behind it again, for ever.
            targetX = x - dx;
            targetZ = z - dz;
            isMoving = true;
          } else {
            // Stop and shoot arrows
            isMoving = false;
            if (now - lastAttackTime > ATTACK_COOLDOWN + 500) {
              pendingAttack = { id, type: 'projectile', damage, position: [x, y, z] };
            }
          }
        } else if (type === 'spider') {
          // Leaping / Charging Logic. A wall between them stops the leap and the bite (combat/blowPath.ts): it climbs over.
          isMoving = true;
          targetX = playerX;
          targetZ = playerZ;
          // B4: a leap may cover as much height as it does ground — a spider springing up a 6-block face is
          // a fair threat and keeps a low wall from being an auto-win. A swing may not.
          if (!walled && canReach(dx, dy, dz, LEAP_RANGE, LEAP_RANGE) && now - lastAttackTime > ATTACK_COOLDOWN + 1000) {
            pendingAttack = { id, type: 'leap', damage, position: [x, y, z] };
          } else if (!walled && canReach(dx, dy, dz, MELEE_RANGE, VERTICAL_REACH_T) && now - lastAttackTime > ATTACK_COOLDOWN) {
            pendingAttack = { id, type: 'melee', damage, position: [x, y, z] };
          }
        } else {
          // Standard Melee (Zombie & Bosses). B4: this is THE line that made building pointless — a zombie
          // 200 blocks below you, one block away horizontally, was inside MELEE_RANGE and swung.
          //
          // C5/Q25: the APPROACH is now archetype data rather than one hardcoded beeline. `movementGoal`
          // returns the player position unchanged for 'beeline' and for any unnamed movement, so every
          // type that has not been designed yet walks exactly as it did before this line existed.
          //
          // The charge (R1.2) is LATCHED state carried across ticks in chargeX/Z/At/ReadyAt, round-tripped by
          // game/mobStateSync.js. BRACE and RECOVER stand still; RECOVER also does not swing — that winded
          // window after a dodged charge is the whole point of dodging it.
          const goal = movementGoal(MOVEMENT, {
            x, z, playerX, playerZ, id, now,
            charge: { x: chargeX, z: chargeZ, at: chargeAt, readyAt: chargeReadyAt },
          });
          targetX = goal.targetX;
          targetZ = goal.targetZ;
          ({ x: chargeX, z: chargeZ, at: chargeAt, readyAt: chargeReadyAt } = goal.charge);
          charging = goal.phase === 'charge';
          const winded = goal.phase === 'recover';
          isMoving = goal.phase !== 'brace' && !winded;
          // The brace is the TELL: plant and face the committed line, so a player reads where it will run.
          if (goal.phase === 'brace') rotation = Math.atan2(chargeX - x, chargeZ - z);
          if (!winded && !walled && canReach(dx, dy, dz, MELEE_RANGE, VERTICAL_REACH_T) && now - lastAttackTime > ATTACK_COOLDOWN) {
            pendingAttack = { id, type: 'melee', damage, position: [x, y, z] };
          }
        }

        // M2 #4 attack telegraph — now the IMPORTED game/attackTelegraph.js state machine, not a copy of
        // it. Defers the strike behind a ~380ms windup and re-evaluates intent at strike time, so dodging
        // out of range during the windup whiffs the attack (the readability + fairness win).
        // PERFECT DODGE (game/perfectDodge.js): a staggered mob neither strikes nor winds up — the main thread
        // stamps staggerUntil (world clock, the same `now`) when the player dodges into its strike.
        if (staggered) { pendingAttack = null; windupUntil = 0; }
        const phase = attackPhase(now, windupUntil, !!pendingAttack);
        windupUntil = phase.windupUntil;
        if (phase.action === 'strike') { attacks.push({ ...pendingAttack, prey }); lastAttackTime = now; }
        // 'cancel' = dodged during the windup -> whiff. 'charge'/'windup'/'idle' = nothing to emit.
        
        // --- Step 3: Voxel Height-Aware 3D A* Path Steering ---
        // If we have a local height grid from the main thread, steer around blocks
        if (isMoving && !isCoverSeeking && heightGrid && heightGrid.length === 81) {
          // The TACTICAL target's cell in the mob-centered 9x9 grid, via the IMPORTED
          // game/mobSteering.js. It MUST resolve from the (targetX,targetZ) the mob decided above — NOT
          // the player — or Step-3 overrides a retreating archer's kite target and re-steers it back into
          // melee, and the archer never kites. Chasers are unaffected: their targetX/Z equal playerX/Z.
          const { gx: targetGridX, gz: targetGridZ } = steerGoalCell(targetX, targetZ, x, z);

          // The grid origin, needed below to map the chosen path node back into world space: the SAME framing
          // steerGoalCell and AIWorkerSystem's grid builder use (gridOrigin, game/localPath.js) — if they ever
          // disagree the mob steers toward a cell offset from the one A* solved for (review #4, R5.1).
          const startXGrid = gridOrigin(x);
          const startZGrid = gridOrigin(z);
          
          // Run 3D A* from center cell (4, 4) to target grid cell
          const path = findLocalPath(heightGrid, 4, 4, targetGridX, targetGridZ);
          
          if (path && path.length > 1) {
            // Steer towards the next immediate path node
            const nextNode = path[1];
            const nextWorldX = cellCentre(nextNode[0], startXGrid);
            const nextWorldZ = cellCentre(nextNode[1], startZGrid);
            
            // Adjust tactical targets to center of the designated coordinate cell
            targetX = nextWorldX;
            targetZ = nextWorldZ;
          }
        }
      } else {
        // Wandering logic for idle/passive mobs
        isAggro = false;
        chargeAt = 0; // a charge does not survive losing the player; a later engagement starts fresh
        moveTimer -= delta;
        if (entity.marchX != null && entity.marchZ != null) {
          // A siege marcher's idle goal is its anchor, which the main thread's director moves (night/siegeRun.js).
          targetX = entity.marchX;
          targetZ = entity.marchZ;
          isMoving = true;
          if (heightGrid && heightGrid.length === 81) {
            const { gx, gz } = steerGoalCell(targetX, targetZ, x, z);
            const path = findLocalPath(heightGrid, 4, 4, gx, gz);
            if (path && path.length > 1) {
              targetX = cellCentre(path[1][0], gridOrigin(x));
              targetZ = cellCentre(path[1][1], gridOrigin(z));
            }
          }
        } else if (moveTimer <= 0) {
          // The re-roll is a PURE function in game/mobWander.js. It lived here, and this file assigns
          // self.onmessage at module scope, so importing it under vitest throws -- the logic was
          // untestable and the bug (an identical sequence on every re-roll, i.e. one heading forever)
          // survived exactly because every claim about it rested on reading it.
          const w = rollWander({ id, x, z, wanderRoll, wanderSeed });
          moveTimer = w.moveTimer;
          isMoving = w.isMoving;
          targetX = w.targetX;
          targetZ = w.targetZ;
          wanderRoll = w.wanderRoll;
        }
      }
      
      if (staggered) isMoving = false; // reeling: it does not advance while staggered
      // A chaser at arm's length stands and swings instead of walking into the player (game/mobMovement.js), and one with a
      // wall in the way walks on round it.
      if (isAggro && !walled && !isCoverSeeking && type !== 'skeleton' && holdsStandoff(dx, dz, charging, entity.standoff)) isMoving = false;

      // --- Step 4: Velocity Interpolation & Angle Rotation System ---
      if (isMoving) {
        const tdx = targetX - x;
        const tdz = targetZ - z;
        const dist = Math.sqrt(tdx * tdx + tdz * tdz);
        
        if (dist > 0.15) {
          // The chase multiplier is the ONE in game/mobMovement.js, which the combat stance also reads.
          const speedMult = chaseSpeedMult(type, isAggro) * (charging ? SHOULDER_CHARGE_SPEED : 1.0);
          const coverBoost = isCoverSeeking ? 1.2 : 1.0;
          const actualSpeed = speed * speedMult * coverBoost * delta;
          
          // Cap movement to prevent overshooting small local cells
          const moveDist = Math.min(actualSpeed, dist);
          const toX = x + (tdx / dist) * moveDist, toZ = z + (tdz / dist) * moveDist;
          // QUEUE P1: a mob does not step UP a wall (the main thread snaps y to the TOP surface, so an unchecked
          // move into a wall cell used to lift it onto the wall). It slides along it instead; spiders climb.
          if (heightGrid && heightGrid.length === 81) {
            const m = clampMove(heightGrid, x, z, toX, toZ, CLIMBERS.has(type));
            // Stopped at a wall, it WAITS there instead of walking in place (review #4, R5.7). "Stopped" is not
            // "moved zero": pressed into a wall at a shallow angle, the slide creeps it millimetres a tick. A mob
            // that kept under a quarter of its intended step is waiting; one sliding along the wall is walking.
            if (m.blocked && Math.hypot(m.x - x, m.z - z) < 0.25 * moveDist) isMoving = false;
            x = m.x;
            z = m.z;
          } else {
            x = toX;
            z = toZ;
          }
          rotation = Math.atan2(tdx, tdz);
        } else {
          isMoving = false;
        }
      }
      
      updates.push({
        id, x, z, rotation, isAggro, isMoving, targetX, targetZ, lastAttackTime, windupUntil, moveTimer, isCoverSeeking,
        wanderRoll, chargeX, chargeZ, chargeAt, chargeReadyAt, prey,
      });
    }
    
    self.postMessage({
      type: 'TICK_RESULT',
      updates,
      attacks
    });
  }
};
