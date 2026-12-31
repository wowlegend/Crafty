// vigilRoad.ts: what to do now while the night is held, and where: the line under the compass and the compass itself (roadLine.ts, ui/following.ts). What only
// the running world knows of it, vigil/run.ts writes into `seen` four times a second, on each page for its own player.
import type { Line } from '../i18n/i18n.ts';
import { GAME_UNITS_PER_SECOND, HALF_CYCLE_UNITS } from '../game/dayNight.ts';
import type { GameState } from '../store/gameState.ts';
import type { Flat } from '../types/place.ts';
import { PACE, type Fuel, type Load } from '../game/vigil.ts';

/** `dark`: seconds in the dark; `hands`: whether there is something in them; `beast` and `tree` the nearest. */
export const seen: { dark: number; hands: Load | null; beast: Flat | null; tree: Flat | null } = { dark: 0, hands: null, beast: null, tree: null };

/** Everybody is called home so long before the dark comes, seconds. */
const DUSK_S = 14;
const LINE_OF: Readonly<Record<Fuel, Line>> = { log: 'vigil.road.log', horn: 'vigil.road.horn', heart: 'vigil.road.heart', star: 'vigil.road.star' };
/** The dearest first; a log only while no tree is nearer. */
const ORDER: readonly Fuel[] = ['heart', 'horn', 'star'];
const HOME: Flat = Object.freeze({ x: 0.5, z: -3.9 });
const flat = (a: Flat, b: Flat) => Math.hypot(a.x - b.x, a.z - b.z);

export function vigilRoad(s: Pick<GameState, 'isDay' | 'gameTime' | 'dawnRush'> & Partial<Pick<GameState, 'vigil' | 'hearthFlame'>>, p: Flat | null | undefined): { line: Line; to: Flat | null; kind: 'home' | 'foe' | 'tale' } {
  const { line, to } = asks(s, p);
  return { line, to, kind: to === HOME ? 'home' : to && to === seen.beast ? 'foe' : 'tale' };
}
function asks(s: Parameters<typeof vigilRoad>[0], p: Flat | null | undefined): { line: Line; to: Flat | null } {
  const v = s.vigil!, at = p ?? HOME;
  if (v.out !== null) return { line: 'vigil.road.out', to: HOME };
  if (seen.dark > 0.5) return { line: 'vigil.road.dark', to: HOME };
  if (seen.hands) return { line: 'vigil.road.carry', to: HOME };
  const near = v.loads.filter((o) => o.by === null).sort((a, b) => flat(a, at) - flat(b, at));
  // By night the fire burns down: what lies within reach of its light, or else the next tree, is what it needs.
  if (!s.isDay && !s.dawnRush && (s.hearthFlame ?? 1) <= 0.5) {
    const o = near.find((l) => l.kind !== 'star' && flat(l, HOME) < 40);
    return o ? { line: LINE_OF[o.kind], to: o } : { line: 'vigil.road.low', to: seen.tree };
  }
  if (!s.isDay) return s.dawnRush ? { line: near.some((o) => o.kind === 'heart') ? 'vigil.road.heart' : 'vigil.road.night', to: near.find((o) => o.kind === 'heart') ?? HOME } : { line: 'vigil.road.night', to: HOME };
  const log = near.find((o) => o.kind === 'log');
  if (v.held === 0 && v.step === 0 && v.fed === 0 && log) return { line: 'vigil.road.first', to: log };
  if (HALF_CYCLE_UNITS - (s.gameTime % HALF_CYCLE_UNITS) < DUSK_S * GAME_UNITS_PER_SECOND * PACE.day) return { line: 'vigil.road.dusk', to: HOME };
  for (const kind of ORDER) { const o = near.find((l) => l.kind === kind); if (o) return { line: LINE_OF[kind], to: o }; }
  if (seen.beast) return { line: 'vigil.road.beast', to: seen.beast };
  if (log && (!seen.tree || flat(log, at) < flat(seen.tree, at) + 12)) return { line: 'vigil.road.log', to: log };
  return { line: 'vigil.road.tree', to: seen.tree };
}
