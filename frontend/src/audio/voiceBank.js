// voiceBank.js — when a synth voice is made. The bank's voices are about forty buffers written sample by sample, a fifth of
// a second of the main thread if they are all made as the page opens, and most are never heard: the recorded bank replaces
// them after the first gesture (audio/recordedVoices.js). So a voice is made the first time it is asked for, and the ones
// nobody has asked for yet are made one at a time in a worker, so a fight rarely waits for one.

/** Puts `name` in the bank unmade: reading it makes it, once, and writing it (a recorded take) means it is never made. A
 *  recorded take that is there already stays. */
export function holdVoice(bank, name, make, ctx) {
  if (Object.getOwnPropertyDescriptor(bank, name)?.value?.takes) return;
  const settle = (value) => Object.defineProperty(bank, name, { value, writable: true, enumerable: true, configurable: true });
  Object.defineProperty(bank, name, {
    enumerable: true,
    configurable: true,
    get() { const voice = make(ctx); settle(voice); return voice; },
    set: settle,
  });
}

const unmade = (bank) => Object.keys(bank).find((name) => Object.getOwnPropertyDescriptor(bank, name).get);
const later = (fn) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(fn) : setTimeout(fn, 50));
const never = (id) => (typeof cancelIdleCallback === 'function' ? cancelIdleCallback(id) : clearTimeout(id));

/**
 * Makes the bank's unmade voices, one at a time while the page has nothing to do: by `maker` (audio/voiceMaker.js), off the
 * page, or here where there is none or it does not know the voice. Returns the stop.
 * @param {object} bank
 * @param {{ make: (name: string) => Promise<any>, stop: () => void } | null} [maker]
 */
export function makeVoicesWhenIdle(bank, maker = null) {
  let id = null, stopped = false;
  const here = new Set();
  const next = () => { if (!stopped) id = later(one); };
  const one = () => {
    const name = unmade(bank);
    if (name === undefined) { maker?.stop(); return; }
    if (maker && !here.has(name)) {
      maker.make(name).then((voice) => {
        here.add(name);
        // It may have been asked for, or recorded, meanwhile.
        if (voice && Object.getOwnPropertyDescriptor(bank, name).get) bank[name] = voice;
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
