// @vitest-environment jsdom
// The speed test's page over the whole game: whom its keys reach, and the way back from it.
import { afterEach, expect, it } from 'vitest';
import { act, fireEvent } from '@testing-library/react';
import { useGameStore } from '../store/useGameStore.tsx';
import { openSpeedTest } from './page.tsx';

afterEach(() => { document.body.replaceChildren(); });

const button = (id: string) => document.querySelector<HTMLButtonElement>(`#speed [data-testid="${id}"]`);

it('nothing under it can be pressed or takes a player\'s key, its own first button is in hand, and there is a way back while the world is made', async () => {
  document.body.innerHTML = '<div id="root"><button>Worlds</button></div>';
  const heard: string[] = [];
  expect(useGameStore.getState().controlsCardDone, 'SETUP: a browser that never played').toBe(false);
  await act(async () => openSpeedTest(() => { window.addEventListener('keydown', (e) => heard.push(e.code)); }));
  expect(document.getElementById('root')!.inert).toBe(true);
  expect(document.activeElement).toBe(button('speed-start'));
  expect(useGameStore.getState().controlsCardDone, 'no card of keys comes over what is timed').toBe(true);
  fireEvent.keyDown(document.activeElement!, { code: 'ArrowDown' });
  fireEvent.keyDown(document.body, { code: 'Tab' });
  expect(heard).toEqual([]);
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW' })); // the test at play
  expect(heard).toEqual(['KeyW']);
  await act(async () => button('speed-start')!.click());
  expect(button('speed-start')).toBeNull();
  expect(button('speed-leave')).toBeTruthy();
});
