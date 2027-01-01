/**
 * What the whole world has one of, so every friend's browser shows the same.
 *
 * SHARED_STATE names the store keys the leader writes and every guest receives (net/session). A key here holds plain JSON,
 * is replaced and never mutated, and is written only behind leadsWorld() (net/role.ts). What belongs to a player (their
 * bag, gear, health, powers, pet, quests, and how far their own story has come, `questSpine`) is never here: each browser
 * keeps its own.
 *
 * SHARED_MOMENTS names the events (game/eventBus.js) the leader's browser emits that a guest should also see and hear.
 */
import type { GameState } from '../store/gameState.ts';

export const SHARED_STATE = Object.freeze([
  'hearthLit', 'hearthFlame', 'fireOutOn', 'siege', 'shrineHold', 'dawnRush', 'nightCount', 'lords', 'dark',
  'reachedShrines', 'litShrines', 'gameWon', 'missions', 'ship', 'helm',
  'bossActive', 'bossHealth', 'bossDefeated', 'bossTier', 'bossKillNight', 'dragonCalled', 'dragonDying',
  'duel', 'giantFight', 'riftToCome', 'roadTold', 'nightsHeld', 'keeper', 'vigil', 'carries',
] as const satisfies readonly (keyof GameState)[]);

export const SHARED_MOMENTS = Object.freeze(['siegeWave', 'siegeBroken', 'hearthLends', 'struck', 'chestLies', 'lockjawUp', 'kindle', 'dragonSlain', 'catStroked', 'iceMelts', 'asksFor', 'hensTurn', 'lifted', 'hurled', 'lightHome'] as const);

/** The actions (net/role.ts act) that a world open to strangers answers: its server runs the night and the Hearth's fire, and no mission,
 *  shrine or friendly battle (src/open/leader.ts). Nobody rises at a light there (player/place.ts), so nobody's word that they did sends a siege away. */
export const LED_ACTS: ReadonlySet<string> = new Set(['night.relight']);
