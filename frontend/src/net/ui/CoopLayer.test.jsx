// @vitest-environment jsdom
// The friends' part of the screen, with the game's own key listener beside it as App mounts them.
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as THREE from 'three';

const device = vi.hoisted(() => ({ touch: false }));
vi.mock('../../input/touchDevice', async (orig) => ({ ...(await orig()), isTouchDevice: () => device.touch, isTouchUIMode: () => device.touch }));
vi.mock('../../audio/SoundManager', () => ({ useGameSounds: () => ({ playUIOpen() {} }) }));
const pointed = vi.hoisted(() => []);
vi.mock('../session.js', async (orig) => ({ ...(await orig()), ping: (place) => pointed.push(place) }));
const { useGameStore } = await import('../../store/useGameStore');
const { useInputManager } = await import('../../input/InputManager.jsx');
const { setActive } = await import('../../input/inputState');
const { GameMethods } = await import('../../GameMethods');
const { useCoop } = await import('../session.js');
const { CoopLayer } = await import('./CoopLayer.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root;
const Game = ({ layer }) => { useInputManager({ isAlive: true }); return layer ? <CoopLayer /> : null; };
async function mount() {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => { root.render(<Game layer={false} />); }); // the layer is its own chunk, so it comes later
  await act(async () => { root.render(<Game layer />); });
}
const press = (code) => act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true })); });
const at = (id) => document.querySelector(`[data-testid="${id}"]`);

beforeEach(() => {
  useGameStore.setState((s) => ({ gameStarted: true, isAlive: true, activeSpell: 'lightning', runeBook: { ...s.runeBook, open: ['fire', 'frost', 'storm'] } }));
  useCoop.setState({ role: 'host', status: 'open' });
  setActive(true);
});
afterEach(async () => { await act(async () => { root.unmount(); }); document.body.innerHTML = ''; device.touch = false; });

it('a greeting picked by its number leaves the spell alone, and with the greetings down the number picks a spell', async () => {
  await mount();
  await press('KeyY');
  expect(at('coop-emotes')).toBeTruthy();
  await press('Digit1');
  expect([at('coop-emotes'), useGameStore.getState().activeSpell]).toEqual([null, 'lightning']);
  await press('Digit1');
  expect(useGameStore.getState().activeSpell).toBe('fireball');
  await press('KeyY');
  await act(async () => { useCoop.setState({ role: 'solo', status: 'idle' }); }); // the visit ends with them up
  await press('Digit2');
  expect(useGameStore.getState().activeSpell).toBe('iceball');
});

it('a finger can point at a place, as the N key does', async () => {
  device.touch = true;
  GameMethods.castWorldRay = () => ({ toi: 7 });
  const gameCamera = new THREE.PerspectiveCamera();
  gameCamera.position.set(1, 40, 2);
  useGameStore.setState({ gameCamera });
  await mount();
  await act(async () => { document.querySelector('.coop-say').click(); });
  await act(async () => { at('coop-point').click(); });
  expect(pointed).toEqual([[1, 40, -5]]);
  expect(at('coop-emotes')).toBe(null);
});
