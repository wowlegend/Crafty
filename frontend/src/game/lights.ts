// lights.js — the First Night's lights, pure (W3-A task script, unit L1): the lit Hearth, the placed lanterns and the
// shrines W3-B relights. One home for the three rules that read them: no natural hostile spawns within the ward of a
// light, a fall rises at the lit light nearest it, and the siege marches on the lit light nearest the player when one is
// in reach, else on the lit Hearth, else on the player. Derived on every call from the store's own fields, never saved:
// a lantern's state is its block, the Hearth's is hearthLit and its flame.
import type { GameState } from '../store/gameState.ts';
import type { Flat } from '../types/place.ts';
import { HEARTH_BRAZIER } from '../world/homeAnchor.js';
import { shrinePoint, SHRINE_WARD_M } from './frontier.js';

/** The ward's radius, metres: no natural hostile spawns within it of a lit light (the lantern brief's R). */
export const WARD_RADIUS_M = 16;
/** A lantern's in a world open to strangers: a house is kept, and nobody hangs so many that there is no monster left for the others. */
export const SHARED_WARD_M = 8;
/** The ward of a place a mission has mended (missions/mend): wide, and it draws no siege. */
export const HAVEN_WARD_M = 36;
/** How near the player a lit light must be for the siege to march on it rather than on the player, metres. */
export const OBJECTIVE_REACH_M = 32;

/** A lit light, or what stands in for one: `r` is its own ward where it has one, `y` the floor a lantern stands on. */
export interface Light extends Flat { kind: 'hearth' | 'lantern' | 'shrine' | 'haven'; y?: number; r?: number }
/** What the siege may march on: a light, the player's newest build, or the player. */
export interface Objective extends Flat { kind: Light['kind'] | 'build' | 'player' }

/**
 * The lit lights: the Hearth at its brazier while it is lit with flame above 0, each placed lantern
 * at its cell's centre with `y`, the floor it stands on (a respawn beside it reads that: game/spawnPlacement.js), and
 * each place a mission has mended, and each relit shrine (W3-B, the store's litShrines) at its crystal with its own wider ward `r`.
 */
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

/** Is (x, z) within a light's ward: its own `r` where it has one (a lit shrine), else `r` metres? Squared distances
 *  against r squared. The spawn door's ward reads it (systems/spawnMob.js). */
export function isWarded(x: number, z: number, lights: readonly Light[], r = WARD_RADIUS_M) {
  return lights.some((l) => d2(x, z, l) <= (l.r ?? r) ** 2);
}

/** The light nearest (x, z), or null when there is none. */
export function nearestLit<L extends Flat>(x: number, z: number, lights: readonly L[]): L | null {
  let best: L | null = null;
  let bestD = Infinity;
  for (const l of lights) {
    const d = d2(x, z, l);
    if (d < bestD) { best = l; bestD = d; }
  }
  return best;
}

/** What the siege marches on: the candidate nearest the player when it is within `reach`, else the lit Hearth, else the
 *  player. The candidates are the lit lights and, from the siege, the player's newest build (night/buildMemory.js). The
 *  Hearth is the home the night threatens, so a player out of reach of every light does not pull the siege off it
 *  (DECISIONS 2026-12-13 item 602). */
export function objectiveFor(player: Flat, lights: readonly Objective[], reach = OBJECTIVE_REACH_M): Objective {
  const near = nearestLit(player.x, player.z, lights.filter((l) => l.kind !== 'haven'));
  if (near && d2(player.x, player.z, near) <= reach * reach) return near;
  return lights.find((l) => l.kind === 'hearth') || { kind: 'player', x: player.x, z: player.z };
}
