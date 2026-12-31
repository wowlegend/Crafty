// voice.job.ts: makes the synth voices off the page: a long bell is a third of a second of sines, and made on the page
// it was a frozen frame in the middle of play. `{ name, sampleRate }` in; `{ name, channels }` out, or `channels: null` for
// a voice this bundle does not know, which the page then makes itself (audio/voiceBank.ts).
import type { Tell } from '../utils/helper.worker.ts';
import { VOICES } from './synthVoices.ts';

type Make = (ctx: BaseAudioContext) => AudioBuffer | null;
type Channels = Float32Array<ArrayBuffer>[];
export interface MadeVoice { name: string; channels: Channels | null }

// Every voice file of the game, by its place: a voice the worker does not know is made on the page, as a frozen frame. Each is whole in here with all
// it imports, so what plays a voice, and asks the store where, stands in another file.
const files = Object.values(import.meta.glob<Record<string, unknown>>(['../*/voices.{js,ts}', '../missions/*/voices.{js,ts}', '../night/lords/voices.ts'], { eager: true }));
const sets = files.flatMap((m) => Object.entries(m).filter(([name]) => name.endsWith('VOICES')).map(([, voices]) => voices as Record<string, Make>));
// The shipped bank keeps its names, as in SoundManager's registerVoices.
const makers: Record<string, Make | undefined> = Object.assign({}, ...sets, VOICES);

/** As much of an AudioContext as a voice asks for: a worker has none. */
const context = (sampleRate: number) => ({
  sampleRate,
  createBuffer(count: number, length: number) {
    const channels = Array.from({ length: count }, () => new Float32Array(length));
    return { length, sampleRate, numberOfChannels: count, duration: length / sampleRate, getChannelData: (i: number) => channels[i] };
  },
}) as unknown as BaseAudioContext;

export const job = ({ name, sampleRate }: { name: string; sampleRate: number }, tell: Tell) => {
  let channels: Channels | null = null;
  try {
    const voice = makers[name]?.(context(sampleRate));
    if (voice) channels = Array.from({ length: voice.numberOfChannels }, (_, i) => voice.getChannelData(i));
  } catch { /* the page makes it, or finds the same fault */ }
  tell({ name, channels } satisfies MadeVoice, channels ? channels.map((c) => c.buffer) : []);
};
