// voice.worker.js — makes the synth voices off the page: a long bell is a third of a second of sines, and made on the page
// it was a frozen frame in the middle of play. `{ name, sampleRate }` in; `{ name, channels }` out, or `channels: null` for
// a voice this bundle does not know, which the page then makes itself (audio/voiceBank.js).
import { VOICES } from './synthVoices.js';
import { MISSION_VOICES } from '../missions/voices.js';
import { NIGHT_VOICES } from '../night/voices.js';
import { TRAVEL_VOICES } from '../travel/voices.js';

/** @type {any[]} */
const files = Object.values(import.meta.glob('../missions/*/voices.{js,ts}', { eager: true }));
const missions = files.map((m) => m.VOICES);
// The first to hold a name keeps it, as in SoundManager's registerVoices.
const makers = Object.assign({}, ...[VOICES, NIGHT_VOICES, TRAVEL_VOICES, MISSION_VOICES, ...missions].reverse());

/** An AudioContext as far as a voice asks for one. */
const context = (sampleRate) => ({
  sampleRate,
  createBuffer(count, length) {
    const channels = Array.from({ length: count }, () => new Float32Array(length));
    return { channels, length, sampleRate, numberOfChannels: count, duration: length / sampleRate, getChannelData: (i) => channels[i] };
  },
});

self.onmessage = ({ data: { name, sampleRate } }) => {
  let channels = null;
  try { channels = makers[name]?.(context(sampleRate))?.channels ?? null; } catch { /* the page makes it, or finds the same fault */ }
  self.postMessage({ name, channels }, channels ? channels.map((c) => c.buffer) : []);
};
