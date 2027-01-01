// compassMarkers.js: what the compass shows this frame: the letters, the boss while one is up, the Hearth (cold, its brazier),
// the mission under way, a villager's story and its distance, a star that fell tonight and its distance, the nearest shrine still dark, a legendary that walks near, the mouth of a cave close by, the Blight Heart, unopened chests nearby
// (these four once the first night is behind the player: game/road.ts settled; the Heart once a piece of the ring is mended), each bearing a siege comes from while one runs
// (store.siege.bearings, directions from the Hearth, so they read the same wherever the player stands), every friend further off than a few
// steps, by name and in their own colour, and the one place followed (ui/following.js), which alone of the places carries its distance.
// compassLayout.js decides where each sits. Not React: ui/Compass.jsx calls it on the HUD ticker.
import { fireRoad } from '../game/fireOut.ts';
import { blightHeartSite } from '../world/blightHeart.ts';
import { t, type Line } from '../i18n/i18n.ts';
import { HEARTH_BRAZIER } from '../world/homeAnchor.ts';
import { mobsQuery } from '../ecs/world.ts';
import { isLegend } from '../game/creatureIds.ts';
import { bearingTo, type Marker, type MarkerKind } from './compassLayout.ts';
import { GameMethods } from '../GameMethods.ts';
import { darkShrine, followed, taleMark, type ShrineCache } from './following.ts';
import { lairTold, settled } from '../game/road.ts';
import type { GameState } from '../store/gameState.ts';
import type { Flat } from '../types/place.ts';
import { colourHex, shortText } from '../net/names.ts';
import { mates } from '../net/players.ts';

export const CARDINALS: readonly (readonly [Line, degrees: number])[] = [['compass.n', 0], ['compass.ne', 45], ['compass.e', 90], ['compass.se', 135], ['compass.s', 180],
  ['compass.sw', -135], ['compass.w', -90], ['compass.nw', -45]];
// Hide a destination while standing on it, and far chests, which are not where the player is going.
const HIDE_WITHIN_M: Readonly<Partial<Record<MarkerKind, number>>> = { home: 6, hearth: 3, star: 5, shrine: 8, legend: 6, cave: 5, blight: 12, npc: 3, tale: 4, foe: 2, mate: 12 };
const CHEST_RANGE_M = 80;
export const CHEST_SLOTS = 6;
export const SIEGE_SLOTS = 2; // a night's waves come from at most two bearings (night/siegeDirector.js bearingCount)

/** Friends on it: the nearest. There are three at most in a world of one's own. */
export const MATE_SLOTS = 3;


export interface Mark extends Marker { text: string; /** Whose colour it wears. */ who?: string }
export interface CompassProps { bossActive: boolean; chests?: readonly { id: number; position: readonly number[] }[]; openedChestIds?: ReadonlySet<number> }
export interface CompassCache extends ShrineCache { goal?: ShrineCache }

/**
 * The markers to show this frame: [{ id, kind, bearing, text, followed }]. `pp` is the player's position, `props` what the
 * HUD hands the compass ({ bossActive, chests, openedChestIds }), `cache` an object the caller keeps between frames (start it
 * empty: the first call scans). Slot ids: `cardinal:<key>`, `siege:<n>`, hearth, boss, home, mission, star, shrine, legend, cave, blight, npc, `mate:<n>`,
 * `chest:<n>`.
 */
