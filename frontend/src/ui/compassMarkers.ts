// compassMarkers.ts: what the compass shows this frame. The places far off come once the first night is behind the player (game/road.ts settled), and
// the Heart once a piece of the ring is mended; a siege's bearings are from the Hearth, so they read the same wherever the player stands.
import { blightHeartSite } from '../world/blightHeart.ts';
import { t, type Line } from '../i18n/i18n.ts';
import { HEARTH_BRAZIER } from '../world/homeAnchor.ts';
import { bearingTo, type Marker, type MarkerKind } from './compassLayout.ts';
import { GameMethods } from '../GameMethods.ts';
import { darkShrine, followed, taleMark, type ShrineCache } from './following.ts';
import { settled } from '../game/road.ts';
import { mended } from '../game/story.ts';
import type { GameState } from '../store/gameState.ts';
import type { Flat } from '../types/place.ts';

export const CARDINALS: readonly (readonly [Line, degrees: number])[] = [['compass.n', 0], ['compass.ne', 45], ['compass.e', 90], ['compass.se', 135], ['compass.s', 180],
  ['compass.sw', -135], ['compass.w', -90], ['compass.nw', -45]];
// Hide a destination while standing on it, and far chests, which are not where the player is going.
const HIDE_WITHIN_M: Readonly<Partial<Record<MarkerKind, number>>> = { home: 6, hearth: 3, shrine: 8, cave: 5, blight: 12, npc: 3, tale: 4, foe: 2 };
const CHEST_RANGE_M = 80;
export const CHEST_SLOTS = 6;
export const SIEGE_SLOTS = 2; // as many as a night's waves come from (night/siegeDirector.ts bearingCount)

export interface Mark extends Marker { text: string }
export interface CompassProps { bossActive: boolean; chests?: readonly { id: number; position: readonly number[] }[]; openedChestIds?: ReadonlySet<number> }
export interface CompassCache extends ShrineCache { goal?: ShrineCache }

/** `pp` is where the player stands, and `cache` an object the caller keeps from frame to frame, empty at first. */
export function markersNow(state: GameState, pp: Flat, props: CompassProps, cache: CompassCache): Mark[] {
  const out: Mark[] = [];
  for (const [key, deg] of CARDINALS) out.push({ id: `cardinal:${key}`, kind: 'cardinal', bearing: (deg * Math.PI) / 180, text: t(key) });
  const goal = followed(state, pp, (cache.goal ??= {}));
  const dest = (kind: MarkerKind, x: number, z: number, near = HIDE_WITHIN_M[kind] ?? -1, says = false) => {
    const m = Math.round(Math.hypot(x - pp.x, z - pp.z));
    if (m <= near) return;
    const on = goal?.kind === kind;
    out.push({ id: kind, kind, bearing: bearingTo(x, z, pp.x, pp.z), text: on || says ? t('hud.distance', { m }) : '', followed: on });
  };
  // A new player's first fight: what comes at them, and nothing else.
  if (state.coach) { if (goal) dest(goal.kind, goal.x, goal.z); return out; }
  const far = settled(state);
  const bossPos = props.bossActive && state.getBossPosition ? state.getBossPosition() : null;
  if (bossPos) dest('boss', bossPos[0], bossPos[2]);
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
  const shrine = far ? darkShrine(state, pp, cache) : null;
  if (shrine) dest('shrine', shrine.worldX, shrine.worldZ);
  const cave = far ? GameMethods.mission?.caves.mouth(pp) : null;
  if (cave) dest('cave', cave.x, cave.z);
  if (far && (mended(state.missions) > 0 || state.bossDefeated)) { const bh = blightHeartSite(); dest('blight', bh.x, bh.z); }
  const seen = goal?.kind === 'npc' ? goal : tale?.kind === 'npc' ? tale : null;
  if (seen) dest('npc', seen.x, seen.z, HIDE_WITHIN_M.npc, true);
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
