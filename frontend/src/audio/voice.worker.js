// voice.worker.js — makes the synth voices off the page: a long bell is a third of a second of sines, and made on the page
// it was a frozen frame in the middle of play. `{ name, sampleRate }` in; `{ name, channels }` out, or `channels: null` for
// a voice this bundle does not know, which the page then makes itself (audio/voiceBank.js).
import { VOICES } from './synthVoices.js';

// Every voice file of the game, by its place: a voice the worker does not know is made on the page, as a frozen frame.
/** @type {Record<string, any>[]} */
const files = Object.values(import.meta.glob(['../*/voices.{js,ts}', '../missions/*/voices.{js,ts}'], { eager: true }));
const sets = files.flatMap((m) => Object.entries(m).filter(([name]) => name.endsWith('VOICES')).map(([, voices]) => voices));
// The shipped bank keeps its names, as in SoundManager's registerVoices.
const makers = Object.assign({}, ...sets, VOICES);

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
