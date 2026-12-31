// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, cleanup, act, fireEvent } from '@testing-library/react';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { whenLoaded } from '../_support/whenLoaded.js';

/**
 * THE PLAYER LOOP TAKES NO INPUT WHILE A SURFACE COVERS THE GAME, WHATEVER OPENED IT (input/inputLive.js; lane L5).
 *
 * The input gate (getInput().active) stays up under two openers: a chest opened from the world on touch (there is no lock
 * to lose) and VICTORY, a store write under a held lock. So the Player's frame reads isInputLive once, and the five Aspect
 * machines (roar, snare) and the walk, jump and dodge all take that answer, not the gate. This mounts
 * the real Player with the real Rapier, as tests/gates/player-view-hold-gates.test.jsx does (R3F stubbed so the test drives
 * the frame callback; a floor, a kinematic capsule and the loop's own character controller), stands the player on the
 * floor, raises the gate, and then, for each covering surface (every PANEL_FLAG, VICTORY and the lost-context panel, each
 * put up by a bare store write that drops no gate), drives each verb through its real intent with the binding had and a full
 * ember bar:
 *   - walk: W held for 20 frames moves the body; jump: Space lifts it; dodge: Shift's intent throws it forward;
 *   - roar starts the transform's charge, snare starts its channel on a weakened mob in the aim
 *     (GameMethods.checkMobsInMeleeCone answers with one), and with nobody there the same key opens the squad's page.
 * Each verb is first measured with nothing up, in the same harness (PRESENCE), so a dead instrument cannot pass.
 *
 * And the player's keydown, which listens on the window, so a key typed into a text field reaches it: the binding's
 * key there says it is not had yet only when the press could act. On touch the gate stays up
 * under World Manager (opened from the HUD gear and Settings) and under VICTORY, so the case types into the real World
 * Manager's name field and presses under VICTORY, both on touch, after a press in play shows the toast (the presence).
 *
 * BLIND SPOT: the frames are the loop's callback driven by hand at 60 Hz, not R3F's loop; the touch controls, which
 * write the same intents, are not mounted; the death screen is not a case, because the loop's death branch returns
 * before the walk and the machines take `alive` from the store as well.
 */

const h = vi.hoisted(() => ({ frame: null, camera: null, body: null, world: null, denied: [], touch: false }));
vi.mock('@react-three/fiber', () => ({
  useFrame: (cb) => { h.frame = cb; },
  useThree: (sel) => (sel ? sel({ camera: h.camera }) : { camera: h.camera }),
}));
vi.mock('@react-three/rapier', async () => {
  const R = await import('react');
  return {
    RigidBody: R.forwardRef(function RigidBody(_props, ref) {
      R.useImperativeHandle(ref, () => h.body);
      return null;
    }),
    CapsuleCollider: () => null,
    useRapier: () => ({ rapier: RAPIER, world: h.world }),
  };
});
vi.mock('../../src/render/playerRender', () => ({ StableMagicHands: () => null }));
vi.mock('../../src/render/ViewmodelLayer.jsx', () => ({ ViewmodelLayer: ({ children }) => <>{children}</> }));
vi.mock('../../src/render/BeastAvatar', () => ({ BeastAvatar: () => null }));
vi.mock('../../src/world/SquadAISystem.jsx', () => ({ SquadAISystem: () => null }));
vi.mock('../../src/world/ElementZoneSystem.jsx', () => ({ ElementZoneSystem: () => null }));
// The toast pipe throttles to one a second; the case counts each refusal the press would raise.
vi.mock('../../src/store/denyToast', () => ({ notifyDenied: (kind) => { h.denied.push(kind); } }));
vi.mock('../../src/input/touchDevice', async (orig) => ({ ...(await orig()), isTouchDevice: () => h.touch, isTouchUIMode: () => h.touch }));

