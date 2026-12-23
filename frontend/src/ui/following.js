// following.js: the one place the player is going, which the compass holds on the strip with its distance. On a mission's
// ground the mission leads; elsewhere the story does, and a mission under way comes after it. The story's road
// (night/questSpineViews.jsx `target`): the villager who waits, the nearest unlit shrine, the dragon. A beat done anywhere (a kill,
// a dawn) follows nothing. Before the story has loaded and once it is told, the road is the shrines, then the Blight Heart.
import { mobsQuery } from '../ecs/world';
import { GameMethods } from '../GameMethods';
import { nearestLandmark } from '../world/shrines.js';
import { blightHeartSite } from '../world/blightHeart.js';

const SCAN_MS = 750; // nearestLandmark scans a chunk grid; nobody outruns a shrine in under a second

function shrineNear(pp, cache) {
  const now = performance.now();
  if (cache.at === undefined || now - cache.at > SCAN_MS) {
    cache.at = now;
    cache.shrine = nearestLandmark(pp.x, pp.z);
  }
  return cache.shrine ? { kind: 'shrine', x: cache.shrine.worldX, z: cache.shrine.worldZ } : null;
}
const blight = () => { const s = blightHeartSite(); return { kind: 'blight', x: s.x, z: s.z }; };

/** Whether the player has reached a shrine; a finished Pilgrimage is one too (a save from before the record holds none). */
const reachedOne = (state) => !!state.reachedShrines?.length || !!state.questState?.completedQuestIds?.includes('pilgrim');

/** The place followed now, { kind: 'npc' | 'mission' | 'shrine' | 'blight' | 'home', x, z }, or null. `cache` is the caller's, kept
 *  between calls (start it empty). */
export function followed(state, pp, cache) {
  if (state.missionHere) return missionMark();
  return storyPlace(state, pp, cache) ?? missionMark();
}

const missionMark = () => { const m = GameMethods.mission?.mark(); return m ? { kind: 'mission', x: m.x, z: m.z } : null; };

function storyPlace(state, pp, cache) {
  const views = state.spineViews;
  if (views?.target && views.open?.(state.questSpine)) {
    const to = views.target(state.questSpine);
    if (!to) return null;
    if (to.shrine) return shrineNear(pp, cache);
    if (to.dragon) return blight();
    for (const e of mobsQuery.entities) {
      if (e.type === 'villager' && e.role === to.villager && e.health > 0) return { kind: 'npc', x: e.position.x, z: e.position.z };
    }
    return { kind: 'home', x: 0, z: 0 }; // the villager is not spawned from here: the Hearth is where they live
  }
  if (!reachedOne(state)) return shrineNear(pp, cache) ?? blight();
  return state.bossDefeated ? null : blight();
}
