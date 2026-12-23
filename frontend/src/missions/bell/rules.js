// rules.js — the Sunken Bell's story as a record and what changes it, pure. Every event may come at any time and in any
// order (a player who builds a stair to the chest has simply been clever), so nothing here asks what stage it is: each
// event sets what it proves, and the objective is read from the record.
//
// The record: { tide: 0 | 1 | 2, heard, seen, low, power, tolled, warden, done }.
import { BELLS } from './plan.js';

export const FRESH = Object.freeze({ tide: 2, heard: false, seen: false, low: false, power: false, tolled: false, warden: false, done: false });
const FLAGS = ['heard', 'seen', 'low', 'power', 'tolled', 'warden', 'done'];

/** A saved record made safe. What a flag proves is kept proven: the treasure was not reached past a living Warden. */
export function sanitize(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ...FRESH };
  const s = { tide: [0, 1, 2].includes(raw.tide) ? raw.tide : FRESH.tide };
  for (const f of FLAGS) s[f] = raw[f] === true;
  if (s.done) s.warden = true;
  if (s.warden) s.tolled = true;
  if (s.tolled) { s.power = true; s.tide = 0; }
  return s;
}

/** What an event does to the record: the same object when it does nothing. */
export function step(s, event, arg) {
  switch (event) {
    case 'heard':
      return s.heard ? s : { ...s, heard: true };
    case 'seen':
      return s.seen ? s : { ...s, heard: true, seen: true };
    case 'ring': {
      const bell = BELLS[arg];
      // Once the great bell has called the water out there is none left to call.
      if (!bell || s.tolled || (s.tide === bell.tide && (arg !== 'low' || s.low))) return s;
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

/** The one thing to do next, as a line key (missions/strings.js), or null once the mission is done. `dug` says whether the
 *  sand plug has been opened, `inShaft` whether the player stands behind it, where high water is the way up. */
export function objective(s, dug = false, inShaft = false) {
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
