// @vitest-environment jsdom
// The player's own keys, the powers among them: the real Player on a real floor, its listeners, the key map's and the rig.
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import React from 'react';
import { act, cleanup, render } from '@testing-library/react';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';

const h = vi.hoisted(() => ({ frames: [], camera: null, body: null, world: null }));
vi.mock('@react-three/fiber', async (orig) => ({
  ...(await orig()),
  useFrame: (cb) => { const i = React.useRef(-1); if (i.current < 0) i.current = h.frames.push(cb) - 1; else h.frames[i.current] = cb; },
  useThree: (sel) => (sel ? sel({ camera: h.camera }) : { camera: h.camera }),
}));
vi.mock('@react-three/rapier', async () => {
  const R = await import('react');
  return { RigidBody: R.forwardRef(function RigidBody(_p, ref) { R.useImperativeHandle(ref, () => h.body); return null; }), CapsuleCollider: () => null, useRapier: () => ({ rapier: RAPIER, world: h.world }) };
});
vi.mock('../../src/render/playerRender', () => ({ StableMagicHands: () => null }));
vi.mock('../../src/render/ViewmodelLayer.jsx', () => ({ ViewmodelLayer: ({ children }) => <>{children}</> }));
vi.mock('../../src/render/BeastAvatar', () => ({ BeastAvatar: () => null }));
vi.mock('../../src/world/PhantomBlockSystem', () => ({ PhantomBlockSystem: () => null, phantomWorldPos: { x: 0, y: 0, z: 0 } }));
vi.mock('../../src/world/HurlSystem', () => ({ HurlSystem: () => null }));
vi.mock('../../src/world/SquadAISystem.jsx', () => ({ SquadAISystem: () => null }));
vi.mock('../../src/world/ElementZoneSystem.jsx', () => ({ ElementZoneSystem: () => null }));
vi.mock('../../src/powers/fx/draw.ts', () => ({ makeFx: () => ({ group: {}, step() {}, send() {}, dispose() {} }) }));
vi.mock('../../src/powers/fx/held.ts', () => ({ useHeldPowers: () => () => {} }));
vi.mock('../../src/render/lightPool.jsx', () => ({ PooledLight: () => null }));

const { Player } = await import('../../src/player/Player.tsx');
const { PowersRig } = await import('../../src/powers/PowersRig.tsx');
const { held } = await import('../../src/powers/spells.ts');
const { useInputManager } = await import('../../src/input/InputManager.tsx');
const { useGameStore } = await import('../../src/store/useGameStore.jsx');
const { getInput, setActive, resetInput } = await import('../../src/input/inputState.ts');
const { tickWorldClock } = await import('../../src/game/worldClock.ts');
const { GameMethods } = await import('../../src/GameMethods.ts');
const { ANTICIPATION_SEC, COOLDOWN_SEC, FORM_DURATION_SEC } = await import('../../src/game/beastTransform.ts');
const { readSnareState } = await import('../../src/game/snareChannel.ts');

const FLOOR = 30, S = () => useGameStore.getState();
let t = 1;
const run = (s, dt = 1 / 60) => { for (let left = s; left > 1e-6; left -= dt) act(() => { h.world.step(); t += dt; tickWorldClock(t * 1000); for (const f of [...h.frames]) f({ camera: h.camera, clock: { elapsedTime: t } }, dt); }); };
const key = (type, code, mods) => act(() => window.dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true, ...mods })));
const set = (s) => act(() => useGameStore.setState(s));
const button = (type, n) => act(() => window.dispatchEvent(new MouseEvent(type, { button: n, bubbles: true })));
const Keys = () => { useInputManager(); return null; };

beforeAll(() => RAPIER.init());
beforeEach(() => {
  h.frames.length = 0;
  h.world = new RAPIER.World({ x: 0, y: -30, z: 0 });
  h.world.createCollider(RAPIER.ColliderDesc.cuboid(200, 1, 200), h.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, FLOOR - 1, 0)));
  h.body = h.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, FLOOR + 0.95, 0));
  h.world.createCollider(RAPIER.ColliderDesc.capsule(0.5, 0.4), h.body);
  h.camera = new THREE.PerspectiveCamera(75, 1, 0.1, 500);
  vi.spyOn(performance, 'now').mockImplementation(() => t * 1000);
  resetInput();
  useGameStore.setState(useGameStore.getInitialState(), true);
  useGameStore.setState({ isAlive: true, gameStarted: true, atTitle: false, getMobGroundLevel: () => FLOOR, getMobFloor: () => FLOOR, addNotification() {}, mana: 100, maxMana: 100,
    runeBook: { ...S().runeBook, open: ['fire', 'frost', 'storm', 'void'] } });
  render(<><Keys /><Player isWorldBuilt /><PowersRig looks={{}} /></>);
  act(() => setActive(true));
  run(0.6);
});
afterEach(() => { cleanup(); resetInput(); vi.restoreAllMocks(); delete GameMethods.ship; delete GameMethods.checkMobsInMeleeCone; useGameStore.setState(useGameStore.getInitialState(), true); });

