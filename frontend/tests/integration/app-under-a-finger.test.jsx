// @vitest-environment jsdom
// The touch layer hears every finger on the page and cancels the touch of one that is the world's; a button whose touch is cancelled makes no click, and
// Respawn once stood dead under every thumb. The real App without its two scenes; whether a click then comes is for the play specs. There is no Pointer
// Lock here, as on an iPhone, where a death that gave the mouse back threw the whole game away.
import 'three'; // whole, before the parts that ask for it in two ways at once
import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

const reload = vi.hoisted(() => vi.fn());
vi.mock('../../src/render/rendererBackend.ts', () => ({ cardFound: Promise.resolve(true) }));
vi.mock('../../src/GameScene', () => ({ GameScene: () => null }));
vi.mock('../../src/game/pageReload.js', () => ({ reloadPage: reload }));
vi.mock('../../src/input/touchDevice', () => ({ isTouchDevice: () => true }));
import { getInput, setActive } from '../../src/input/inputState.ts';
import { useGameStore } from '../../src/store/useGameStore.tsx';
import '../../src/ui/panels/panelBundle.ts';
import { whenLoaded } from '../_support/whenLoaded.js';

/** A finger down and up on `el`: whether the game took it for the world's. */
function tap(el) {
  const finger = { identifier: 7, target: el, clientX: 0, clientY: 0 };
  const [start, end] = ['touchstart', 'touchend'].map((type) => Object.assign(new Event(type, { bubbles: true, cancelable: true }), { changedTouches: [finger], touches: type === 'touchend' ? [] : [finger] }));
  act(() => { el.dispatchEvent(start); el.dispatchEvent(end); });
  return start.defaultPrevented || end.defaultPrevented;
}
const set = (s) => act(async () => { useGameStore.setState(s); });
afterEach(cleanup);

it('the world takes a touch on the world, and every button over it keeps its own', async () => {
  Element.prototype.setPointerCapture = () => {};
  window.HTMLMediaElement.prototype.play = () => Promise.resolve();
  window.HTMLMediaElement.prototype.pause = () => {};
  localStorage.setItem('crafty_onboarded', '1');
  const { default: App } = await import('../../src/App.tsx');
  render(<App />);
  await set({ isSpawnChunkLoaded: true, worldDrawn: true });
  fireEvent.click(await whenLoaded(() => screen.queryByTestId('title-start')));
  const world = document.body.appendChild(document.createElement('canvas'));
  expect([getInput().active, tap(world)]).toEqual([true, true]);

  expect(tap(await whenLoaded(() => screen.queryByTestId('touch-jump')))).toBe(false);
  // These act on the lift itself (input/touchTap.ts), so what is read is what they did.
  tap(await whenLoaded(() => screen.queryByTestId('touch-bag')));
  expect(useGameStore.getState().showInventory).toBe(true);
  await set({ showInventory: false });
  act(() => { setActive(true); });

  await set({ endingPending: true });
  expect(tap(await whenLoaded(() => screen.queryByRole('button', { name: /keep exploring/i })))).toBe(false);
  await set({ endingPending: false, graphicsLost: true });
  tap((await whenLoaded(() => screen.queryByTestId('context-loss-panel'))).querySelector('p'));
  expect(reload).toHaveBeenCalled();
  await set({ graphicsLost: false, _spawnTime: 0 });

  act(() => { useGameStore.getState().damagePlayer(100000, 'mob'); });
  expect(useGameStore.getState().isAlive).toBe(false);
  tap(await whenLoaded(() => screen.queryByTestId('death-respawn')));
  expect(useGameStore.getState().isAlive).toBe(true);
  expect(tap(world)).toBe(true);
  world.remove();
}, 60000);
