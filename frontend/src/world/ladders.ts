// ladders.ts: every ladder that hangs in the land. travel/ladder.ts is how one goes up it.
import type { Point } from '../types/place.ts';
import { WATCHTOWER } from './hubLayout.ts';

/** The foot's centre between its rails, the way it faces out (ox, oz), and the height its top is stepped off at; `goes`: how fast it goes by itself, m/s, if what it hangs from walks. */
export interface Ladder extends Readonly<Point> { readonly ox: number; readonly oz: number; readonly top: number; readonly goes?: Readonly<Point> }
export const LADDERS = new Set<Ladder>([WATCHTOWER.ladder]);
/** Another one; answers the way to take it down. Whoever has a hand on it then falls. */
export function addLadder(l: Ladder) { LADDERS.add(l); return () => { LADDERS.delete(l); }; }