it('a held flame ends at its own key, not at the second mouse button, and at the window going away', () => {
  key('keydown', 'KeyF');
  run(0.6);
  expect(held.el).toBe('fire');
  button('mouseup', 2);
  run(0.3);
  expect(held.el, 'a right click let it go').toBe('fire');
  key('keyup', 'KeyF');
  run(0.1);
  expect(held.el).toBeNull();
  key('keydown', 'Digit1');
  run(0.6);
  expect(held.el).toBe('fire');
  act(() => window.dispatchEvent(new Event('blur')));
  run(0.6);
  expect(held.el, 'it burns on with no key down').toBeNull();
});

it.each([['F', () => key('keydown', 'KeyF'), () => key('keyup', 'KeyF')], ['the second button', () => button('mousedown', 2), () => button('mouseup', 2)]])('a flame held on %s ends with it, though another element was tapped meanwhile', (_name, press, lift) => {
  press();
  run(0.6);
  expect(held.el, 'SETUP: it burns').toBe('fire');
  key('keydown', 'Digit2');
  key('keyup', 'Digit2');
  run(0.3);
  expect(held.el).toBe('fire');
  lift();
  run(0.1);
  expect(held.el).toBeNull();
});

it('before the powers have loaded a number takes an element in hand only if it is the player\'s', () => {
  delete GameMethods.powers;
  act(() => useGameStore.setState((s) => ({ runeBook: { ...s.runeBook, open: ['fire', 'storm'] } })));
  key('keydown', 'Digit2');
  expect(S().activeSpell).toBe('fireball');
  key('keydown', 'Digit3');
  expect(S().activeSpell).toBe('lightning');
});

it('at the ship\'s wheel no key casts, and what was held is called off', () => {
  key('keydown', 'Digit3');
  run(0.6);
  expect(held.el).toBe('storm');
  const { mana } = S();
  GameMethods.ship = new Proxy({ steering: () => true, verb: () => true }, { get: (door, k) => door[k] ?? (() => null) });
  run(0.1);
  key('keyup', 'Digit3');
  for (const code of ['Digit1', 'Digit3']) { key('keydown', code); run(0.5); key('keyup', code); run(0.3); }
  expect([held.el, S().mana >= mana, Math.abs(h.body.translation().z) < 0.1]).toEqual([null, true, true]);
});

it('a shortcut of the browser\'s is no key of the game: Cmd+R leaves a full fire, and Ctrl+F and Cmd+1 throw nothing', () => {
  useGameStore.setState({ ember: 100 });
  key('keydown', 'KeyR', { metaKey: true });
  for (const [code, mods] of [['KeyF', { ctrlKey: true }], ['Digit1', { metaKey: true }]]) { key('keydown', code, mods); run(0.6); expect(held.el, code).toBeNull(); }
  expect([S().ember, S().beastFormActive]).toEqual([100, false]);
});

it('R wakes the beast on a machine of two frames a second, and R again leaves it before its time', () => {
  act(() => useGameStore.setState({ ember: 100 }));
  key('keydown', 'KeyR');
  key('keyup', 'KeyR');
  run(3, 0.5);
  expect(S().beastFormActive).toBe(true);
  key('keydown', 'KeyR');
  run(0.2);
  expect(S().beastFormActive).toBe(false);
});

