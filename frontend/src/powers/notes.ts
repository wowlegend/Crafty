// notes.ts: what friends' browsers tell each other of their powers, by number (mirror.ts writes and reads each).
import type { VoiceName } from '../audio/voiceNames.ts';

/** The first number of a record: what it is of. */
export const NOTE = Object.freeze({
  picture: 0, flight: 1, patch: 2, pillar: 3, hole: 4, shade: 5, idol: 6, spike: 7, sea: 8, sky: 9, arms: 10, thrown: 11,
  sound: 12, goesOff: 13, pounds: 14, held: 15, worn: 16, great: 17, lit: 18, blades: 19, toll: 20, flash: 21, bonds: 22, twister: 23,
  left: 24, small: 25, crate: 26,
});
/** What friends hear of each other's powers. A new one goes at the end. */
export const VOICES = [
  'ignite', 'hookShot', 'freeze', 'zap', 'rune', 'thunder', 'hurl', 'blockBreak', 'dragonBreath', 'freezeShatter', 'aggroGrowl', 'aggroGrowl:dragon',
  'magicExplosion', 'parry', 'slam', 'splash', 'swing:heavy', 'greatBell', 'clang', 'coin',
] as const satisfies readonly VoiceName[];
export const noteOf = (name: string) => (VOICES as readonly string[]).indexOf(name);
