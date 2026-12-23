// rules.js — the Lost Pup's story as a record, pure, as missions/bell/rules.js is: every event may come at any time, and sets
// what it proves. The trail only ever moves on, so a player who loses it finds it where it was.
//
// The record: { heard, seen, way, found, pack, calm, pet, done }. `way` is the last point of the trail reached.
import { WAYS } from './trail.js';

const FLAGS = ['heard', 'seen', 'found', 'pack', 'pet', 'done'];
export const LAST = WAYS - 1;
/** How many times it must be offered a hand before it comes. */
export const CALLS = 3;
export const FRESH = Object.freeze({ ...Object.fromEntries(FLAGS.map((f) => [f, false])), way: 0, calm: 0 });

const whole = (v, max) => (Number.isInteger(v) && v > 0 ? Math.min(v, max) : 0);

export function sanitize(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ...FRESH };
  const s = {};
  for (const f of FLAGS) s[f] = raw[f] === true;
  s.way = whole(raw.way, LAST);
  s.calm = whole(raw.calm, CALLS);
  if (s.done) s.pet = true;
  if (s.pet) { s.pack = true; s.calm = CALLS; }
  if (s.pack) s.found = true;
  if (s.found) { s.seen = true; s.way = LAST; }
  return s;
}

const set = (s, flag) => (s[flag] ? s : { ...s, [flag]: true });

export function step(s, event, arg) {
  switch (event) {
    case 'heard': case 'seen': return set(s, event);
    case 'way': return whole(arg, LAST) > s.way ? { ...s, seen: true, way: whole(arg, LAST) } : s;
    case 'found': return s.found ? s : { ...s, seen: true, found: true, way: LAST };
    case 'pack': return s.found ? set(s, 'pack') : s;
    case 'calm': {
      if (!s.pack || s.pet) return s;
      const calm = s.calm + 1;
      return { ...s, calm, pet: calm >= CALLS };
    }
    case 'home': return s.pet ? set(s, 'done') : s;
    default: return s;
  }
}

/** The kinds of ground the trail crosses, by the leg that ends at each point: plain prints, two trails at once, prints the
 *  wind keeps covering, and none at all, only a whimper. */
export const LEGS = Object.freeze(['', 'plain', 'plain', 'fork', 'wind', 'wind', 'cry', 'cry']);

/** The next step's line key, or null once the mission is done. */
export function objective(s) {
  if (s.done) return null;
  if (!s.seen) return 'mission.pup.go.den';
  if (s.pet) return 'mission.pup.go.home';
  if (s.pack) return 'mission.pup.go.call';
  if (s.found) return 'mission.pup.go.pack';
  return `mission.pup.go.${LEGS[s.way + 1] || 'cry'}`;
}