const { Player } = await import('../../src/player/Player.tsx');
const { tickWorldClock } = await import('../../src/game/worldClock.js');
const { WorldManager } = await import('../../src/ui/menu/WorldManager.jsx');
const { useGameStore } = await import('../../src/store/useGameStore.jsx');
const { setIntent, setActive, resetInput, getInput } = await import('../../src/input/inputState');
const { isInputLive } = await import('../../src/input/inputLive.js');
const { _resetShake } = await import('../../src/game/cameraShakeChannel.js');
const { EMBER_MAX } = await import('../../src/game/ember.js');
const { PANEL_FLAGS } = await import('../../src/ui/panelState.js');
const { readSnareState, clearSnareState } = await import('../../src/game/snareChannel.js');
const { ecs, alliesQuery, mobsQuery } = await import('../../src/ecs/world.js');
const { HOME_MOST } = await import('../../src/game/homeRoster.ts');
const { isSpared } = await import('../../src/game/spare.ts');
const { worldNow } = await import('../../src/game/worldClock.js');
const { GameMethods } = await import('../../src/GameMethods.js');

beforeAll(async () => {
  await RAPIER.init();
});

let t = 0;
let wallMs = 0;
/** One frame of the Player's loop at 60 Hz, then one world step (the body's kinematic write lands). */
function frame() {
  t += 1 / 60;
  // The world clock ticks first, as systems/WorldClockTicker.jsx does: the Aspect verbs read it. Its wall time only
  // moves forward, across cases too, since the clock keeps its banked spans in its module.
  wallMs += 1000 / 60;
  tickWorldClock(wallMs);
  h.frame({ camera: h.camera, clock: { getElapsedTime: () => t, elapsedTime: t } }, 1 / 60);
  h.world.step();
}
const frames = (n) => { for (let i = 0; i < n; i++) frame(); };
const at = () => { const b = h.body.translation(); return { x: b.x, y: b.y, z: b.z }; };
const planar = (a, b) => Math.hypot(b.x - a.x, b.z - a.z);

const saved = useGameStore.getState();
const closed = Object.fromEntries(PANEL_FLAGS.map((f) => [f, false]));
const CLEAR = {
  ...closed, endingPending: false, graphicsLost: false, isAlive: true,
  beastFormActive: false, activeBeastForm: null, beastCharging: false,
};
const allies = [];
beforeEach(() => {
  h.world = new RAPIER.World({ x: 0, y: -30, z: 0 });
  const floor = h.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, 49.5, 0));
  h.world.createCollider(RAPIER.ColliderDesc.cuboid(50, 0.5, 50), floor);
  h.body = h.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 51, 0));
  h.world.createCollider(RAPIER.ColliderDesc.capsule(0.5, 0.4), h.body);
  h.camera = new THREE.PerspectiveCamera(75, 1, 0.1, 500);
  h.denied.length = 0;
  h.touch = false;
  t = 0;
  _resetShake();
  resetInput();
  clearSnareState();
  // The ground probe (Terrain.jsx getMobGroundLevel) answers the floor's top at the spawn's columns, where the loop stands
  // the player (game/spawnPlacement.js spawnCornerGround).
  useGameStore.setState({ ...CLEAR, getMobGroundLevel: () => 50 });
});
afterEach(() => {
  cleanup();
  _resetShake();
  resetInput();
  clearSnareState();
  for (const e of allies.splice(0)) ecs.remove(e);
  delete GameMethods.checkMobsInMeleeCone;
  useGameStore.setState({
    ...CLEAR, isAlive: saved.isAlive, getMobGroundLevel: saved.getMobGroundLevel, ember: saved.ember,
    binds: saved.binds, playerPosition: saved.playerPosition,
  });
});

/** Mount the Player and run it a second: it stands on the floor, and the dodge's cooldown from t = 0 (0.8 s) has run. */
function standPlayer() {
  render(<Player isWorldBuilt />);
  expect(h.frame, 'the Player registered no frame callback').toBeTypeOf('function');
  frames(60);
}

// Each verb: what it needs beyond the raised gate, and what it did. A movement verb returns metres moved; an Aspect verb
// returns whether it started.
const VERBS = {
  walk: { min: 0.5, run: () => { const a = at(); setIntent('moveF', true); frames(20); setIntent('moveF', false); return planar(a, at()); } },
  jump: { min: 0.2, run: () => { const y0 = at().y; let top = y0; setIntent('jump', true); for (let i = 0; i < 12; i++) { frame(); top = Math.max(top, at().y); } return top - y0; } },
  dodge: { min: 0.5, run: () => { const a = at(); setIntent('dodge', true); frames(12); return planar(a, at()); } },
  roar: { run: () => { setIntent('roar', true); frames(3); return useGameStore.getState().beastCharging; } },
  snare: {
    run: () => {
      // A weakened hostile in the aim: under the snare's health share, so it is a target (the player's snare arbiter).
      const p = at();
      allies.push(ecs.add({ id: 'gate-weak', isMob: true, type: 'zombie', health: 1, maxHealth: 100, position: new THREE.Vector3(p.x, p.y, p.z - 3) }));
      setIntent('snare', true);
      frames(2);
      return readSnareState().channeling;
    },
  },
  squad: {
    run: () => {
      // Nobody in the aim and no fight on: the key opens the page where one of the squad is let go and two are fused.
      let opened = 0;
      useGameStore.setState({ setShowFieldGuide: () => { opened += 1; } });
      setIntent('snare', true);
      frames(2);
      useGameStore.setState({ setShowFieldGuide: saved.setShowFieldGuide });
      return opened;
    },
    min: 1,
  },
};

