// rules.js — the Mirror Shrine's story as a record, pure, as missions/bell/rules.js is: every event may come at any time, and
// sets what it proves. A door that has woken stays awake, so no turn of a mirror can shut the way back.
//
// The record: { heard, seen, turns: { a, b, c, d }, first, hand, power, court, keeper, done }.
import { MIRRORS, MIRROR_KEYS } from './plan.js';
import { TURNS } from './beam.js';

const FLAGS = ['heard', 'seen', 'first', 'hand', 'power', 'court', 'keeper', 'done'];
const found = () => Object.fromEntries(MIRROR_KEYS.map((k) => [k, MIRRORS[k].turn]));
export const FRESH = Object.freeze({ ...Object.fromEntries(FLAGS.map((f) => [f, false])), turns: Object.freeze(found()) });

export function sanitize(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ...FRESH };
  const s = { turns: found() };
  for (const f of FLAGS) s[f] = raw[f] === true;
  for (const k of MIRROR_KEYS) if (Number.isInteger(raw.turns?.[k]) && raw.turns[k] >= 0 && raw.turns[k] < TURNS) s.turns[k] = raw.turns[k];
  if (s.done) s.keeper = true;
  if (s.keeper) s.court = true;
  if (s.court) s.power = true;
  if (s.power) s.hand = true;
  if (s.hand) s.first = true;
  return s;
}

const set = (s, flag) => (s[flag] ? s : { ...s, [flag]: true });

export function step(s, event, arg) {
  switch (event) {
    case 'heard': return set(s, 'heard');
    case 'seen': return set(s, 'seen');
    case 'turn': return MIRROR_KEYS.includes(arg) ? { ...s, turns: { ...s.turns, [arg]: (s.turns[arg] + 1) % TURNS } } : s;
    case 'lit': return ['first', 'hand', 'court'].includes(arg) ? set(s, arg) : s;
    case 'power': return set(s, 'power');
    case 'keeper': return set(s, 'keeper');
    case 'treasure': return s.keeper ? set(s, 'done') : s;
    default: return s;
  }
}

/** The next step's line key, or null once the mission is done. */
export function objective(s) {
  if (s.done) return null;
  if (!s.seen) return 'mission.mirror.go.climb';
  if (s.keeper) return 'mission.mirror.go.treasure';
  if (s.court) return 'mission.mirror.go.keeper';
  if (s.power) return 'mission.mirror.go.high';
  if (s.hand) return 'mission.mirror.go.chest';
  return s.first ? 'mission.mirror.go.three' : 'mission.mirror.go.one';
}
