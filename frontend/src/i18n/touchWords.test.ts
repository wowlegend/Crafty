import { expect, it, vi } from 'vitest';
import { loadTouchStrings, t } from './i18n.ts';

const line = vi.hoisted(() => ({ up: false }));
vi.mock('./touchStrings.ts', async (real) => { if (!line.up) throw new Error('lost on the way'); return real(); });

it('a phone whose line dropped as the game opened reads its own words once it is back', async () => {
  vi.useFakeTimers();
  await loadTouchStrings(true);
  expect(t('notice.tip.dodge'), 'control: the words are lost').toContain('Shift');
  line.up = true;
  await vi.advanceTimersByTimeAsync(10_000);
  await vi.dynamicImportSettled();
  vi.useRealTimers();
  expect(t('notice.tip.dodge')).not.toContain('Shift');
});
