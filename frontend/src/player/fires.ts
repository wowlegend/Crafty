// fires.ts: the lit fires a flask is filled at: the Hearth, a relit shrine, a place that was mended. A lantern is a light and no fire.
import { litLights, type Light } from '../game/lights.ts';
import type { GameState } from '../store/gameState.ts';
import type { Flat } from '../types/place.ts';

export const lightsNow = (s: GameState): Light[] => litLights({ hearthLit: s.hearthLit, hearthFlame: s.hearthFlame, litShrines: s.litShrines, havens: s.havens });
/** How far the nearest is, metres. */
export const stepsFrom = (at: Flat, fires: readonly Flat[]) => fires.reduce((n, f) => Math.min(n, Math.hypot(f.x - at.x, f.z - at.z)), Infinity);
