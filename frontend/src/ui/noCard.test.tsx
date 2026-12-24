// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { whenLoaded } from '../../tests/_support/whenLoaded.js';

const seen = vi.hoisted(() => ({ worlds: 0, loads: 0 }));
vi.mock('../GameScene.tsx', () => ({ GameScene: () => { seen.worlds += 1; return null; } }));
vi.mock('../game/pageReload.ts', () => ({ reloadPage: () => { seen.loads += 1; } }));
vi.mock('../render/rendererBackend.ts', () => ({ cardFound: Promise.resolve(false) }));

it('a browser with no card to draw with is told so over the title, and nothing of the world runs', async () => {
  const { GameScene } = await import('./lazyScene.ts');
  const { queryByTestId, getByRole } = render(<GameScene {...({} as Parameters<typeof GameScene>[0])} />);
  const note = await whenLoaded(() => queryByTestId('no-card'));
  expect(note.textContent).toMatch(/newer browser/);
  expect(note.className, 'the title lies over it').toContain('standstill-first');
  getByRole('button').click();
  expect([seen.worlds, seen.loads]).toEqual([0, 1]);
  cleanup();
});
