// @vitest-environment jsdom
// The friends' part of the screen, with the game's own key listener beside it as App mounts them.
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as THREE from 'three';

const device = vi.hoisted(() => ({ touch: false }));
vi.mock('../../input/touchDevice', async (orig) => ({ ...(await orig()), isTouchDevice: () => device.touch }));
vi.mock('../../audio/SoundManager', () => ({ useGameSounds: () => ({ playUIOpen() {} }) }));
const pointed = vi.hoisted(() => []);
const here = vi.hoisted(() => ({ friends: null }));
vi.mock('../session.js', async (orig) => ({ ...(await orig()), ping: (place) => pointed.push(place), currentPlay: () => here.friends && { friends: here.friends } }));
const { useGameStore } = await import('../../store/useGameStore');
const { useInputManager } = await import('../../input/InputManager.jsx');
const { setActive } = await import('../../input/inputState');
const { GameMethods } = await import('../../GameMethods');
const { useCoop } = await import('../session.js');
const { setNetRole } = await import('../role.ts');
const { LED_ACTS } = await import('../shared.ts');
const { B, PadReader } = await import('../../input/gamepad.ts');
const { setPadHeld } = await import('../../input/pad.ts');
const { nameText } = await import('../names.ts');
const { t } = await import('../../i18n/i18n.ts');
const { CoopLayer } = await import('./CoopLayer.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root;
const Game = ({ layer }) => { useInputManager(); return layer ? <CoopLayer /> : null; };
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
afterEach(async () => { await act(async () => { root.unmount(); }); document.body.innerHTML = ''; device.touch = false; useCoop.setState({ requests: [], friends: [], mending: [] }); useGameStore.setState({ duel: null }); });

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

it('of a world full of strangers the three nearest are shown, and the rest are counted', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  try {
    const cards = Array.from({ length: 10 }, (_, i) => ({ id: i + 1, name: [i, i], colour: i % 8, level: 1, here: true, agent: false }));
    here.friends = cards.map((f, i) => ({ ...f, seen: true, alive: true, health: 1, x: 70 - i * 7, z: 0 })); // the last is the nearest, the first out of sight
    useGameStore.setState({ gameCamera: null, playerPosition: { x: 0, y: 0, z: 0 } });
    useCoop.setState({ role: 'guest', status: 'playing', open: true, friends: cards });
    await mount();
    await act(async () => { vi.advanceTimersByTime(300); });
    const names = () => [...document.querySelectorAll('.mate')].map((el) => el.textContent);
    expect([names(), at('coop-more').textContent]).toEqual([cards.slice(7).map((f) => nameText(f.name, 'en')), '7 more in this world']);
    for (const f of here.friends) f.x += 200;
    await act(async () => { vi.advanceTimersByTime(300); });
    expect([names(), at('coop-more').textContent]).toEqual([[], '10 more in this world']);
    await act(async () => { useCoop.setState({ role: 'host', status: 'open', open: false }); }); // friends are all shown, wherever they are
    expect([names().length, at('coop-more')]).toEqual([10, null]);
  } finally { vi.useRealTimers(); here.friends = null; useCoop.setState({ open: false }); }
});

it('who picks in vain at another\'s house is offered the way out of it, by key and by finger, and not again for a while once they said no', async () => {
  const { pickRefused } = await import('../shutIn.ts'), asked = () => !!at('coop-shut-in'), out = () => useGameStore.getState().resumeSpawn;
  const picks = (n) => act(async () => { for (let i = 0; i < n; i++) pickRefused(); });
  let now = 1000;
  const clock = vi.spyOn(performance, 'now').mockImplementation(() => now);
  useCoop.setState({ role: 'guest', status: 'playing', open: true });
  await mount();
  await picks(2);
  expect(asked()).toBe(false);
  await picks(1);
  expect(asked()).toBe(true);
  await press('KeyO');
  expect([asked(), out()]).toEqual([false, expect.objectContaining({ x: 0.5, z: 6.5 })]);
  useGameStore.setState({ resumeSpawn: null });
  now += 61_000;
  await picks(3);
  await act(async () => { at('coop-shut-in').querySelector('button').click(); });
  expect([asked(), out()?.z]).toEqual([false, 6.5]);
  useGameStore.setState({ resumeSpawn: null });
  now += 61_000;
  await picks(3);
  await press('KeyP');
  await picks(3);
  expect([asked(), out()]).toEqual([false, null]);
  clock.mockRestore();
  useCoop.setState({ open: false });
});

