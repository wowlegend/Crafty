// The ending (src/ui/ending/) in a test: its choices wake once the telling is over and the hands are still.
import { screen, waitFor } from '@testing-library/react';

/** The choice `id` ('stay', 'again', 'new', 'home'), once it answers a press. */
export async function endingChoice(id) {
  await waitFor(() => {
    if (!screen.getByTestId('ending-choices').hasAttribute('data-awake')) throw new Error('the ending is still being told');
  }, { timeout: 8000 });
  return screen.getByTestId(`ending-${id}`);
}
