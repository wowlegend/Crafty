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
