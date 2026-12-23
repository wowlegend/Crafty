// voice.worker.js — makes the synth voices off the page: a long bell is a third of a second of sines, and made on the page
// it was a frozen frame in the middle of play. `{ name, sampleRate }` in; `{ name, channels }` out, or `channels: null` for
// a voice this bundle does not know, which the page then makes itself (audio/voiceBank.js).
import { FISHING_VOICES } from '../fishing/voices.ts';
import { VOICES as bell } from '../missions/bell/voices.ts';
import { VOICES as mirror } from '../missions/mirror/voices.ts';
import { VOICES as pup } from '../missions/pup/voices.ts';
import { VOICES as rift } from '../missions/rift/voices.ts';
import { VOICES as tower } from '../missions/tower/voices.ts';
import { MISSION_VOICES } from '../missions/voices.ts';
import { BLOOD_VOICES, NIGHT_VOICES } from '../night/voices.ts';
import { VOICES as ship } from '../ship/voices.ts';
import { TRAVEL_VOICES } from '../travel/voices.ts';
import { VOICES } from './synthVoices.ts';
import type { MadeVoiceName } from './voiceNames.ts';

type Make = (ctx: BaseAudioContext) => AudioBuffer | null;
type Channels = Float32Array<ArrayBuffer>[];
export interface MadeVoice { name: string; channels: Channels | null }
// Every bank there is: one left out does not compile.
const makers: Readonly<Record<MadeVoiceName, Make>> = {
  ...FISHING_VOICES, ...ship, ...rift, ...tower, ...pup, ...mirror, ...bell, ...MISSION_VOICES, ...TRAVEL_VOICES, ...BLOOD_VOICES, ...NIGHT_VOICES, ...VOICES,
};
const makerOf = (name: string) => (Object.hasOwn(makers, name) ? makers[name as MadeVoiceName] : null);

/** As much of an AudioContext as a voice asks for: a worker has none. */
const context = (sampleRate: number) => ({
  sampleRate,
  createBuffer(count: number, length: number) {
    const channels = Array.from({ length: count }, () => new Float32Array(length));
    return { length, sampleRate, numberOfChannels: count, duration: length / sampleRate, getChannelData: (i: number) => channels[i] };
  },
}) as unknown as BaseAudioContext;

self.onmessage = ({ data: { name, sampleRate } }: MessageEvent<{ name: string; sampleRate: number }>) => {
  let channels: Channels | null = null;
  try {
    const voice = makerOf(name)?.(context(sampleRate));
    if (voice) channels = Array.from({ length: voice.numberOfChannels }, (_, i) => voice.getChannelData(i));
  } catch { /* the page makes it, or finds the same fault */ }
  self.postMessage({ name, channels } satisfies MadeVoice, { transfer: channels ? channels.map((c) => c.buffer) : [] });
};
