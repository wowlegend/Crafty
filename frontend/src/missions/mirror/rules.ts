// rules.ts — the Mirror Shrine's story as a record, pure, as missions/bell/rules.ts is: every event may come at any time, and
// sets what it proves. A door that has woken stays awake, so no turn of a mirror can shut the way back.
import type { Unread } from '../types.ts';
import { MIRRORS, MIRROR_KEYS, type DoorKey, type MirrorKey } from './plan.ts';
import { TURNS } from './beam.ts';
import type { Line } from '../../i18n/i18n.ts';

const FLAGS = ['heard', 'seen', 'first', 'hand', 'power', 'court', 'keeper', 'done'] as const;
type Flag = typeof FLAGS[number];
/** `first`, `hand` and `court` are the doors by the eye that woke them; `turns` is how each mirror stands. */
export type MirrorStory = Readonly<Record<Flag, boolean> & { turns: Readonly<Record<MirrorKey, number>> }>;
export type MirrorEvent = 'heard' | 'seen' | 'turn' | 'lit' | 'power' | 'keeper' | 'treasure';

const found = () => Object.fromEntries(MIRROR_KEYS.map((k) => [k, MIRRORS[k].turn])) as Record<MirrorKey, number>;
export const FRESH: MirrorStory = Object.freeze({ ...Object.fromEntries(FLAGS.map((f) => [f, false])) as Record<Flag, false>, turns: Object.freeze(found()) });
const isMirror = (k: unknown): k is MirrorKey => MIRROR_KEYS.includes(k as MirrorKey);
const isDoor = (k: unknown): k is DoorKey => k === 'first' || k === 'hand' || k === 'court';

/** A story from a save or a friend: anything may stand in it. */
export function sanitize(raw: Unread<MirrorStory>): MirrorStory {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ...FRESH };
  const turns = found();
  const s = { turns } as { -readonly [K in keyof MirrorStory]: MirrorStory[K] };
  const kept = (raw.turns ?? {}) as Partial<Record<MirrorKey, unknown>>;
  for (const f of FLAGS) s[f] = raw[f] === true;
  for (const k of MIRROR_KEYS) { const n = kept[k]; if (typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < TURNS) turns[k] = n; }
  if (s.done) s.keeper = true;
  if (s.keeper) s.court = true;
  if (s.court) s.power = true;
  if (s.power) s.hand = true;
  if (s.hand) s.first = true;
  return s;
}

const set = (s: MirrorStory, flag: Flag): MirrorStory => (s[flag] ? s : { ...s, [flag]: true });

/** `arg` is the mirror that turned, or the door whose eye the light found. */
export function step(s: MirrorStory, event: MirrorEvent, arg?: unknown): MirrorStory {
  switch (event) {
    case 'heard': return set(s, 'heard');
    case 'seen': return set(s, 'seen');
    case 'turn': return isMirror(arg) ? { ...s, turns: { ...s.turns, [arg]: (s.turns[arg] + 1) % TURNS } } : s;
    case 'lit': return isDoor(arg) ? set(s, arg) : s;
    case 'power': return set(s, 'power');
    case 'keeper': return set(s, 'keeper');
    case 'treasure': return s.keeper ? set(s, 'done') : s;
    default: return s;
  }
}

/** The next step's line key, or null once the mission is done. */
export function objective(s: MirrorStory): Line | null {
  if (s.done) return null;
  if (!s.seen) return 'mission.mirror.go.climb';
  if (s.keeper) return 'mission.mirror.go.treasure';
  if (s.court) return 'mission.mirror.go.keeper';
  if (s.power) return 'mission.mirror.go.high';
  if (s.hand) return 'mission.mirror.go.chest';
  return s.first ? 'mission.mirror.go.three' : 'mission.mirror.go.one';
}
