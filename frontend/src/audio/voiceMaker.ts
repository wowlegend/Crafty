import VoiceWorker from './voice.worker.ts?worker';

import type { MadeVoice } from './voice.worker.ts';
import { sureWorker } from '../utils/sureWorker.ts';

type Done = (voice: AudioBuffer | null) => void;
export interface VoiceMaker { make(name: string): Promise<AudioBuffer | null>; stop(): void }

/** Asks the voice worker for voices: `make(name)` resolves to the voice as an AudioBuffer on `ctx`, or null. */
export function createVoiceMaker(ctx: BaseAudioContext): VoiceMaker {
  let worker: Worker | null = null, gone = false; // gone: its script never came
  const waiting = new Map<string, Done>(); // name -> what to call with its voice
  const answer = (name: string, voice: AudioBuffer | null) => { const done = waiting.get(name); waiting.delete(name); done?.(voice); };
  const giveUp = () => { for (const name of [...waiting.keys()]) answer(name, null); };
  const start = () => {
    const worker = sureWorker(() => new VoiceWorker());
    worker.onerror = () => { gone = true; giveUp(); };
    worker.onmessage = ({ data: { name, channels } }: MessageEvent<MadeVoice>) => {
      if (!channels || ctx.state === 'closed') { answer(name, null); return; }
      const buffer = ctx.createBuffer(channels.length, channels[0].length, ctx.sampleRate);
      channels.forEach((c, i) => buffer.copyToChannel(c, i));
      answer(name, buffer);
    };
    return worker;
  };
  return {
    make: (name) => new Promise((done) => {
      if (gone) { done(null); return; }
      worker ??= start();
      waiting.set(name, done);
      worker.postMessage({ name, sampleRate: ctx.sampleRate });
    }),
    stop() { worker?.terminate(); worker = null; giveUp(); },
  };
}
