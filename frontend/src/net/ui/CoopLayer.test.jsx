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
const { nameText } = await import('../names.ts');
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
  useGameStore.setState({ gameStarted: true, isAlive: true, activeSpell: 'lightning' });
  useCoop.setState({ role: 'host', status: 'open' });
  setActive(true);
});
afterEach(async () => { await act(async () => { root.unmount(); }); document.body.innerHTML = ''; device.touch = false; useCoop.setState({ requests: [], friends: [] }); useGameStore.setState({ duel: null }); });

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

it('one whose line dropped can knock again; one whose friend closed the world can only go home', async () => {
  useCoop.setState({ status: 'ended', problem: 'lost' });
  await mount();
  const doors = () => ['coop-again', 'coop-home'].map((id) => !!at(id));
  expect(doors()).toEqual([true, true]);
  await act(async () => { useCoop.setState({ problem: 'closed' }); });
  expect(doors()).toEqual([false, true]);
});

it('the friend who won a battle is named, though they went home at once', async () => {
  const card = { name: [1, 1], colour: 1 }, winner = { id: 3, name: [2, 2], colour: 2, level: 1, here: true };
  useCoop.setState({ card, friends: [winner] });
  useGameStore.setState({ duel: { phase: 'over', in: [0, 3], at: [0, 50, 0], wins: { 0: 0, 3: 2 }, hearts: { 0: 0, 3: 40 }, n: 2, hit: null, won: 3 } });
  await mount();
  await act(async () => { useCoop.setState({ friends: [] }); });
  expect(at('duel-banner').textContent).toContain(nameText(winner.name, 'en'));
});
