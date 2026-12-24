// blows.ts: the blows that a tree, a stump, a boulder or an ore has taken, by whoever's hand: two who strike at one help each other. Each browser
// counts for itself and hears of the others' by the world's leader. Whoever lands the last is paid.
import { EVENTS, emit, on } from '../game/eventBus.ts';
import { GameMethods } from '../GameMethods.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { breakVoice } from '../audio/voicePick.ts';
import { maySound } from '../net/gentle.ts';
import { act, inSession, isNumber, onAct } from '../net/role.ts';
import { me, players } from '../net/players.ts';
import type { Point } from '../types/place.ts';

const KINDS = ['tree', 'stump', 'lying', 'ore'] as const;
export type Struck = (typeof KINDS)[number];
/** The most that are remembered at once. */
const MOST = 200;
/** How far from what they strike a player may stand, m: the build ray's reach, and the way they have run since. */
const REACH_M = 16;

const taken = new Map<string, number>();
const nameOf = (what: Struck, { x, y, z }: Point) => `${what} ${x}_${y}_${z}`;
function add(what: Struck, cell: Point) {
  const key = nameOf(what, cell), n = (taken.get(key) ?? 0) + 1;
  taken.set(key, n);
  if (taken.size > MOST) taken.delete(taken.keys().next().value!);
  return n;
}

/** One more blow of this player's on `what`, known by its cell: how many it has taken now. */
export function strikes(what: Struck, cell: Point): number {
  const n = add(what, cell);
  if (inSession()) act('world.strike', { w: KINDS.indexOf(what), ...cell }, me());
  return n;
}
/** It is down: one that grows there again begins anew. */
export const isDown = (what: Struck, cell: Point) => { taken.delete(nameOf(what, cell)); };

/** How a friend's blow looks here, which goes the way (dx, dz): what flies off, and where; null when it is not in this land. */
type Shows = (cell: Point, dx: number, dz: number) => { block: number; colour: string; at: Point } | null;
const shows = new Map<Struck, Shows>();
export const showsBlow = (what: Struck, fn: Shows) => { shows.set(what, fn); };

onAct('world.strike', (a, by) => {
  const { w, x, y, z } = a ?? {};
  if (!isNumber(w) || !KINDS[w] || ![x, y, z].every(Number.isInteger) || Math.hypot((x as number) - by.x, (z as number) - by.z) > REACH_M) return;
  emit(EVENTS.struck, w, [x as number, y as number, z as number], by.id);
});
on(EVENTS.struck, (w, [x, y, z], by) => {
  const what = KINDS[w];
  if (!what || by === me().id) return;
  const cell = { x, y, z }, from = players().find((p) => p.id === by) ?? me(), dx = x + 0.5 - from.x, dz = z + 0.5 - from.z, far = Math.hypot(dx, dz) || 1;
  add(what, cell);
  const chips = shows.get(what)?.(cell, dx / far, dz / far);
  if (!chips) return;
  const { block, colour, at } = chips;
  GameMethods.scatter?.breakUp(block, colour, at.x - 0.5, at.y - 0.5, at.z - 0.5, 0.5);
  if (maySound()) useGameStore.getState().playSpatialSound?.(breakVoice(block), [at.x, at.y, at.z], 1, 40);
});