it('no battle is offered in a world that has none, and its key says so', async () => {
  const said = [];
  useGameStore.setState({ addNotification: (key) => said.push(key) });
  setNetRole('guest', () => true, LED_ACTS);
  useCoop.setState({ role: 'guest', status: 'playing', open: true });
  await mount();
  await press('KeyY');
  expect([!!at('coop-emotes'), at('duel-start')]).toEqual([true, null]);
  await press('Digit9');
  expect(said).toEqual(['coop.duel.notHere']);
  setNetRole('solo');
  useCoop.setState({ open: false });
});

it('a controller goes over the greetings, takes one or puts them away, and says no to who is at the door', async () => {
  const reader = new PadReader(), said = [];
  let clock = 0;
  const push = async (...buttons) => {
    for (const down of [buttons, []]) await act(async () => { reader.read({ id: 'Xbox', axes: [0, 0, 0, 0], buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: down.includes(i), value: 0 })) }, clock += 16, 0.016, useGameStore.getState()); });
  };
  // Nine tiles in a row, a hundred wide.
  const tiles = () => [...document.querySelectorAll('.emote')];
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function () { const i = tiles().indexOf(this); return new DOMRect(i < 0 ? 0 : i * 100, 0, i < 0 ? 0 : 90, i < 0 ? 0 : 60); });
  document.elementFromPoint = (x) => tiles()[Math.floor(x / 100)] ?? null;
  HTMLElement.prototype.scrollIntoView = () => {};
  useGameStore.setState({ addNotification: (key) => said.push(key) });
  await mount();
  await push(B.left);
  expect(at('coop-emotes')).toBeTruthy();
  await push(B.right); await push(B.right); await push(B.left);
  expect(tiles().indexOf(document.activeElement)).toBe(1);
  await push(B.east);
  expect(at('coop-emotes')).toBe(null);
  await push(B.left);
  for (let i = 0; i < 8; i++) await push(B.right);
  await push(B.south);
  expect([said, at('coop-emotes')], 'the ninth, a friendly battle, with nobody near').toEqual([['coop.duel.nobody'], null]);
  await act(async () => { useCoop.setState({ requests: [{ id: 'k', name: [1, 1], colour: 1, refused: false }] }); });
  expect(at('coop-knock').querySelector('[data-pad="up"]')).toBeTruthy();
  const pressed = [];
  window.addEventListener('keydown', (e) => pressed.push(e.code), { once: true });
  await push(B.up);
  expect(pressed).toEqual(['KeyP']);
  setPadHeld(null);
  vi.restoreAllMocks();
  delete document.elementFromPoint;
});

it('with the greetings up, a controller still casts by its left trigger', async () => {
  const reader = new PadReader();
  let clock = 0;
  const hold = (...down) => act(async () => { reader.read({ id: 'Xbox', axes: [0, 0, 0, 0], buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: down.includes(i), value: 0 })) }, clock += 16, 0.016, useGameStore.getState()); });
  await mount();
  await hold(B.left); await hold();
  await hold(B.l2); await hold(B.l2, B.south); await hold();
  expect([!!at('coop-emotes'), useGameStore.getState().activeSpell]).toEqual([true, 'fireball']);
  setPadHeld(null);
  await press('Digit3'); // and the numbers are the greetings' again
  expect([at('coop-emotes'), useGameStore.getState().activeSpell]).toEqual([null, 'fireball']);
});

