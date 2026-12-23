// compassMarkers.js — what the compass shows this frame (the HUD lane's task script, decision 4): the eight cardinals,
// the boss while one is up, HOME at the Hearth, the mission to go to, the nearest shrine, the Blight Heart, the hub NPCs (villagers in the ECS
// mob query, read live, never a store copy), unopened chests nearby, each bearing a siege comes from while one runs
// (store.siege.bearings, directions from the Hearth, so they read the same wherever the player stands) and the Hearth's
// brazier while it is cold, in HOME's place, since kindling it is the evening's errand. Each marker carries its bearing and its
// label through t(); compassLayout.js decides where it sits. Not React: ui/Compass.jsx calls it on the HUD ticker.
import { mobsQuery } from '../ecs/world';
import { GameMethods } from '../GameMethods';
import { nearestLandmark } from '../world/shrines.js';
import { blightHeartSite } from '../world/blightHeart.js';
import { t } from '../i18n/i18n.js';
import { useGameStore } from '../store/useGameStore.jsx';
import { creatureName } from '../game/creatureName.js';
import { HEARTH_BRAZIER } from '../world/homeAnchor.js';
import { bearingTo, npcShortName } from './compassLayout.js';

export const CARDINALS = [['compass.n', 0], ['compass.ne', 45], ['compass.e', 90], ['compass.se', 135], ['compass.s', 180],
  ['compass.sw', -135], ['compass.w', -90], ['compass.nw', -45]];
// Hide a destination while standing on it, and far chests and NPCs, which are not where the player is going.
const HIDE_WITHIN_M = { home: 6, hearth: 3, shrine: 8, blight: 12 };
const CHEST_RANGE_M = 80;
const NPC_RANGE_M = 60;
export const NPC_SLOTS = 6;
export const CHEST_SLOTS = 6;
export const SIEGE_SLOTS = 2; // a night's waves come from at most two bearings (night/siegeDirector.js bearingCount)
const SHRINE_SCAN_M = 8; // nearestLandmark walks a grid of chunks, so it is asked again only once the player has moved this far

const BLIGHT_HEART = blightHeartSite(); // the same place in every world

const EMPTY_SET = new Set();
const NONE = [];
const CARDINAL_SLOTS = CARDINALS.map(([key, deg]) => ({ id: `cardinal:${key}`, key, bearing: (deg * Math.PI) / 180 }));
const slotIds = (kind, n) => Array.from({ length: n }, (_, i) => `${kind}:${i}`);
const SIEGE_IDS = slotIds('siege', SIEGE_SLOTS);
const NPC_IDS = slotIds('npc', NPC_SLOTS);
const CHEST_IDS = slotIds('chest', CHEST_SLOTS);

// A distance as the strip says it. Math.hypot allocates in V8 and this runs for every marker of every frame.
const metres = (dx, dz) => Math.round(Math.sqrt(dx * dx + dz * dz));

// The marker in slot `id`, onto the frame's list; the caller gives it its bearing. Its words are looked up again only when
// they would come out different: another key, another distance, another name or another language.
function mark(cache, id, kind, key, m, name) {
  const slot = cache.slots[id] ??= { id, kind, bearing: 0, text: '', key: null, m: null, name: null, locale: null };
  if (slot.key !== key || slot.m !== m || slot.name !== name || slot.locale !== cache.locale) {
    slot.key = key; slot.m = m; slot.name = name; slot.locale = cache.locale;
    slot.text = t(key, m === null ? undefined : { m, name: name && npcShortName(name) });
  }
  cache.list[cache.count] = slot;
  cache.count += 1;
  return slot;
}

// A place, unless the player is standing on it.
function markPlace(cache, id, x, z, pp, key, hideWithin) {
  const m = metres(x - pp.x, z - pp.z);
  if (m > hideWithin) mark(cache, id, id, key, m, null).bearing = bearingTo(x, z, pp.x, pp.z);
}

