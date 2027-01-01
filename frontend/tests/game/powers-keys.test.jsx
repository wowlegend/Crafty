// @vitest-environment jsdom
// The powers under the player's own keys: the real Player on a real floor, its listeners, the key map's and the rig.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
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
const { hand, held } = await import('../../src/powers/spells.ts');
const { useInputManager } = await import('../../src/input/InputManager.tsx');
const { useGameStore } = await import('../../src/store/useGameStore.jsx');
const { setActive, resetInput } = await import('../../src/input/inputState.ts');
const { tickWorldClock } = await import('../../src/game/worldClock.ts');
const { GameMethods } = await import('../../src/GameMethods.ts');
const { dismount, mount, riding } = await import('../../src/pets/ride.ts');
const { STRINGS } = await import('../../src/i18n/strings.ts');
const { ecs, mobsQuery } = await import('../../src/ecs/world.ts');
const { mobEntity } = await import('../../src/game/mobTypes.ts');

const FLOOR = 30, S = () => useGameStore.getState();
let t = 1;
const run = (s, dt = 1 / 60) => { for (let left = s; left > 1e-6; left -= dt) act(() => { h.world.step(); t += dt; tickWorldClock(t * 1000); for (const f of [...h.frames]) f({ camera: h.camera, clock: { elapsedTime: t } }, dt); }); };
const key = (type, code, mods) => act(() => window.dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true, ...mods })));
const button = (type, n) => act(() => window.dispatchEvent(new MouseEvent(type, { button: n, bubbles: true })));
const Keys = () => { useInputManager(true); return null; };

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
  GameMethods.castWorldRay = (from, way, far) => { const hit = h.world.castRay(new RAPIER.Ray(from, way), far, true, undefined, undefined, undefined, h.body); return hit ? { toi: hit.timeOfImpact } : null; };
  render(<><Keys /><Player isWorldBuilt /><PowersRig looks={{}} /></>);
  act(() => setActive(true));
  run(0.6);
});
afterEach(() => { cleanup(); resetInput(); vi.restoreAllMocks(); delete GameMethods.ship; delete GameMethods.castWorldRay; for (const e of [...mobsQuery.entities]) ecs.remove(e); useGameStore.setState(useGameStore.getInitialState(), true); });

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

it('R wakes the beast on a machine of two frames a second; once more says how to leave it, and the next one leaves it before its time', () => {
  const said = [];
  t += 2;
  act(() => useGameStore.setState({ ember: 100, addNotification: (line) => said.push(line) }));
  key('keydown', 'KeyR');
  key('keyup', 'KeyR');
  run(3, 0.5);
  expect(S().beastFormActive).toBe(true);
  const press = () => { key('keydown', 'KeyR'); key('keyup', 'KeyR'); run(0.2); return S().beastFormActive; };
  expect([press(), said.length, said[0]]).toEqual([true, 1, expect.stringMatching(/^Press R again/)]);
  run(3.5);
  expect(press(), 'a press long after is a first one again').toBe(true);
  run(0.3);
  expect(press()).toBe(false);
});

describe('R with a full fire never meets silence', () => {
  let said;
  const roar = (heart) => {
    t += 2; // a refusal is said once a second at most
    said = [];
    act(() => useGameStore.setState((s) => ({ ember: 100, addNotification: (line) => said.push(line), runeBook: { ...s.runeBook, won: ['dragon', 'giant'], heart } })));
    key('keydown', 'KeyR'); key('keyup', 'KeyR');
    run(1.2);
    return GameMethods.powers.body() ?? (S().beastFormActive ? 'beast' : null);
  };
  const ship = (at) => { GameMethods.ship = new Proxy({ steering: () => at === 'wheel', aboard: () => true, verb: () => at === 'wheel' }, { get: (door, k) => door[k] ?? (() => null) }); };
  afterEach(() => { act(() => GameMethods.powers?.rest()); dismount(); });

  it('in the saddle every Heart gets off and wakes, the beast too', () => {
    for (const heart of ['dragon', 'giant', 'beast']) {
      mount('pup', 0);
      expect([roar(heart), riding(), S().ember, said.filter((l) => l !== 'notice.heart.dragon')]).toEqual([heart, null, 0, []]);
      act(() => GameMethods.powers.rest());
      run(1);
    }
  });

  it('at the ship\'s wheel none does: the fire is kept and a line says why, and so for the beast on her deck', () => {
    ship('wheel');
    for (const heart of ['beast', 'dragon', 'giant']) expect([roar(heart), S().ember, said]).toEqual([null, 100, [STRINGS.en['deny.atWheel']]]);
    useGameStore.setState({ shipState: 'gun' }); // her gun fills both hands too, while a friend has the wheel
    expect([roar('dragon'), said]).toEqual([null, [STRINGS.en['deny.atGun']]]);
    useGameStore.setState({ shipState: null });
    ship('deck');
    expect([roar('beast'), S().ember, said]).toEqual([null, 100, [STRINGS.en['deny.onDeck']]]);
  });
});

const lookDown = (pitch) => { h.camera.rotation.set(-pitch, 0, 0, 'YXZ'); run(0.1); };
const feet = () => { const c = h.body.collider(0); return h.body.translation().y - c.halfHeight() - c.radius() - FLOOR; };

it('a held Storm goes where the look meets the ground, and all the way for a glance ahead', () => {
  const goes = (pitch) => {
    act(() => useGameStore.setState({ mana: 100 }));
    const { z } = h.body.translation();
    lookDown(pitch);
    key('keydown', 'Digit3'); run(0.5); key('keyup', 'Digit3'); run(0.5);
    return z - h.body.translation().z;
  };
  for (const pitch of [0, 0.03, 0.06]) expect(goes(pitch), `looking ${pitch} down`).toBeGreaterThan(16);
  expect(goes(0.25)).toBeCloseTo(1.62 / Math.tan(0.25), 0);
});

it.each([['fireball', 'fire'], ['iceball', 'ice'], ['arcane', 'arcane']])('a beast (%s) casts from where it is and not from the camera behind it, and lands on its own feet', (activeSpell, form) => {
  act(() => useGameStore.setState({ ember: 100, activeSpell }));
  key('keydown', 'KeyR'); key('keyup', 'KeyR');
  run(3);
  expect(S().activeBeastForm, 'SETUP: it never turned').toBe(form);
  lookDown(0.05);
  const at = h.body.translation(), foe = ecs.add(Object.assign(mobEntity('zombie', 1, new THREE.Vector3(at.x, FLOOR + 0.5, at.z - 6)), { health: 1e6 }));
  let burnt = 0;
  GameMethods.damageMob = (_id, n) => { burnt += n; return foe; };
  key('keydown', 'Digit1'); run(1); key('keyup', 'Digit1'); run(0.2);
  expect(burnt, 'the flame ends before it').toBeGreaterThan(60);
  key('keydown', 'Digit4'); run(1.2);
  expect(hand.mob).toBe(foe);
  expect(at.z - foe.position.z, 'held behind its back').toBeGreaterThan(3);
  ecs.remove(foe);
  key('keyup', 'Digit4'); run(0.5);
  act(() => useGameStore.setState({ mana: 100 }));
  key('keydown', 'Digit3'); run(0.5); key('keyup', 'Digit3'); run(0.3);
  expect(at.z - h.body.translation().z, 'the step never went').toBeGreaterThan(10);
  expect(feet(), 'set into the ground').toBeGreaterThan(0);
  delete GameMethods.damageMob;
});
