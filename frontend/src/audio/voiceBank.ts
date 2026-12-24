// voiceBank.js — when a synth voice is made. The bank's voices are about forty buffers written sample by sample, a fifth of
// a second of the main thread if they are all made as the page opens, and most are never heard: the recorded bank replaces
// them after the first gesture (audio/recordedVoices.js). So a voice is made the first time it is asked for, and the ones
// nobody has asked for yet are made one at a time in a worker, so a fight rarely waits for one.

import type { VoiceMaker } from './voiceMaker.ts';

type Id = ReturnType<typeof setTimeout> | number | undefined;
/** Puts `name` in the bank unmade: reading it makes it, once, and writing it (a recorded take) means it is never made. A
 *  recorded take that is there already stays. */
type Make = (ctx: BaseAudioContext) => AudioBuffer | null;
type Held = AudioBuffer | { takes: AudioBuffer[] } | null | undefined;
/** A voice by its name; one not made yet is a getter. */
type Bank = Record<string, Held>;

export function holdVoice(bank: Bank, name: string, make: Make, ctx: BaseAudioContext) {
  if (Object.getOwnPropertyDescriptor(bank, name)?.value?.takes) return;
  const settle = (value: Held) => Object.defineProperty(bank, name, { value, writable: true, enumerable: true, configurable: true });
  Object.defineProperty(bank, name, {
    enumerable: true,
    configurable: true,
    get() { const voice = make(ctx); settle(voice); return voice; },
    set: settle,
  });
}

const isUnmade = (bank: Bank, name: string) => !!Object.getOwnPropertyDescriptor(bank, name)?.get;
const later = (fn: () => void, within?: number): Id => (typeof requestIdleCallback === 'function' ? requestIdleCallback(fn, within ? { timeout: within } : undefined) : setTimeout(fn, 50));
const never = (id: Id) => (typeof cancelIdleCallback === 'function' ? cancelIdleCallback(id as number) : clearTimeout(id));

/**
 * Makes the bank's unmade voices, one at a time while the page has nothing to do: by `maker` (audio/voiceMaker.js), off the
 * page, or here where there is none or it does not know the voice. One that `rests` is left unmade until it is asked for. Returns the stop.
 */
export function makeVoicesWhenIdle(bank: Bank, maker: VoiceMaker | null = null, rests: (name: string) => boolean = () => false): () => void {
  let id: Id, stopped = false;
  const here = new Set<string>();
  const wanted = (name: string) => isUnmade(bank, name) && !rests(name);
  // Asking the worker costs the page nothing, so a busy one, which may never call itself idle, asks all the same.
  const next = () => { if (!stopped) id = later(one, maker ? 1000 : undefined); };
  const one = () => {
    const name = Object.keys(bank).find(wanted);
    if (name === undefined) { maker?.stop(); return; }
    if (maker && !here.has(name)) {
      maker.make(name).then((voice) => {
        here.add(name);
        // It may have been asked for, recorded or sent to rest meanwhile.
        if (voice && wanted(name)) bank[name] = voice;
        next();
      });
      return;
    }
    try { void bank[name]; } catch { bank[name] = null; } // a voice that cannot be made is silent, not asked for again
    next();
  };
  next();
  return () => { stopped = true; never(id); };
}
