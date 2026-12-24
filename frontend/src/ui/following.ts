// following.ts: the one place the player is going, which the compass holds on the strip with its distance. In the first fight it is
// what comes at them; on a mission's ground the mission leads; else the road does (game/road.ts): whoever waits to talk, the
// Hearth, the next broken place, the dragon. With the story told, a villager's own story, and then the shrines still dark.
import { mobsQuery } from '../ecs/world';
import { GameMethods } from '../GameMethods';
import { nearestShrine } from '../world/shrines.js';
import { blightHeartSite } from '../world/blightHeart.js';
import { goalOf, type Traveller } from '../game/road.ts';
import type { GameState } from '../store/gameState.ts';
import { worldHears } from '../net/role.ts';
import type { NeighbourRole } from '../world/hubLayout.ts';
import type { Flat } from '../types/place.ts';

export interface Followed extends Flat { kind: 'foe' | 'npc' | 'mission' | 'tale' | 'shrine' | 'blight' | 'home' }
/** The nearest shrine still dark, when it was looked for and what was lit then: the caller's, kept between calls, empty at first. */
export interface ShrineCache { at?: number; shrine?: ReturnType<typeof nearestShrine>; lit?: GameState['litShrines'] }
type State = Pick<GameState, 'litShrines' | 'missionHere' | 'coachAt'> & Traveller;

const SCAN_MS = 750; // nearestShrine scans a chunk grid; nobody outruns a shrine in under a second

/** The nearest shrine still dark, or null. `cache` is the caller's, kept between calls. */
export function darkShrine(state: Pick<GameState, 'litShrines'>, pp: Flat, cache: ShrineCache) {
  if (!worldHears('night.holdShrine')) return null;
  const now = performance.now(), lit = state.litShrines;
  if (cache.at === undefined || cache.lit !== lit || now - cache.at > SCAN_MS) {
    cache.at = now;
    cache.lit = lit;
    cache.shrine = nearestShrine(pp.x, pp.z, 16, (key) => !!lit?.includes(key));
  }
  return cache.shrine;
}
const HOME: Followed = Object.freeze({ kind: 'home', x: 0, z: 0 });

/** The place followed now, or null: on a trail the eyes are for the prints. `cache` is the caller's, kept between calls (start it empty). */
export function followed(state: State, pp: Flat, cache: ShrineCache): Followed | null {
  if (state.coach) return state.coachAt && { kind: state.coachAt.foe ? 'foe' : 'mission', x: state.coachAt.x, z: state.coachAt.z };
  const goal = goalOf(state), here = state.missionHere;
  // The Rift's beam is near home, and no step of the story; and a place already mended leads nowhere.
  if (here && here !== 'rift' && (goal === here || !state.missions?.[here]?.done)) return missionMark();
  if (goal === 'pike') return villager('guide');
  if (goal === 'shield') return villager('smith');
  if (goal === 'night' || goal === 'home') return HOME;
  if (goal === 'dragon') { const s = blightHeartSite(); return { kind: 'blight', x: s.x, z: s.z }; }
  const road = GameMethods.mission?.road?.();
  if (road) return road.at ? { kind: 'mission', x: road.at.x, z: road.at.z } : null;
  const tale = taleMark();
  if (tale || goal !== 'free') return tale;
  const s = darkShrine(state, pp, cache);
  return s ? { kind: 'shrine', x: s.worldX, z: s.worldZ } : null;
}

/** Where a villager's own story leads now (missions/secrets/tales.ts): its statue, or home to who told it. */
export function taleMark(): Followed | null {
  const to = GameMethods.mission?.tale?.();
  return !to ? null : to.to ? villager(to.to) : { kind: 'tale', x: to.x, z: to.z };
}
const missionMark = (): Followed | null => { const m = GameMethods.mission?.mark(); return m ? { kind: 'mission', x: m.x, z: m.z } : null; };

function villager(role: NeighbourRole): Followed {
  for (const e of mobsQuery.entities) {
    if (e.type === 'villager' && e.role === role && e.health > 0) return { kind: 'npc', x: e.position.x, z: e.position.z };
  }
  return HOME; // the villager is not spawned from here: the Hearth is where they live
}
