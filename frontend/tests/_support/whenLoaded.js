// The page brings much of itself in later (a panel, a hand's model, the death screen: each an import() of its own).
// testing-library's findBy and waitFor give up after a second of the wall's clock, and a busy machine may spend longer than
// that on reading one file. This waits for the imports themselves, so it is as patient as the machine is slow, and answers
// at once when nothing more is on its way. It sees imports alone: for a body, whose moves are unzipped off this thread,
// await its own load at the top of the file (render/characterModels.ts loadCharacterModel).
import { act } from '@testing-library/react';
import { vi } from 'vitest';

const there = (found) => (Array.isArray(found) ? found.length > 0 : !!found);

/**
 * What `find` answers once it answers something, or its last answer when all that was asked for has come and been drawn.
 * `frame` draws one, for a scene stepped by hand (tests/gates/_r3f.jsx). What has come may ask for more: ten times over.
 */
export async function whenLoaded(find, frame = null) {
  let found = null;
  for (let i = 0; i < 10 && !there(found); i++) {
    await act(() => vi.dynamicImportSettled());
    await frame?.();
    found = find();
  }
  return found;
}

// The machine's own, whatever clock a test puts in their place.
const { setTimeout: later } = globalThis, now = performance.now.bind(performance);

/**
 * `find` once it answers something, a frame at a time, for what comes from a file and is unpacked off this thread (a hero, a body's
 * moves): no import says when. After a few frames it leaves the machine room between two, and it gives up only after both
 * four thousand frames and ten seconds, so neither quick frames nor a busy machine end it early.
 */
export async function whenDrawn(find, frame) {
  const since = now();
  for (let i = 0; i < 4000 || now() - since < 10_000; i++) {
    await frame();
    const found = find();
    if (there(found)) return found;
    await new Promise((next) => { if (i < 100) setImmediate(next); else later(next, 2); });
  }
  throw new Error(`four thousand frames and it has not come: ${find}`);
}
