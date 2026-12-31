// @vitest-environment jsdom
// The dances' bar, with the game's own key listener and the friends' bar beside it, as App mounts them.
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const device = vi.hoisted(() => ({ touch: false }));
vi.mock('../input/touchDevice', async (orig) => ({ ...(await orig()), isTouchDevice: () => device.touch }));
vi.mock('../audio/SoundManager', () => ({ useGameSounds: () => ({ playUIOpen() {} }) }));
const { useGameStore } = await import('../store/useGameStore');
const { useInputManager } = await import('../input/InputManager.jsx');
const { setActive } = await import('../input/inputState');
const { useCoop } = await import('../net/session.js');
const { ownDance, dance } = await import('../game/dances.ts');
const { useBand } = await import('../game/danceBand.ts');
const { CoopLayer } = await import('../net/ui/CoopLayer.jsx');
const { default: DanceLayer } = await import('./DanceLayer.tsx');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root;
const Game = ({ friends }) => { useInputManager(); return <>{friends && <CoopLayer />}<DanceLayer /></>; };
const mount = async (friends) => { root = createRoot(document.body.appendChild(document.createElement('div'))); await act(async () => { root.render(<Game friends={friends} />); }); };
const press = (code) => act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true })); });
const at = (id) => document.querySelector(`[data-testid="${id}"]`), click = (id) => act(async () => { at(id).click(); });

beforeEach(() => {
  localStorage.clear();
  useGameStore.setState((s) => ({ gameStarted: true, isAlive: true, activeSpell: 'lightning', runeBook: { ...s.runeBook, open: ['fire', 'frost', 'storm'] } }));
  setActive(true);
});
afterEach(async () => { await act(async () => { root.unmount(); }); document.body.innerHTML = ''; device.touch = false; dance(null); useBand.setState({ open: false, friends: false }); useCoop.setState({ role: 'solo', status: 'idle' }); });

it('somebody on their own dances by its key and a number, which leaves the spell alone, and by the same again stops', async () => {
  await mount(false);
  await press('KeyY'); await press('Digit2');
  expect([ownDance(), at('dances'), useGameStore.getState().activeSpell]).toEqual(['twist', null, 'lightning']);
  await press('KeyY'); await press('Digit2');
  expect(ownDance()).toBeNull();
  await press('Digit1');
  expect(useGameStore.getState().activeSpell).toBe('fireball');
});

it('one not learnt yet says when it comes, and is not danced', async () => {
  await mount(false);
  await press('KeyY'); await press('Digit9');
  expect([ownDance(), !!at('dances'), at('dance-top').textContent]).toEqual([null, true, 'Night 8']);
  await press('KeyY');
  expect(at('dances')).toBeNull();
});

it('with friends the key says something first, then dances, then shuts both; and once they are gone it dances again', async () => {
  useCoop.setState({ role: 'host', status: 'open' });
  await mount(true);
  await press('KeyY');
  expect([!!at('coop-emotes'), !!at('dances')]).toEqual([true, false]);
  await press('KeyY');
  expect([!!at('coop-emotes'), !!at('dances')]).toEqual([false, true]);
  await press('KeyY');
  expect([!!at('coop-emotes'), !!at('dances')]).toEqual([false, false]);
  await press('KeyY'); await click('to-dances'); await press('Digit3');
  expect([ownDance(), at('dances'), useGameStore.getState().activeSpell]).toEqual(['hen', null, 'lightning']);
  await act(async () => { useCoop.setState({ role: 'solo', status: 'idle' }); });
  await press('KeyY');
  expect([!!at('coop-emotes'), !!at('dances')]).toEqual([false, true]);
});

it('a finger has a round button for it', async () => {
  device.touch = true;
  await mount(false);
  await click('dance-open'); await click('dance-jig');
  expect([ownDance(), at('dances')]).toEqual(['jig', null]);
});
