// rules.ts — the Sunken Bell's story as a record and what changes it, pure. Every event may come at any time and in any
// order (a player who builds a stair to the chest has simply been clever), so nothing here asks what stage it is: each
// event sets what it proves, and the objective is read from the record.
import type { Unread } from '../types.ts';
import { BELLS, type BellKey, type Tide } from './plan.ts';
import type { Line } from '../../i18n/i18n.ts';

const FLAGS = ['heard', 'seen', 'low', 'power', 'tolled', 'warden', 'done'] as const;
type Flag = typeof FLAGS[number];
export type BellStory = Readonly<Record<Flag, boolean> & { tide: Tide }>;
export type BellEvent = 'heard' | 'seen' | 'ring' | 'power' | 'toll' | 'warden' | 'treasure';
export const FRESH: BellStory = Object.freeze({ tide: 2, heard: false, seen: false, low: false, power: false, tolled: false, warden: false, done: false });
const isBell = (k: unknown): k is BellKey => k === 'low' || k === 'mid' || k === 'high';
const isTide = (n: unknown): n is Tide => n === 0 || n === 1 || n === 2;

/** A saved record made safe. What a flag proves is kept proven: the treasure was not reached past a living Warden. */
export function sanitize(raw: Unread<BellStory>): BellStory {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ...FRESH };
  const s = { tide: isTide(raw.tide) ? raw.tide : FRESH.tide } as { -readonly [K in keyof BellStory]: BellStory[K] };
  for (const f of FLAGS) s[f] = raw[f] === true;
  if (s.done) s.warden = true;
  if (s.warden) s.tolled = true;
  if (s.tolled) { s.power = true; s.tide = 0; }
  return s;
}

/** What an event does to the record: the same object when it does nothing. `arg` is the bell that was rung. */
export function step(s: BellStory, event: BellEvent, arg?: unknown): BellStory {
  switch (event) {
    case 'heard':
      return s.heard ? s : { ...s, heard: true };
    case 'seen':
      return s.seen ? s : { ...s, heard: true, seen: true };
    case 'ring': {
      if (!isBell(arg)) return s;
      const bell = BELLS[arg];
      // Once the great bell has called the water out there is none left to call.
      if (s.tolled || (s.tide === bell.tide && (arg !== 'low' || s.low))) return s;
      return { ...s, seen: true, tide: bell.tide, low: s.low || arg === 'low' };
    }
    case 'power':
      return s.power ? s : { ...s, power: true };
    case 'toll':
      return s.tolled || !s.power ? s : { ...s, tolled: true, tide: 0 };
    case 'warden':
      return s.warden || !s.tolled ? s : { ...s, warden: true };
    case 'treasure':
      return s.done || !s.warden ? s : { ...s, done: true };
    default:
      return s;
  }
}

/** The one thing to do next, as a line key (missions/bell/words.ts), or null once the mission is done. `dug` says whether the
 *  sand plug has been opened, `inShaft` whether the player stands behind it, where high water is the way up. */
export function objective(s: BellStory, dug = false, inShaft = false): Line | null {
  if (s.done) return null;
  if (!s.seen) return 'mission.bell.go.dig';
  if (s.warden) return 'mission.bell.go.treasure';
  if (s.tolled) return 'mission.bell.go.warden';
  if (s.power) return 'mission.bell.go.toll';
  if (dug && inShaft) return 'mission.bell.go.rise';
  // The sand and the shaft's door are at the floor and no body dives, so high water means the bells again.
  if (!s.low || s.tide > 0) return s.tide === 2 ? 'mission.bell.go.ring' : 'mission.bell.go.bars';
  return dug ? 'mission.bell.go.rise' : 'mission.bell.go.plug';
}
