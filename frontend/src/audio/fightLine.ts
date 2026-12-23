/**
 * The way to the fight's sounds from anywhere in the game: `fightLine.hear?.strikes(...)`. Null until the bank is in, a few
 * seconds after the player's first gesture, so a caller that needs a sound at once falls back on an old voice.
 */
import type { HearFight } from './fightAudio.ts';

export const fightLine: { hear: HearFight | null } = { hear: null };
