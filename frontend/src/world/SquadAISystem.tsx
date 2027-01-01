import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGameStore } from '../store/useGameStore';
import { GameMethods } from '../GameMethods';
import { ecs, mobsQuery, alliesQuery } from '../ecs/world';
import { bound, releaseOverCap } from '../game/allegiance.ts';
import { squadCap } from '../game/soulbind.ts';
import { squadOrders, natureOf } from '../game/squadAI.ts';
import { worldDelta, worldNow } from '../game/worldClock.ts';
import { takeTick } from '../game/frameStep.ts';
import { besidePlayer, settledAt, standsClear } from '../game/beside.ts';
import { blowLands, feetOf, feetUnderEye } from '../combat/blowPath.ts';
import { me } from '../net/players.ts';
import type { Ally, EntityId } from '../ecs/entity.ts';
import type { Flat } from '../types/place.ts';
import type { GameState } from '../store/gameState.ts';
import { playerBlow } from '../combat/damage.js';
import { poiseOf } from '../game/poise.ts';
import { groundForMover } from '../game/mobFloor.ts';
import { leftAlone } from './leftAlone.ts';
import { housed } from './squadPersistence.ts';

/** A heavy hand's blow makes anything lighter than a brute or a captain reel, this long. */
const REELS_UNDER = 110, REEL_MS = 550;
const AI_TICK_SEC = 1 / 15; // the AIWorkerSystem cadence (SimplifiedNPCSystem :72)
const facing = (from: Flat, to: Flat) => Math.atan2(to.x - from.x, to.z - from.z);

/** The way the player looks, level; null where they look straight down, or nobody looks. */
function looks(camera: GameState['gameCamera']): Flat | null {
  const m = camera?.matrixWorld?.elements;
  if (!m) return null;
  const long = Math.hypot(m[8], m[10]);
  return long > 0.1 ? { x: -m[8] / long, z: -m[10] / long } : null;
}

/** Runs the squad's brain fifteen times a second and carries out its orders: a place is set on the ground, a blow goes through damageMob as an
 *  ally's (no hitstop, shake or XP) and turns its victim on the squad. */
export function SquadAISystem() {
  const accumRef = useRef(0);
  const settled = useMemo(settledAt, []);
  useFrame((state, frameDelta) => {
    const delta = worldDelta(frameDelta); // allies hold still through a hitstop, like the mobs
    accumRef.current += delta;
    const tickSec = takeTick(accumRef, AI_TICK_SEC);
    if (!tickSec) return;
    if (alliesQuery.entities.length === 0) return;
    const store = useGameStore.getState();
    // The cap is an invariant held every tick, not only by the snare gate that stops new binds.
    housed(useGameStore, releaseOverCap(ecs, bound(alliesQuery.entities), squadCap(store.binds)));
    if (alliesQuery.entities.length === 0 || (store.riftPowers && store.missionHere === 'lanterns')) return; // they wait by the gate: up there two great ones filled the picture and won the fights
    const p = me();
    const now = state.clock.elapsedTime;
    const { getMobFloor } = store, look = looks(store.gameCamera), hand = GameMethods.mission?.pat?.comes(look);
    const feet = { x: p.x, y: feetUnderEye(p.y), z: p.z };
    const { moves, attacks, teleports, faces } = squadOrders(alliesQuery.entities.filter((a) => !a.carries && !a.played), mobsQuery.entities, p, now, store.isAlive, undefined, {
      tickSec, feet, look, hand: hand && standsClear(getMobFloor, feet, hand) ? hand : null, clear: (at) => standsClear(getMobFloor, feet, at),
      beside: settled(p.y, worldNow()) ? (a) => besidePlayer(getMobFloor, feet, Math.atan2(a.position.x - p.x, a.position.z - p.z)) : null,
      spares: leftAlone,
      reaches: (a, foe) => blowLands(getMobFloor, a.position, feetOf(a), foe.position, feetOf(foe)),
    });
    const ally = (id: EntityId) => alliesQuery.entities.find((e) => e.id === id);
    // Allies stand on the floor under their feet, not the column's top, which may be a roof or a canopy.
    for (const m of moves) {
      const a = ally(m.id);
      if (!a) continue;
      if (Math.hypot(m.x - a.position.x, m.z - a.position.z) > 0.01) a.rotation = facing(a.position, m);
      setDown(store, a, m, a.position.y - 0.5);
    }
    // One left behind with no room beside the player lands on the ring: two below their eye is in their own gap of air.
    for (const t of teleports) { const a = ally(t.id); if (a) setDown(store, a, t, t.y ?? p.y - 2); }
    for (const f of faces) {
      const a = ally(f.id);
      if (a) a.rotation = facing(a.position, f);
    }
    for (const at of attacks) {
      const a = ally(at.id);
      if (!a) continue;
      a.lastAllyAttack = now; // the cooldown, on R3F's clock; its body strikes on the world's
      a.lastAttackTime = worldNow();
      const { blow, heavy } = natureOf(a);
      GameMethods.damageMob?.(at.targetId, Math.round(playerBlow(store) * blow), 'physical', 'ally');
      const victim = mobsQuery.entities.find((e) => e.id === at.targetId);
      if (!victim) continue;
      victim.isAggro = true; // the siege notices (persists through the worker)
      if (heavy && victim.health > 0 && poiseOf(victim) < REELS_UNDER) { victim.staggerUntil = Math.max(victim.staggerUntil ?? 0, worldNow() + REEL_MS); victim.windupUntil = 0; }
    }
    // The squad creatures' own skills (creatures/creatureSkillRunner.ts), once the creature chunk has set the step.
    store.creatureSkillStep?.();
  });
  return null;
}

function setDown(store: Pick<GameState, 'getMobFloor' | 'getMobGroundLevel'>, a: Ally, { x, z }: Flat, feet: number) {
  a.position.x = x;
  a.position.z = z;
  const gy = groundForMover(store.getMobFloor, store.getMobGroundLevel, x, z, feet, true);
  if (gy !== null && Number.isFinite(gy)) a.position.y = gy + 0.5;
}