const SURFACES = [
  ...PANEL_FLAGS.map((f) => ({ name: f, write: { [f]: true } })),
  { name: 'endingPending', write: { endingPending: true } },
  { name: 'graphicsLost', write: { graphicsLost: true } },
];

/** One mount: stand, raise the gate, put the surface up (or none), drive the verb. */
function measure(verb, surface) {
  standPlayer();
  act(() => { useGameStore.setState({ binds: 2, ember: EMBER_MAX }); });
  setActive(true);
  if (surface) act(() => { useGameStore.setState(surface.write); });
  const gates = { active: getInput().active, inputLive: isInputLive(useGameStore.getState(), getInput().active), alive: useGameStore.getState().isAlive };
  const out = VERBS[verb].run();
  cleanup();
  resetInput();
  clearSnareState();
  for (const e of allies.splice(0)) ecs.remove(e);
  delete GameMethods.checkMobsInMeleeCone;
  useGameStore.setState(CLEAR);
  return { out, gates };
}
const acted = (verb, out) => (typeof out === 'number' ? out >= VERBS[verb].min : !!out);

describe('INVARIANT: the Player loop takes no input while a surface covers the game, with the gate up', () => {
  it.each(Object.keys(VERBS))('%s acts in play, and under no covering surface', (verb) => {
    const live = measure(verb, null);
    expect(acted(verb, live.out), `PRESENCE: ${verb} did nothing in play (${JSON.stringify(live)}), so nothing below was measured`).toBe(true);
    const ran = [];
    const under = [];
    for (const s of SURFACES) {
      const r = measure(verb, s);
      under.push(typeof r.out === 'number' ? +r.out.toFixed(3) : r.out);
      if (r.gates.active !== true || r.gates.inputLive !== false) ran.push(`${s.name}: SETUP: the gate is not up under the surface, or input reads live: ${JSON.stringify(r.gates)}`);
      else if (acted(verb, r.out)) ran.push(`${s.name}: ${verb} acted behind the surface (${JSON.stringify(r.out)}; ${JSON.stringify(r.gates)})`);
    }
    console.log(`[player-input-live] ${verb}: in play ${JSON.stringify(typeof live.out === 'number' ? +live.out.toFixed(3) : live.out)}; ` +
      `${SURFACES.length} surfaces checked: ${JSON.stringify(under)}; ${ran.length} violations`);
    expect(SURFACES.length, 'the denominator: every PANEL_FLAG, VICTORY and the lost-context panel').toBe(PANEL_FLAGS.length + 2);
    expect(ran, `${verb} behind a covering surface`).toEqual([]);
  });
});

