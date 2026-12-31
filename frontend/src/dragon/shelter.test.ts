// Old stone between the dragon and the player (dragon/step.ts): what its body does stops at it, for as long as no part of it is past the stone.
import { afterEach, beforeEach, expect, it } from 'vitest';
import { bossCombat, den, DRAGON_GROWN, resetBossCombat } from '../game/bossCombat.ts';
import { windUp, type DragonEvent, type DragonMove } from '../game/dragonMoves.ts';
import { GameMethods } from '../GameMethods.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import type { Point } from '../types/place.ts';
import { dragonStep } from './step.ts';

const AWAY_M = 4.6 * DRAGON_GROWN, EYE = { x: 0, y: 1.62, z: 0 };
let slab: number | null = null;
beforeEach(() => {
  useGameStore.setState({ getMobGroundLevel: () => 0, isAlive: true, isPlayerInvincible: () => false, litShrines: [], playerPosition: EYE } as never);
  // A stone as thin as a sheet, all along z = slab.
  GameMethods.wallBetween = (a: Point, b: Point) => (slab !== null && (a.z - slab) * (b.z - slab) < 0 ? 1 : null);
});
afterEach(() => { slab = null; delete GameMethods.wallBetween; resetBossCombat(bossCombat); });

/** What `move` does to the player from the dragon's place, `AWAY_M` down z from them and turned to them, unless it strikes behind it. */
function lands(move: DragonMove) {
  resetBossCombat(bossCombat);
  den.x = den.z = 0;
  const yaw = move === 'tailSweep' ? 0 : Math.PI, at = { x: 0, y: 0.8 * DRAGON_GROWN, z: AWAY_M, yaw, vy: 0 };
  Object.assign(bossCombat, { active: true, health: 500, maxHealth: 700, stance: 'ground', stanceUntil: 1e12, nextAt: 1e12, pinned: true, yaw });
  Object.assign(bossCombat.position, at);
  windUp(move, bossCombat, { x: 0, y: 0, z: 0 }, 1100, 1000);
  const seen: DragonEvent[] = [];
  for (let now = 1000; now < 3400; now += 33) seen.push(...dragonStep(at, { tier: 0, phase: 1, speed: 5, damage: 20, eye: EYE }, now, 0.033).events);
  return seen.some((e) => e.type === 'strike');
}

it.each(['bite', 'tailSweep', 'breath', 'roar', 'takeoff', 'rage'] as const)('its %s stops at it, and lands in the open', (move) => {
  expect(lands(move)).toBe(true);
  slab = 1;
  expect(lands(move)).toBe(false);
});

it('a head that is past the stone bites and burns, and hips alone are enough for its roar and not for its fire', () => {
  slab = AWAY_M - 1.6; // its head is 3.9 m ahead of its chest
  expect(['bite', 'breath'].map((m) => lands(m as DragonMove))).toEqual([true, true]);
  // Now only its hips are seen.
  GameMethods.wallBetween = (_a: Point, b: Point) => (b.z > AWAY_M + 1 ? null : 1);
  expect(['roar', 'breath'].map((m) => lands(m as DragonMove))).toEqual([true, false]);
});
