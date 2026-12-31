// lowHealth.ts: how near death the player is, for the red edge of the picture and the heartbeat.

import type { GameState } from '../store/gameState.ts';

/** The danger begins under this share of full health. */
export const LOW_HEALTH_THRESHOLD = 0.35;

/** 0 at the threshold and over it, 1 at no health. */
export function lowHealthIntensity(health: number, maxHealth: number): number {
  return Math.min(1, Math.max(0, 1 - health / maxHealth / LOW_HEALTH_THRESHOLD));
}

/** The same from the store: none once the player is dead. */
export const dangerNow = (state: Pick<GameState, 'isAlive' | 'playerHealth' | 'maxHealth'>): number => (state.isAlive === false ? 0 : lowHealthIntensity(state.playerHealth, state.maxHealth));

/** Seconds between two heartbeats: slow where the danger begins, twice as fast near death. */
export const heartbeatPeriod = (intensity: number): number => 1.3 - 0.75 * intensity;