/**
 * The markers to show this frame: [{ id, kind, bearing, text }]. `pp` is the player's position, `props` what the HUD
 * hands the compass ({ bossActive, chests, openedChestIds }), `cache` an object the caller keeps between frames (start it
 * empty: the first call scans for the shrine). The list and its markers are the cache's own, filled again each call, so
 * a frame allocates nothing. Slot ids: `cardinal:<key>`, `siege:<n>`, hearth, boss, home, mission, shrine, blight,
 * `npc:<n>`, `chest:<n>`.
 */
export function markersNow(state, pp, props, cache) {
  if (!cache.slots) { cache.slots = {}; cache.list = []; }
  cache.count = 0;
  cache.locale = useGameStore.getState().locale;
  for (let i = 0; i < CARDINAL_SLOTS.length; i++) mark(cache, CARDINAL_SLOTS[i].id, 'cardinal', CARDINAL_SLOTS[i].key, null, null).bearing = CARDINAL_SLOTS[i].bearing;
  const bossPos = props.bossActive && state.getBossPosition ? state.getBossPosition() : null;
  if (bossPos) markPlace(cache, 'boss', bossPos[0], bossPos[2], pp, 'compass.boss', -1);
  const bearings = state.siege?.bearings || NONE;
  for (let i = 0; i < bearings.length && i < SIEGE_SLOTS; i++) {
    if (Number.isFinite(bearings[i])) mark(cache, SIEGE_IDS[i], 'siege', 'compass.siege', null, null).bearing = bearings[i];
  }
  if (state.hearthLit === false) markPlace(cache, 'hearth', HEARTH_BRAZIER.x, HEARTH_BRAZIER.z, pp, 'compass.hearth', HIDE_WITHIN_M.hearth);
  else markPlace(cache, 'home', 0, 0, pp, 'compass.home', HIDE_WITHIN_M.home);
  const mission = GameMethods.mission?.mark();
  if (mission) markPlace(cache, 'mission', mission.x, mission.z, pp, mission.key, mission.hideWithin);
  if (!(Math.abs(pp.x - cache.scanX) < SHRINE_SCAN_M && Math.abs(pp.z - cache.scanZ) < SHRINE_SCAN_M)) {
    cache.scanX = pp.x;
    cache.scanZ = pp.z;
    cache.shrine = nearestLandmark(pp.x, pp.z);
  }
  if (cache.shrine) markPlace(cache, 'shrine', cache.shrine.worldX, cache.shrine.worldZ, pp, 'compass.shrine', HIDE_WITHIN_M.shrine);
  markPlace(cache, 'blight', BLIGHT_HEART.x, BLIGHT_HEART.z, pp, 'compass.blight', HIDE_WITHIN_M.blight);
  const mobs = mobsQuery.entities;
  for (let i = 0, n = 0; i < mobs.length && n < NPC_SLOTS; i++) {
    const e = mobs[i];
    if (e.type !== 'villager' || !(e.health > 0)) continue;
    const m = metres(e.position.x - pp.x, e.position.z - pp.z);
    if (m > NPC_RANGE_M) continue;
    mark(cache, NPC_IDS[n], 'npc', 'compass.npc', m, e.npcName || creatureName(e.type)).bearing = bearingTo(e.position.x, e.position.z, pp.x, pp.z);
    n += 1;
  }
  const opened = props.openedChestIds || EMPTY_SET;
  const chests = props.chests || NONE;
  for (let i = 0, n = 0; i < chests.length && n < CHEST_SLOTS; i++) {
    const c = chests[i];
    if (opened instanceof Set ? opened.has(c.id) : opened.includes?.(c.id)) continue;
    const m = metres(c.position[0] - pp.x, c.position[2] - pp.z);
    if (m > CHEST_RANGE_M) continue;
    mark(cache, CHEST_IDS[n], 'chest', 'compass.chest', m, null).bearing = bearingTo(c.position[0], c.position[2], pp.x, pp.z);
    n += 1;
  }
  if (cache.list.length !== cache.count) cache.list.length = cache.count; // emptied and refilled, it would be a new array a frame
  return cache.list;
}