it('who is cut off is named on the screen for as long as their line is being mended, to the host and to a guest', async () => {
  const friends = [{ id: 0, name: [2, 2], colour: 2, level: 1, here: true }, { id: 4, name: [3, 3], colour: 3, level: 1, here: true }];
  useCoop.setState({ friends });
  await mount();
  expect(at('coop-mending')).toBe(null);
  for (const [role, id] of [['host', 4], ['guest', 0]]) {
    await act(async () => { useCoop.setState({ role, mending: [id] }); });
    const { name } = friends.find((f) => f.id === id);
    expect(at('coop-mending').textContent, role).toBe(t('coop.mending', { name: nameText(name, 'en') }));
  }
  await act(async () => { useCoop.setState({ mending: [] }); });
  expect(at('coop-mending')).toBe(null);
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

it('a friend is told once, as they come in, which powers are only this world\'s', async () => {
  const said = [], was = useGameStore.getState();
  useCoop.setState({ role: 'guest', status: 'loading' });
  useGameStore.setState({ isSpawnChunkLoaded: true, worldDrawn: true, missions: { mirror: { done: true }, tower: { done: true } }, travelGear: { glider: true }, addNotification: (key, kind, { vars } = {}) => said.push([key, vars]) });
  await mount();
  expect(said).toEqual([['coop.lent', { gifts: [t('coop.gift.sunstone'), t('coop.gift.hook')].join(t('notice.listSep')) }]]);
  useGameStore.setState({ isSpawnChunkLoaded: was.isSpawnChunkLoaded, worldDrawn: was.worldDrawn, missions: was.missions, travelGear: was.travelGear, addNotification: was.addNotification });
});

it('one question at a time: with a stranger at the door and a battle asked for, the keys answer the battle, and the door waits', async () => {
  const { onAct } = await import('../role.js'), said = [];
  const off = onAct('duel.answer', (yes) => { said.push(yes); useGameStore.setState({ duel: null }); });
  useCoop.setState({ requests: [{ id: 'k', name: [1, 1], colour: 1, refused: false }], friends: [{ id: 3, name: [2, 2], colour: 2, level: 1, here: true }] });
  useGameStore.setState({ duel: { phase: 'ask', by: 3, asked: [0], in: [3] } });
  await mount();
  const up = () => ['duel-ask', 'coop-knock'].map((id) => !!at(id));
  expect(up()).toEqual([true, false]);
  await press('KeyP');
  expect([said, up()]).toEqual([[false], [false, true]]);
  off();
});

it('a pasted invite link becomes its code, and what is no code is told why', async () => {
  const { CoopPanel } = await import('./CoopPanel.tsx');
  useCoop.setState({ role: 'solo', status: 'idle', problem: null });
  useGameStore.setState({ gameStarted: false });
  vi.stubGlobal('fetch', async () => ({ status: 404 }));
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => { root.render(<CoopPanel onClose={() => {}} />); });
  const field = document.querySelector('#coop-code-in'), type = (v) => act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, v); field.dispatchEvent(new Event('input', { bubbles: true })); });
  await type('Play with me! https://game.test/?join=CDF234');
  expect(field.value).toBe('CDF234');
  await type('hello');
  await act(async () => { field.form.requestSubmit(); });
  expect(document.querySelector('[role="alert"]').textContent).toBe(t('coop.badCode'));
  vi.unstubAllGlobals();
});

it('who has come is said large to the host, by name, and goes by itself', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    const said = vi.fn();
    useGameStore.setState({ addNotification: said });
    await mount();
    await act(async () => { useCoop.setState({ news: { id: 901, kind: 'join', name: [3, 4], agent: false, colour: '#3BA7FF', at: null, emote: null } }); });
    expect(at('coop-came').textContent).toContain(nameText([3, 4]));
    expect(said, 'and not a second time in small').not.toHaveBeenCalled();
    await act(async () => { vi.advanceTimersByTime(7000); });
    expect(at('coop-came')).toBe(null);
  } finally { vi.useRealTimers(); useCoop.setState({ news: null }); }
});