export function markersNow(state: GameState, pp: Flat, props: CompassProps, cache: CompassCache): Mark[] {
  const out: Mark[] = [];
  for (const [key, deg] of CARDINALS) out.push({ id: `cardinal:${key}`, kind: 'cardinal', bearing: (deg * Math.PI) / 180, text: t(key) });
  const goal = followed(state, pp, (cache.goal ??= {}));
  const dest = (kind: MarkerKind, x: number, z: number, near = HIDE_WITHIN_M[kind] ?? -1, says = false) => {
    const m = Math.round(Math.hypot(x - pp.x, z - pp.z));
    if (m <= near) return;
    const on = goal?.kind === kind;
    out.push({ id: kind === 'chest' ? 'chest:0' : kind, kind, bearing: bearingTo(x, z, pp.x, pp.z), text: on || says ? t('hud.distance', { m }) : '', followed: on });
  };
  // A new player's first fight: what comes at them, and nothing else.
  if (state.coach) { if (goal) dest(goal.kind, goal.x, goal.z); return out; }
  const far = settled(state);
  const bossPos = props.bossActive && state.getBossPosition ? state.getBossPosition() : null;
  if (bossPos) dest('boss', bossPos[0], bossPos[2]);
  if (state.raid) out.push({ id: 'foe', kind: 'foe', bearing: bearingTo(state.raid.at.x, state.raid.at.z, pp.x, pp.z), text: '' });
  const bearings = state.siege?.bearings || [];
  for (let i = 0; i < bearings.length && i < SIEGE_SLOTS; i++) {
    if (Number.isFinite(bearings[i])) out.push({ id: `siege:${i}`, kind: 'siege', bearing: bearings[i], text: '' });
  }
  if (state.hearthLit === false) dest('hearth', HEARTH_BRAZIER.x, HEARTH_BRAZIER.z);
  else dest('home', 0, 0);
  const mission = GameMethods.mission?.mark();
  if (mission) dest('mission', mission.x, mission.z, mission.hideWithin);
  const tale = taleMark();
  if (tale?.kind === 'tale') dest('tale', tale.x, tale.z, HIDE_WITHIN_M.tale, true);
  // What the player has marked on their map (ui/map/LandMapPage.tsx).
  if (state.landMark) dest('mark', state.landMark.x, state.landMark.z, 5, true);
  // The lantern by the gate, for whoever is about the village while today's islands still have something for them: two ran past it.
  const up = GameMethods.mission?.lantern?.();
  if (up?.fresh && (goal?.kind === 'road' || Math.hypot(up.x - pp.x, up.z - pp.z) < 130)) dest('road', up.x, up.z, 2);
  const star = GameMethods.mission?.secrets.stars.lying(pp);
  if (star) dest('star', star.x, star.z, HIDE_WITHIN_M.star, true);
  const fire = fireRoad(state, pp), shrine = far && !fire ? darkShrine(state, pp, cache) : null; // with the fire out, the lit one that has a light for it
  if (fire?.line === 'road.light.fetch') dest('shrine', fire.to.x, fire.to.z); else if (shrine) dest('shrine', shrine.worldX, shrine.worldZ);
  const legend = mobsQuery.entities.find((e) => isLegend(e.type) && e.health > 0);
  if (legend) dest('legend', legend.position.x, legend.position.z);
  const cave = far ? GameMethods.mission?.caves.mouth(pp) : null;
  if (cave) dest('cave', cave.x, cave.z);
  if (lairTold(state)) { const bh = blightHeartSite(); dest('blight', bh.x, bh.z); }
  const seen = goal?.kind === 'npc' ? goal : tale?.kind === 'npc' ? tale : null;
  if (seen) dest('npc', seen.x, seen.z, HIDE_WITHIN_M.npc, true);
  const near = mates().map((f) => ({ f, m: Math.round(Math.hypot(f.x - pp.x, f.z - pp.z)) })).filter(({ m }) => m > HIDE_WITHIN_M.mate!).sort((a, b) => a.m - b.m).slice(0, MATE_SLOTS);
  near.forEach(({ f, m }, i) => out.push({ id: `mate:${i}`, kind: 'mate', bearing: bearingTo(f.x, f.z, pp.x, pp.z), text: `${shortText(f, state.locale)} ${t('hud.distance', { m })}`, who: colourHex(f.colour) }));
  let chests = 0;
  for (const c of (far && props.chests) || []) {
    if (chests >= CHEST_SLOTS) break;
    if (props.openedChestIds?.has(c.id)) continue;
    if (Math.hypot(c.position[0] - pp.x, c.position[2] - pp.z) > CHEST_RANGE_M) continue;
    out.push({ id: `chest:${chests}`, kind: 'chest', bearing: bearingTo(c.position[0], c.position[2], pp.x, pp.z), text: '' });
    chests += 1;
  }
  return out;
}
