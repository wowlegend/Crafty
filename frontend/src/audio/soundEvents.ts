import { EVENTS, on, type EventName } from '../game/eventBus.ts';
import type { VoiceName } from './voiceNames.ts';

/** Each bus event that has a sound, and the voice (audio/synthVoices.ts VOICES) it plays. The night's moments (the kindle,
 *  the windups, a wave, the dawn swell) are voiced by the night chunk, night/voices.ts. */
export const EVENT_VOICES: Readonly<Partial<Record<EventName, VoiceName>>> = {
  [EVENTS.levelUp]: 'levelUp',
  [EVENTS.reward]: 'fanfare',
  [EVENTS.victory]: 'victory',
};

/** Subscribe `play(voice)` to every event in EVENT_VOICES; returns one unsubscribe for all of them. */
export function subscribeEventSounds(play: (voice: VoiceName) => void) {
  const offs = Object.entries(EVENT_VOICES).map(([name, voice]) => on(name as EventName, () => play(voice)));
  return () => { for (const off of offs) off(); };
}