const at = () => { const { x, y, z } = h.body.translation(); return new THREE.Vector3(x, y, z); };
const moved = (code, s) => { const from = at(); key('keydown', code); run(s); key('keyup', code); return at().distanceTo(from); };
it.each([
  ['walk', () => moved('KeyW', 0.4) > 0.5],
  ['jump', () => moved('Space', 0.2) > 0.2],
  ['roll', () => moved('ShiftLeft', 0.2) > 0.5],
  ['roar', () => { set({ ember: 100 }); key('keydown', 'KeyR'); run(0.1); return S().beastCharging; }],
  ['bind', () => {
    set({ binds: 1 });
    GameMethods.checkMobsInMeleeCone = () => [{ id: 'weak', type: 'zombie', health: 1, maxHealth: 100, position: { x: 0, y: FLOOR, z: -3 } }];
    key('keydown', 'KeyX');
    run(0.1);
    return readSnareState().channeling;
  }],
])('%s is done in play, and not behind a page, even with the input still up, as a chest leaves it for a finger', (_verb, acts) => {
  set({ showChestInterface: true });
  expect(acts()).toBe(false);
  for (const code of ['KeyX', 'KeyR']) key('keyup', code);
  set({ showChestInterface: false });
  run(1);
  expect(acts()).toBe(true);
});

it('a pause spends neither the beast\'s time nor its rest', () => {
  const roar = (s = 0.05) => { set({ ember: 100 }); key('keydown', 'KeyR'); run(s); key('keyup', 'KeyR'); run(0.05); };
  const pause = (s) => { act(() => setActive(false)); run(s, 0.1); act(() => setActive(true)); };
  roar(ANTICIPATION_SEC + 0.2);
  expect(S().beastFormActive).toBe(true);
  pause(FORM_DURATION_SEC + 5);
  expect(S().beastFormActive).toBe(true);
  run(FORM_DURATION_SEC, 0.05);
  expect(S().beastFormActive).toBe(false);
  pause(COOLDOWN_SEC * 4);
  roar(ANTICIPATION_SEC + 0.2);
  expect(S().beastFormActive).toBe(false);
  run(COOLDOWN_SEC);
  roar(ANTICIPATION_SEC + 0.2);
  expect(S().beastFormActive).toBe(true);
});

it.each([['another window takes the focus', () => window.dispatchEvent(new Event('blur'))], ['the page is put away', () => {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
  document.dispatchEvent(new Event('visibilitychange'));
}]])('the player stops when %s, which gets the release of the held key', (_how, goes) => {
  key('keydown', 'KeyW');
  run(0.2);
  act(goes);
  run(0.5);
  const from = at();
  run(0.5);
  expect(at().distanceTo(from)).toBeLessThan(0.01);
});

it('a right click with C held builds where it would open the chest, and C with Cmd or Ctrl is a copy', () => {
  const does = [];
  GameMethods.castBuildRay = () => ({ toi: 3, normal: { x: 0, y: 1, z: 0 }, targetCoords: '0_30_-3', chestTargeted: true, chestHasItems: true });
  GameMethods.terrainVerbs = { place: () => does.push('place'), open: () => does.push('open'), mine: () => does.push('mine') };
  const click = () => { S().performVerb(2); return does.at(-1); };
  const c = (type, code, mods) => act(() => window.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true, ...mods })));
  try {
    expect(click()).toBe('open');
    c('keydown', 'KeyC');
    expect(click()).toBe('place');
    c('keyup', 'KeyC');
    expect(click()).toBe('open');
    // A Mac sends no release for a C let go under Cmd, so whichever of the two comes second lets go of it.
    for (const [code, mods] of [['MetaLeft', { metaKey: true }], ['ControlLeft', { ctrlKey: true }]]) {
      c('keydown', 'KeyC', mods);
      expect(click(), code).toBe('open');
      c('keydown', 'KeyC');
      c('keydown', code, mods);
      expect(click(), code).toBe('open');
      c('keyup', code);
    }
  } finally { delete GameMethods.castBuildRay; delete GameMethods.terrainVerbs; }
});

it('X says that binding is not had yet, in play and nowhere else', () => {
  const told = vi.fn();
  set({ binds: 0, addNotification: told, endingPending: true });
  key('keydown', 'KeyX');
  expect(told).not.toHaveBeenCalled();
  set({ endingPending: false });
  key('keydown', 'KeyX');
  expect(told).toHaveBeenCalledTimes(1);
});

it('a mouse granted after a page went up is given back, or nothing on the page could be clicked', () => {
  let locked = false;
  const change = (to) => act(() => { locked = to; document.dispatchEvent(new Event('pointerlockchange')); });
  Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => (locked ? document.body : null) });
  document.exitPointerLock = () => change(false);
  try {
    set({ showInventory: true });
    change(true);
    expect([locked, getInput().active]).toEqual([false, false]);
    set({ showInventory: false });
    change(true);
    expect([locked, getInput().active]).toEqual([true, true]);
  } finally { delete document.pointerLockElement; delete document.exitPointerLock; }
});
