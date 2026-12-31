// following.ts: the one place the player is going, which the compass holds on the strip with its distance. In the first fight it is
// what comes at them; on the ground of a place they know the mission leads (game/road.ts ground); else the road does: whoever waits to talk, the
// Hearth, the next broken place, the dragon. With the story told, a villager's own story, and then the shrines still dark.
import { mobsQuery } from '../ecs/world';
import { GameMethods } from '../GameMethods';
import { nearestShrine } from '../world/shrines.js';
import { blightHeartSite } from '../world/blightHeart.js';
import { fireRoad } from '../game/fireOut.ts';
import { goalOf, ground, story, type Traveller } from '../game/road.ts';
import type { GameState } from '../store/gameState.ts';
import { calledToFire } from '../world/roadLine.ts';
import { worldHears } from '../net/role.ts';
import { vigilRoad } from '../world/vigilRoad.ts';
import type { NeighbourRole } from '../world/hubLayout.ts';
import type { Flat } from '../types/place.ts';

export interface Followed extends Flat { kind: 'foe' | 'npc' | 'mission' | 'tale' | 'shrine' | 'blight' | 'home' | 'chest' | 'road' }
/** The nearest shrine still dark, when it was looked for and what was lit then: the caller's, kept between calls, empty at first. */
export interface ShrineCache { at?: number; shrine?: ReturnType<typeof nearestShrine>; lit?: GameState['litShrines'] }
type State = Pick<GameState, 'litShrines' | 'coachAt' | 'isDay' | 'gameTime' | 'hearthLit' | 'hearthFlame' | 'lightCarried' | 'dawnRush'> & Partial<Pick<GameState, 'vigil'>> & Traveller;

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
  if (state.coach) return state.coachAt && { kind: state.coachAt.foe ? 'foe' : 'chest', x: state.coachAt.x, z: state.coachAt.z };
  if (state.vigil) { const { to, kind } = vigilRoad(state, pp); return to && { kind, x: to.x, z: to.z }; }
  if (!story.told && calledToFire(state)) return HOME;
  const goal = goalOf(state), fire = story.told && goal && goal !== 'fight' ? fireRoad(state, pp) : null;
  if (ground(state)) return missionMark();
  const out = GameMethods.mission?.out?.();
  if (out) return { kind: 'mission', x: out.x, z: out.z };
  if (fire) return fire.line === 'road.light.fetch' ? { kind: 'shrine', ...fire.to } : HOME;
  if (goal === 'pike') return villager('guide');
  if (goal === 'shield') return villager('smith');
  if (goal === 'night' || goal === 'home') return HOME;
  if (goal === 'dragon') { const s = blightHeartSite(); return { kind: 'blight', x: s.x, z: s.z }; }
  const road = GameMethods.mission?.road?.();
  if (road) return road.at ? { kind: 'mission', x: road.at.x, z: road.at.z } : null;
  const tale = taleMark();
  if (tale || goal !== 'free') return tale;
  const untold = GameMethods.mission?.untold();
  if (untold) return villager(untold);
  const up = GameMethods.mission?.lantern?.(); // five islands more, every day
  if (up?.fresh) return { kind: 'road', x: up.x, z: up.z };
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
