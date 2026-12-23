// voice.worker.js — makes the synth voices off the page: a long bell is a third of a second of sines, and made on the page
// it was a frozen frame in the middle of play. `{ name, sampleRate }` in; `{ name, channels }` out, or `channels: null` for
// a voice this bundle does not know, which the page then makes itself (audio/voiceBank.js).
import { VOICES } from './synthVoices.ts';
import { MISSION_VOICES } from '../missions/voices.ts';
import { NIGHT_VOICES } from '../night/voices.ts';
import { TRAVEL_VOICES } from '../travel/voices.ts';

/** A voice's maker, handed the few things of an AudioContext it asks for. */
type Make = (ctx: ReturnType<typeof context>) => ReturnType<ReturnType<typeof context>['createBuffer']> | null;
const files = Object.values(import.meta.glob<{ VOICES: Record<string, Make> }>('../missions/*/voices.{js,ts}', { eager: true }));
const missions = files.map((m) => m.VOICES);
type Channels = Float32Array<ArrayBuffer>[];
export interface MadeVoice { name: string; channels: Channels | null }
// The first to hold a name keeps it, as in SoundManager's registerVoices.
const makers: Record<string, Make | undefined> = Object.assign({}, ...[VOICES, NIGHT_VOICES, TRAVEL_VOICES, MISSION_VOICES, ...missions].reverse());

/** An AudioContext as far as a voice asks for one. */
const context = (sampleRate: number) => ({
  sampleRate,
  createBuffer(count: number, length: number) {
    const channels = Array.from({ length: count }, () => new Float32Array(length));
    return { channels, length, sampleRate, numberOfChannels: count, duration: length / sampleRate, getChannelData: (i: number) => channels[i] };
  },
});

self.onmessage = ({ data: { name, sampleRate } }: MessageEvent<{ name: string; sampleRate: number }>) => {
  let channels: Channels | null = null;
  try { channels = makers[name]?.(context(sampleRate))?.channels ?? null; } catch { /* the page makes it, or finds the same fault */ }
  self.postMessage({ name, channels } satisfies MadeVoice, { transfer: channels ? channels.map((c) => c.buffer) : [] });
};
