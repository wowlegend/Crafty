// dragonVoice.ts: what the dragon sounds like. A move is heard as it winds up, so the ear gets the warning that the mark on
// the ground gives the eye; then as it lands. Events are the move machine's (game/dragonMoves.ts stepDragon).
import type { DRAGON_MOVES } from '../game/dragonMoves.js';
import type { VoiceName } from './voiceNames.ts';

type Move = keyof typeof DRAGON_MOVES;
/** `[voice, playback rate]` */
type Voiced = readonly [VoiceName, number];

/** Full loudness within this many metres of the dragon: the arena. */
export const DRAGON_HEARD_M = 45;

const GROWL = 'aggroGrowl:dragon';
const WINDUP: Readonly<Record<Move, Voiced>> = {
  bite: [GROWL, 1.1], swoop: ['wingFlap', 0.9], diveBomb: [GROWL, 0.85], tailSweep: ['wingFlap', 0.75], charge: [GROWL, 0.8],
  roar: ['roar', 1], rage: ['roar', 0.85], summon: ['roar', 0.8], barrage: ['roar', 1.15], takeoff: ['wingFlap', 0.8],
  breath: [GROWL, 0.95], lava: ['dragonBreath', 1.15], fireball: [GROWL, 1.25],
};
const LANDED: Readonly<Partial<Record<Move, Voiced>>> = {
  bite: ['attack', 0.75], diveBomb: ['slam', 0.8], tailSweep: ['swing:heavy', 0.7], charge: ['attack', 0.7], swoop: ['swing:heavy', 0.8],
};

/** What an event sounds like, or null when it is silent. */
export function dragonVoice({ type, move }: { type: string; move?: Move }): Voiced | null {
  if (type === 'windup') return (move && WINDUP[move]) ?? null;
  if (type === 'release') return ['dragonBreath', 1];
  if (type === 'fall') return ['death:dragon', 1.3]; // its cry, higher: it is hurt, and it gets up again
  if (type === 'launch') return ['ignite', 0.7];
  if (type === 'strike' || type === 'whiff') return (move && LANDED[move]) ?? null;
  return null;
}
