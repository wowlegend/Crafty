// powers.js — what the missions have given the player, by name: toll, mirror, sunstone, glider or hook. The one question to
// ask is hasPower. The record of it is travel/gear.js's, since a power is the player's own and goes with them to a friend's world.
import { useGameStore } from '../store/useGameStore';
import { holds } from '../travel/gear.js';

export const hasPower = (name, state = useGameStore.getState()) => holds(state, name);
