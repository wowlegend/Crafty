// powers.js — what the missions have given the player, by name, read from the missions' own records (missions/<id>/rules.js),
// so a power and the mission that gave it can never disagree. The one question to ask is hasPower.
import { useGameStore } from '../store/useGameStore';

const EARNED = {
  toll: (m) => m.bell?.power === true,
  mirror: (m) => m.mirror?.power === true,
  sunstone: (m) => m.mirror?.done === true,
  glider: (m) => m.mirror?.done === true,
  hook: (m) => m.tower?.done === true,
  map: (m) => m.maps?.met === true,
};

/** Whether the player of this world has won `name`: toll, mirror, sunstone, glider, hook or map (the pirate's, to look at). */
export const hasPower = (name, state = useGameStore.getState()) => !!EARNED[name]?.(state.missions ?? {});
