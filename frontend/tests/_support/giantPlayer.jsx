// giantPlayer.jsx: the stepped player on a sand flat with the giant's own body, for the play tests of the climb and the
// fight. The real Player loop, controller and Rapier; keys and gaze only. The test file mocks R3F and
// @react-three/rapier round `h`, as tests/_support/missionPlayer.jsx's do.
import React from 'react';
import { vi } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';

const { Player } = await import('../../src/Components.jsx');
const { useGameStore } = await import('../../src/store/useGameStore.jsx');
const { setActive, setIntent, resetInput } = await import('../../src/input/inputState');
const { tickWorldClock, worldNow } = await import('../../src/game/worldClock.js');
const { PANEL_FLAGS } = await import('../../src/ui/panelState.js');
const { GameMethods } = await import('../../src/GameMethods.js');
const { toBody, fromBody } = await import('../../src/game/movingGround.ts');

export const GROUND = 30;
const KEYS = ['moveF', 'moveB', 'moveL', 'moveR'];

export function makeGiantPlayer(h) {
  let nowSpy, dt = 1 / 60, owed = 0;
  const hurts = [];
  const said = [];
  const p = {
    hurts, said,
    S: () => useGameStore.getState(),
    store: useGameStore, methods: GameMethods, worldNow, act,
    /** Frames a second of the screen; the world still steps at 60. */
    rate(hz) { dt = 1 / hz; },
    feet() { const t = h.body.translation(); return { x: t.x, y: t.y - 0.9, z: t.z }; },
    /** The feet in the giant's frame. */
    on(giant) { return toBody(giant, p.feet()); },
    keys(on = {}) { for (const k of KEYS) setIntent(k, !!on[k]); },
    look(v) { h.camera.lookAt(v.x, v.y, v.z); h.camera.updateMatrixWorld(); },
    step() {
      h.wall += dt;
      tickWorldClock(h.wall * 1000);
      const t = h.body.translation();
      useGameStore.setState({ playerPosition: { x: t.x, y: t.y + 0.67, z: t.z } });
      h.each?.(dt);
      h.frame({ camera: h.camera, clock: { getElapsedTime: () => h.wall, elapsedTime: h.wall } }, dt);
      for (owed += dt; owed >= 1 / 60 - 1e-9; owed -= 1 / 60) h.world.step();
    },
    frames: (n) => act(() => { for (let i = 0; i < n; i++) p.step(); }),
    seconds: (s) => p.frames(Math.round(s / dt)),
    jump: () => setIntent('jump', true),
    /** Head for `to(giant)`, a point that may move, as a person does: face it, hold forward, jump when held up. */
    go(to, { within = 0.8, limit = 12, jump = true, until = null, on = null } = {}) {
      let ok = false, still = 0, last = null;
      act(() => {
        for (let i = 0; i < limit / dt && !ok; i++) {
          const f = p.feet(), w = to();
          ok = until ? until(f) : Math.hypot(f.x - w.x, f.z - w.z) < within;
          p.look({ x: w.x, y: h.camera.position.y, z: w.z });
          p.keys({ moveF: !ok });
          const at = on ? toBody(on, f) : f; // held up on a deck is held up against the deck
          still = last && Math.hypot(at.x - last.x, at.y - last.y, at.z - last.z) < 0.02 ? still + dt : 0;
          last = at;
          if (jump && still > 0.12) { p.jump(); still = 0; }
          p.step();
        }
        p.keys();
      });
      return ok;
    },
    place(v) { h.body.setTranslation({ x: v.x, y: v.y + 0.95, z: v.z }, true); h.world.propagateModifiedBodyPositionsToColliders(); },
    async begin(from) {
      await RAPIER.init();
      h.world = new RAPIER.World({ x: 0, y: -30, z: 0 });
      h.world.createCollider(RAPIER.ColliderDesc.cuboid(300, 2, 300).setTranslation(0, GROUND - 2, 0));
      h.body = h.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(from.x, from.y + 0.95, from.z));
      h.world.createCollider(RAPIER.ColliderDesc.capsule(0.5, 0.4), h.body);
      h.world.step();
      h.camera = new THREE.PerspectiveCamera(75, 1, 0.1, 500);
      nowSpy = vi.spyOn(performance, 'now').mockImplementation(() => h.wall * 1000);
      GameMethods.checkMobsInMeleeCone = () => [];
      GameMethods.placedCells = { answered: () => true, unindexed: () => [] };
      useGameStore.setState({
        ...Object.fromEntries(PANEL_FLAGS.map((f) => [f, false])), gameStarted: true, isAlive: true, victoryPending: false, isCaptureMode: false,
        resumeSpawn: { x: from.x, y: from.y + 0.95, z: from.z }, gameCamera: h.camera, worldBlocks: new Map(), missions: {}, missionHere: null,
        playerRigidBodyRef: { current: h.body }, getMobGroundLevel: () => GROUND, getMobFloor: () => GROUND, _spawnTime: 0,
        damagePlayer: (n, source) => hurts.push([n, source]), addNotification: (k) => said.push(k),
        playSpatialSound: () => {}, triggerCameraShake: () => {},
      });
      render(<Player isWorldBuilt />);
      setActive(true);
      p.seconds(0.5);
    },
    end() { cleanup(); resetInput(); nowSpy.mockRestore(); delete GameMethods.placedCells; },
    fromBody,
  };
  return p;
}
