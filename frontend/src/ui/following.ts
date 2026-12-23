// following.js: the one place the player is going, which the compass holds on the strip with its distance. On a mission's
// ground the mission leads. Elsewhere the first nights' story does while it is untold (night/questSpineViews.jsx `target`: the
// villager who waits, the nearest unlit shrine, the dragon; a beat done anywhere follows nothing), then the mission the player
// has heard of (missions/missions.js road), and with none the shrines, then the Blight Heart until its dragon falls.
import { mobsQuery } from '../ecs/world';
import { GameMethods } from '../GameMethods';
import { nearestShrine } from '../world/shrines.js';
import { blightHeartSite } from '../world/blightHeart.js';
import { dragonFell } from '../missions/story.ts';
import type { GameState, SpinePlace } from '../store/gameState.ts';
import type { Flat } from '../types/place.ts';

export interface Followed extends Flat { kind: 'npc' | 'mission' | 'tale' | 'shrine' | 'blight' | 'home' }
/** The nearest shrine still dark, when it was looked for and what was lit then: the caller's, kept between calls, empty at first. */
export interface ShrineCache { at?: number; shrine?: ReturnType<typeof nearestShrine>; lit?: GameState['litShrines'] }
type State = Pick<GameState, 'litShrines' | 'reachedShrines' | 'questState' | 'missionHere' | 'spineViews' | 'questSpine' | 'bossTier' | 'bossDefeated' | 'gameWon'>;

const SCAN_MS = 750; // nearestShrine scans a chunk grid; nobody outruns a shrine in under a second

/** The nearest shrine still dark, or null: where every guide leads. `cache` is the caller's, kept between calls. */
export function darkShrine(state: Pick<GameState, 'litShrines'>, pp: Flat, cache: ShrineCache) {
  const now = performance.now(), lit = state.litShrines;
  if (cache.at === undefined || cache.lit !== lit || now - cache.at > SCAN_MS) {
    cache.at = now;
    cache.lit = lit;
    cache.shrine = nearestShrine(pp.x, pp.z, 16, (key) => !!lit?.includes(key));
  }
  return cache.shrine;
}
function shrineNear(state: State, pp: Flat, cache: ShrineCache): Followed | null {
  const s = darkShrine(state, pp, cache);
  return s ? { kind: 'shrine', x: s.worldX, z: s.worldZ } : null;
}
const blight = (): Followed => { const s = blightHeartSite(); return { kind: 'blight', x: s.x, z: s.z }; };

/** Whether the player has reached a shrine; a finished Pilgrimage is one too (a save from before the record holds none). */
const reachedOne = (state: State) => !!state.reachedShrines?.length || !!state.questState?.completedQuestIds?.includes('pilgrim');

/** The place followed now, { kind: 'npc' | 'mission' | 'shrine' | 'blight' | 'home', x, z }, or null. `cache` is the caller's, kept
 *  between calls (start it empty). */
export function followed(state: State, pp: Flat, cache: ShrineCache): Followed | null {
  if (state.missionHere && state.missionHere !== 'rift') return missionMark(); // the Rift's beam is near home, and no step of the story
  if (untold(state)) return storyPlace(state, pp, cache) ?? missionMark();
  const road = GameMethods.mission?.road?.();
  if (road) return road.at ? { kind: 'mission', x: road.at.x, z: road.at.z } : null; // on a trail the eyes are for the prints
  const tale = taleMark();
  if (tale) return tale;
  if (!reachedOne(state)) return shrineNear(state, pp, cache) ?? blight();
  return dragonFell(state) ? null : blight();
}

/** Where a villager's own story leads now (missions/secrets/tales.ts): its statue, or home to who told it. */
export function taleMark(): Followed | null {
  const to = GameMethods.mission?.tale?.();
  return !to ? null : to.to ? villager(to.to) : { kind: 'tale', x: to.x, z: to.z };
}
const missionMark = (): Followed | null => { const m = GameMethods.mission?.mark(); return m ? { kind: 'mission', x: m.x, z: m.z } : null; };
const untold = (state: State) => !!state.spineViews?.target && !!state.spineViews.open?.(state.questSpine);

function storyPlace(state: State, pp: Flat, cache: ShrineCache): Followed | null {
  const to = state.spineViews?.target(state.questSpine);
  if (!to) return null;
  if (to.shrine) return shrineNear(state, pp, cache);
  if (to.dragon) return blight();
  return villager(to.villager);
}

function villager(role: SpinePlace['villager']): Followed {
  for (const e of mobsQuery.entities) {
    if (e.type === 'villager' && e.role === role && e.health > 0) return { kind: 'npc', x: e.position.x, z: e.position.z };
  }
  return { kind: 'home', x: 0, z: 0 }; // the villager is not spawned from here: the Hearth is where they live
}
