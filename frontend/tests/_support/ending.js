// The ending (src/ui/ending/) in a test: its choices wake once the telling is over and the hands are still, three seconds
// and a half that pass here at once.
import { act, screen } from '@testing-library/react';
import { vi } from 'vitest';
import { STILL_MS, TELLING_MS } from '../../src/ui/ending/EndingScreen.tsx';
import { whenLoaded } from './whenLoaded.js';

/** Puts the ending up with `open`, lets it be told, and answers its choice `id` ('stay', 'again', 'new', 'home'). */
export async function endingChoice(id, open) {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    open();
    const choices = await whenLoaded(() => screen.queryByTestId('ending-choices'));
    act(() => { vi.advanceTimersByTime(TELLING_MS + STILL_MS); });
    if (!choices.hasAttribute('data-awake')) throw new Error('the ending is still being told');
  } finally { vi.useRealTimers(); }
  return screen.getByTestId(`ending-${id}`);
}
