// shared.js — what the whole world has one of, so every friend's browser shows the same.
//
// SHARED_STATE names the store keys the leader writes and every guest receives (net/session). A key here holds plain JSON,
// is replaced and never mutated, and is written only behind leadsWorld() (net/role.js). What belongs to a player (their
// bag, gear, health, talents, pet, quests, and how far their own story has come, `questSpine`) is never here: each browser keeps its own.
//
// SHARED_MOMENTS names the events (game/eventBus.js) the leader's browser emits that a guest should also see and hear.

export const SHARED_STATE = Object.freeze([
  'hearthLit', 'hearthFlame', 'siege', 'shrineHold', 'dawnRush', 'nightCount',
  'reachedShrines', 'litShrines', 'gameWon', 'missions', 'ship',
  'bossActive', 'bossHealth', 'bossDefeated', 'bossTier', 'bossKillNight', 'dragonDying',
  'duel',
]);

export const SHARED_MOMENTS = Object.freeze(['siegeWave', 'siegeBroken', 'kindle', 'dragonSlain']);
