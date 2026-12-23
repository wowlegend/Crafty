import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGameStore } from '../store/useGameStore';
import { GameMethods } from '../GameMethods';
import { ecs, mobsQuery, alliesQuery } from '../ecs/world';
import { releaseOverCap } from '../game/allegiance.ts';
import { isCaptureMode } from '../devtest/captureMode';
import { squadOrders, ALLY_DPS_HIT } from '../game/squadAI.ts';
import { bossCombat } from '../game/bossCombat.ts';
import type { Flat } from '../types/place.ts';
import { playerBlow } from '../utils/combat.js';
import { worldDelta, worldNow } from '../game/worldClock.ts';
import { groundForMover } from '../game/mobFloor.ts';

const AI_TICK_SEC = 1 / 15; // the AIWorkerSystem cadence (SimplifiedNPCSystem :72)
const facing = (from: Flat, to: Flat) => Math.atan2(to.x - from.x, to.z - from.z);

/**
 * SquadAISystem — S2-B3-M5: the 15Hz main-thread bridge for the pure squad brain.
 * The worker is NEVER touched (v1 stance: the player stays the tank). Orders apply
 * transiently: positions ground-snapped (the worker-reply precedent), attacks via
 * damageMob(...,'ally') (no hitstop/shake/XP — the M1 attribution contract) + the
 * victim's isAggro set (persists through the worker; the siege turns toward the fight).
 * NO voxel/worker seams.
 */
export function SquadAISystem() {
  const accumRef = useRef(0);
  useFrame((state, frameDelta) => {
    const delta = worldDelta(frameDelta); // allies hold still through a hitstop, like the mobs (R2.6)
    if (isCaptureMode()) return;
    accumRef.current += delta;
    if (accumRef.current < AI_TICK_SEC) return;
    accumRef.current = 0;
    if (alliesQuery.entities.length === 0) return;
    const store = useGameStore.getState();
    // R1.4: the cap is an invariant held every tick, so ANY way the cap falls (a respec refunding Pack
    // Warden or Warden Bulwark, a load) shrinks the squad — not only the snare gate that stops new binds.
    releaseOverCap(ecs, alliesQuery.entities, store.getVerbMods().squadCap);
    if (alliesQuery.entities.length === 0) return;
    const p = store.playerPosition;
    if (!p) return;
    const now = state.clock.getElapsedTime();
    const { moves, attacks, teleports } = squadOrders(alliesQuery.entities, mobsQuery.entities, p, now, store.isAlive);
    // Allies stand on the FLOOR under their feet, not the column top — a roof or a canopy (review #6, R7.1). A
    // teleport lands beside the player, whose published y is the camera's, rounded: two below it is inside the
    // ground or in the player's own gap, and either way the floor rule finds the player's floor.
    const teleported = new Set(teleports.map((t) => t.id));
    for (const m of moves.concat(teleports)) {
      const a = alliesQuery.entities.find((e) => e.id === m.id);
      if (!a) continue;
      const feet = teleported.has(m.id) ? p.y - 2 : a.position.y - 0.5;
      a.rotation = facing(a.position, m);
      a.position.x = m.x;
      a.position.z = m.z;
      const gy = groundForMover(store.getMobFloor, store.getMobGroundLevel, m.x, m.z, feet, true);
      if (gy !== null && Number.isFinite(gy)) a.position.y = gy + 0.5;
    }
    for (const at of attacks) {
      const a = alliesQuery.entities.find((e) => e.id === at.id);
      const victim = mobsQuery.entities.find((e) => e.id === at.targetId);
      if (a) {
        a.lastAllyAttack = now;
        a.lastAttackTime = worldNow(); // what its body strikes by (render/characterInstance.ts combatPose)
        a.rotation = facing(a.position, (victim ?? bossCombat).position); // the dragon is no mob
      }
      if (GameMethods.damageMob) GameMethods.damageMob(at.targetId, Math.round(Math.max(ALLY_DPS_HIT, playerBlow(store) * 0.6)), 'physical', 'ally');
      if (victim) victim.isAggro = true; // the siege notices (persists through the worker)
    }
    // The squad creatures' own skills (creatures/creatureSkillRunner.js), once the creature chunk has set the step.
    store.creatureSkillStep?.();
  });
  return null;
}
