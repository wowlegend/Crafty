// lights.ts: the lights that burn: the Hearth, the placed lanterns, the relit shrines and the places a mission has mended. No monster comes up by itself
// near one, a fall rises at the nearest, and the siege marches on one of them. Worked out from the store at every call, never saved.
import type { GameState } from '../store/gameState.ts';
import type { Flat } from '../types/place.ts';
import { HEARTH_BRAZIER } from '../world/homeAnchor.js';
import { shrinePoint, SHRINE_WARD_M } from './frontier.js';

/** No hostile comes up by itself this near a light, metres. */
export const WARD_RADIUS_M = 16;
/** A lantern's in a world open to strangers: a house is kept, and nobody hangs so many that there is no monster left for the others. */
export const SHARED_WARD_M = 8;
/** The ward of a place a mission has mended (missions/mend): wide, and it draws no siege. */
const HAVEN_WARD_M = 36;
/** How near the player a light must be for the siege to march on it and not on them, metres. */
export const OBJECTIVE_REACH_M = 32;

/** `r` is its own ward where it has one, `y` the floor a lantern stands on. */
export interface Light extends Flat { kind: 'hearth' | 'lantern' | 'shrine' | 'haven'; y?: number; r?: number }
/** What the siege may march on: a light, the player's newest build, or the player. */
export interface Objective extends Flat { kind: Light['kind'] | 'build' | 'player' }

export function litLights({ hearthLit, hearthFlame = 0, lanterns, litShrines, havens }: Partial<Pick<GameState, 'hearthLit' | 'hearthFlame' | 'lanterns' | 'litShrines' | 'havens'>>): Light[] {
  const out: Light[] = [];
  if (hearthLit === true && hearthFlame > 0) out.push({ kind: 'hearth', x: HEARTH_BRAZIER.x, z: HEARTH_BRAZIER.z });
  for (const c of lanterns || []) out.push({ kind: 'lantern', x: c.x + 0.5, z: c.z + 0.5, y: c.y });
  for (const key of litShrines || []) {
    const p = shrinePoint(key);
    if (p) out.push({ kind: 'shrine', x: p.x, z: p.z, r: SHRINE_WARD_M });
  }
  for (const h of havens || []) out.push({ kind: 'haven', x: h.x, z: h.z, r: HAVEN_WARD_M });
  return out;
}

/** The lights of a world open to strangers. */
export const sharedLights: typeof litLights = (s) => litLights(s).map((l) => (l.kind === 'lantern' ? { ...l, r: SHARED_WARD_M } : l));

const d2 = (x: number, z: number, l: Flat) => (l.x - x) ** 2 + (l.z - z) ** 2;

/** Is (x, z) within the ward of any of these? */
export function isWarded(x: number, z: number, lights: readonly Light[], r = WARD_RADIUS_M) {
  return lights.some((l) => d2(x, z, l) <= (l.r ?? r) ** 2);
}

export function nearestLit<L extends Flat>(x: number, z: number, lights: readonly L[]): L | null {
  let best: L | null = null;
  let bestD = Infinity;
  for (const l of lights) {
    const d = d2(x, z, l);
    if (d < bestD) { best = l; bestD = d; }
  }
  return best;
}

/** What the siege marches on: the light, or the player's newest build, nearest to them when it is within `reach`, else the Hearth, else the player. A
 *  player far from every light does not draw it off their home. */
export function objectiveFor(player: Flat, lights: readonly Objective[], reach = OBJECTIVE_REACH_M): Objective {
  const near = nearestLit(player.x, player.z, lights.filter((l) => l.kind !== 'haven'));
  if (near && d2(player.x, player.z, near) <= reach * reach) return near;
  return lights.find((l) => l.kind === 'hearth') || { kind: 'player', x: player.x, z: player.z };
}
