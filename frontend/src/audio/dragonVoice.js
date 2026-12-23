// dragonVoice.js: what the dragon sounds like. A move is heard as it winds up, so the ear gets the warning that the mark on
// the ground gives the eye; then as it lands. Events are the move machine's (game/dragonMoves.js stepDragon).

/** Full loudness within this many metres of the dragon: the arena. */
export const DRAGON_HEARD_M = 45;

const GROWL = 'aggroGrowl:dragon';
const WINDUP = {
  bite: [GROWL, 1.1], diveBite: ['wingFlap', 0.9], diveBomb: [GROWL, 0.85], tailSweep: ['wingFlap', 0.75],
  roar: ['roar', 1], summon: ['roar', 0.8], lava: ['dragonBreath', 1], fireball: [GROWL, 1.25],
};
const LANDED = { bite: ['attack', 0.75], diveBite: ['attack', 0.75], diveBomb: ['slam', 0.8], tailSweep: ['swing:heavy', 0.7] };

/** `[voice, playback rate]` for an event, or null when it is silent. */
export function dragonVoice({ type, move }) {
  if (type === 'windup') return WINDUP[move] ?? null;
  if (type === 'launch') return ['ignite', 0.7];
  if (type === 'strike' || type === 'whiff') return LANDED[move] ?? null;
  return null;
}