describe('a press of Bind is always answered', () => {
  const press = () => { setIntent('snare', true); frames(2); setIntent('snare', false); frames(2); };
  const stands = (over) => { const p = at(); for (const e of [...mobsQuery.entities]) ecs.remove(e); allies.push(ecs.add({ id: 'gate-foe', isMob: true, type: 'zombie', health: 100, maxHealth: 100, position: new THREE.Vector3(p.x, p.y, p.z - 3), ...over })); };
  let opened;
  beforeEach(() => {
    opened = 0;
    standPlayer();
    act(() => { useGameStore.setState({ binds: 2, setShowFieldGuide: () => { opened += 1; } }); });
    setActive(true);
  });
  afterEach(() => useGameStore.setState({ setShowFieldGuide: saved.setShowFieldGuide }));

  it('one that is too healthy, or that never binds, says so, and no page goes up over it', () => {
    stands({});
    press();
    stands({ health: 1, elite: 'captain' });
    press();
    expect([h.denied, opened]).toEqual([['bind-strong', 'bind-never'], 0]);
  });

  it('one too healthy is left to the player by the squad, and it says so', () => {
    allies.push(ecs.add({ isAlly: true, id: 'gate-ally', type: 'spider', baseType: 'spider', health: 20, maxHealth: 20, position: new THREE.Vector3(1, 51, 0) }));
    stands({});
    press();
    expect(h.denied).toEqual(['bind-leave']);
    expect(isSpared(mobsQuery.entities[0], worldNow(), null)).toBe(true);
  });

  it('with the squad and the village full it says so, and a second press opens the page to let one go; with two that could fuse beside them nothing is fused', () => {
    act(() => { useGameStore.setState({ home: Array.from({ length: HOME_MOST }, () => ({ type: 'zombie' })) }); });
    for (const type of ['spider', 'zombie']) allies.push(ecs.add({ isAlly: true, id: `gate-ally-${type}`, type, baseType: type, health: 20, maxHealth: 20, position: new THREE.Vector3(1, 51, 0) }));
    stands({ health: 1 });
    press();
    expect([h.denied, opened, readSnareState().channeling]).toEqual([['bind-full'], 0, false]);
    press();
    frames(200);
    expect([h.denied, opened]).toEqual([['bind-full'], 1]);
    expect(alliesQuery.entities.length, 'a press of Bind took two of the squad').toBe(2);
    act(() => { useGameStore.setState({ home: [] }); });
  });
});

describe('a key for what is not had yet says nothing where it acts on nothing', () => {
  const KEYS = ['x'];
  const press = (target, ch) => act(() => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key: ch, code: `Key${ch.toUpperCase()}`, bubbles: true, cancelable: true }));
  });
  const lockedToasts = () => h.denied.filter((k) => k === 'bind-shut').length;

  it('on touch, X typed into World Manager\'s name field, or pressed under VICTORY, raises no toast; in play it does', async () => {
    h.touch = true;
    act(() => { useGameStore.setState({ binds: 0 }); });
    render(<Player isWorldBuilt />);
    setActive(true); // touch play: MenuSystem's enterPlay raises the gate, and nothing on this path drops it
    const rows = {};
    h.denied.length = 0;
    for (const ch of KEYS) press(window, ch);
    rows.play = lockedToasts();

    act(() => { useGameStore.setState({ showSettings: false, showWorldManager: true }); });
    render(<WorldManager gameState={{}} onWorldLoad={() => {}} onClose={() => {}} />);
    fireEvent.click(await whenLoaded(() => screen.queryByTestId('world-create-new')));
    const field = await whenLoaded(() => screen.queryByTestId('world-name-field'));
    h.denied.length = 0;
    for (const ch of [...KEYS, ...'rex']) { act(() => { field.focus(); }); press(field, ch); }
    rows.worldManagerField = lockedToasts();
    rows.fieldFocused = document.activeElement === field;
    act(() => { useGameStore.setState({ showWorldManager: false, endingPending: true }); });
    h.denied.length = 0;
    for (const ch of KEYS) press(window, ch);
    rows.victory = lockedToasts();
    rows.gateUp = getInput().active;
    expect(rows, 'toasts per place (play is the presence)').toEqual({
      play: 1, worldManagerField: 0, fieldFocused: true, victory: 0, gateUp: true,
    });
  });
});

describe('a lock the browser grants late', () => {
  it('is given back when a surface went up while it was asked for: under it the surface\'s own button could not be clicked', () => {
    const lock = { held: false };
    Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => (lock.held ? document.body : null) });
    document.exitPointerLock = () => { lock.held = false; document.dispatchEvent(new Event('pointerlockchange')); };
    const grant = () => act(() => { lock.held = true; document.dispatchEvent(new Event('pointerlockchange')); });
    try {
      render(<Player isWorldBuilt />);
      grant();
      expect({ held: lock.held, active: getInput().active }, 'SETUP: a lock granted in play is not taken').toEqual({ held: true, active: true });
      act(() => document.exitPointerLock());
      act(() => { useGameStore.setState({ showInventory: true }); });
      grant();
      expect({ held: lock.held, active: getInput().active }).toEqual({ held: false, active: false });
    } finally { delete document.pointerLockElement; delete document.exitPointerLock; }
  });
});
