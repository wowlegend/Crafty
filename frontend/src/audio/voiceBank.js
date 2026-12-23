// voiceBank.js — when a synth voice is made. The bank's voices are about forty buffers written sample by sample, a fifth of
// a second of the main thread if they are all made as the page opens, and most are never heard: the recorded bank replaces
// them after the first gesture (audio/recordedVoices.js). So a voice is made the first time it is asked for, and the ones
// nobody has asked for yet are made one at a time while the page has nothing to do, so a fight rarely waits for one.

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

/** Makes the bank's unmade voices, one an idle moment. Returns the stop. */
export function makeVoicesWhenIdle(bank) {
  let id = null;
  const one = () => {
    const name = unmade(bank);
    if (name === undefined) return;
    try { void bank[name]; } catch { bank[name] = null; } // a voice that cannot be made is silent, not asked for again
    id = later(one);
  };
  id = later(one);
  return () => never(id);
}
