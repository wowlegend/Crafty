// @vitest-environment jsdom
import { it, vi, expect } from 'vitest';
import React from 'react';
import { render, act } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';

/**
 * NOBODY IS HELD AT A LANDMARK. The real Player on the real land walks and jumps about the landmarks nearest home, their stone as the game stands it
 * up, and is never taken out of rock they are not in (game/stuckInRock.ts). A landmark's stone was once read unturned there: beside a shrine the
 * hero was put back where they stood three times a second, and two robots in thirty never got away again.
 */
const h = vi.hoisted(() => ({ frame: null, camera: null, body: null, world: null, wall: 100 }));
vi.mock('@react-three/fiber', () => ({ useFrame: (cb) => { h.frame = cb; }, useThree: (sel) => (sel ? sel({ camera: h.camera }) : { camera: h.camera }) }));
vi.mock('@react-three/rapier', async () => {
  const R = await import('react');
  return {
    RigidBody: R.forwardRef(function RigidBody(_props, ref) { R.useImperativeHandle(ref, () => h.body); return null; }),
    CapsuleCollider: () => null, useRapier: () => ({ rapier: RAPIER, world: h.world }),
  };
});
vi.mock('../../src/render/playerRender', () => ({ StableMagicHands: () => null }));
vi.mock('../../src/render/ViewmodelLayer.jsx', () => ({ ViewmodelLayer: ({ children }) => <>{children}</> }));
vi.mock('../../src/render/BeastAvatar', () => ({ BeastAvatar: () => null }));
vi.mock('../../src/world/SquadAISystem.jsx', () => ({ SquadAISystem: () => null }));
vi.mock('../../src/world/ElementZoneSystem.jsx', () => ({ ElementZoneSystem: () => null }));

const { Player } = await import('../../src/player/Player.tsx');
const { useGameStore } = await import('../../src/store/useGameStore.jsx');
const { setActive, setIntent } = await import('../../src/input/inputState');
const { tickWorldClock } = await import('../../src/game/worldClock.js');
const { placeBody } = await import('../../src/game/kinematicMove.js');
const { deeds } = await import('../../src/game/playerDeeds.ts');
const { PANEL_FLAGS } = await import('../../src/ui/panelState.js');
const { GameMethods } = await import('../../src/GameMethods.js');
const { loadTerrainWorker, workerVerbIo } = await import('../_support/terrainWorker.js');
const { raycastFloor, raycastTop } = await import('../_support/rapierGroundProbes.js');
const { chunkOf, CHUNK_SIZE } = await import('../../src/world/chunkLayout.js');
const { landmarksInSight } = await import('../../src/world/landmarkField.ts');
const { LANDMARK_DESIGNS } = await import('../../src/world/landmarkDesigns.ts');
const { modelCollider } = await import('../../src/world/structureColliders.ts');
const { loadPlace, placeLoader } = await import('../../src/render/placeModels.js');

const stoneOf = (kind) => loadPlace(kind, () => {
  const b = readFileSync(resolve(process.cwd(), `src/render/models/landmark-${kind}.glb`)), own = new ArrayBuffer(b.length); // jsdom's own kind of buffer
  new Uint8Array(own).set(b);
  return placeLoader().parseAsync(own, '');
}).then((p) => p.solid);

it('a hero walks and jumps about every landmark near home and is never held there', async () => {
  await RAPIER.init();
  await loadTerrainWorker();
  const io = workerVerbIo({ onBroken: () => {} });
  io.post({ type: 'init', payload: { seed: 12345, ground: 'smooth' } });
  h.world = new RAPIER.World({ x: 0, y: -30, z: 0 });
  h.body = h.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 200, 0));
  h.world.createCollider(RAPIER.ColliderDesc.capsule(0.5, 0.4), h.body);
  h.camera = new THREE.PerspectiveCamera(75, 1, 0.1, 500);
  vi.spyOn(performance, 'now').mockImplementation(() => h.wall * 1000);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  GameMethods.checkMobsInMeleeCone = () => [];
  GameMethods.placedCells = { answered: () => true, unindexed: () => [] };
  const top = raycastTop(RAPIER, h.world);
  useGameStore.setState({
    ...Object.fromEntries(PANEL_FLAGS.map((f) => [f, false])), gameStarted: true, isAlive: true, endingPending: false, gameCamera: h.camera, worldBlocks: new Map(), missions: {},
    missionHere: null, playerRigidBodyRef: { current: h.body }, getMobGroundLevel: top, getMobFloor: raycastFloor(RAPIER, h.world),
    damagePlayer: () => {}, playSpatialSound: () => {}, triggerCameraShake: () => {}, addNotification: () => {},
  });
  const step = () => {
    h.wall += 1 / 60;
    tickWorldClock(h.wall * 1000);
    const t = h.body.translation();
    useGameStore.setState({ playerPosition: { x: t.x, y: t.y + 0.67, z: t.z } });
    h.frame({ camera: h.camera, clock: { getElapsedTime: () => h.wall, elapsedTime: h.wall } }, 1 / 60);
    h.world.step();
  };
  let seed = 7, mounted = false;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

  const kinds = new Map();
  for (const m of landmarksInSight(0, 0, [], null).sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))) if (!kinds.has(m.kind) && !LANDMARK_DESIGNS[m.kind].great) kinds.set(m.kind, m);
  expect(kinds.size, 'SETUP: the landmarks near home').toBeGreaterThan(4);
  const held = {};
  for (const m of kinds.values()) {
    const { reach } = LANDMARK_DESIGNS[m.kind], r = Math.ceil((reach + 4) / CHUNK_SIZE);
    for (let cx = chunkOf(m.x) - r; cx <= chunkOf(m.x) + r; cx++) for (let cz = chunkOf(m.z) - r; cz <= chunkOf(m.z) + r; cz++) io.post({ type: 'generate', payload: { cx, cz } });
    for (const { payload: { cx, cz, positions, indices, treeShape } } of io.received.splice(0).filter((q) => q.type === 'chunk_mesh')) {
      const rb = h.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(cx * CHUNK_SIZE, 0, cz * CHUNK_SIZE));
      h.world.createCollider(RAPIER.ColliderDesc.trimesh(positions, indices), rb);
      if (treeShape) h.world.createCollider(RAPIER.ColliderDesc.trimesh(treeShape.positions, treeShape.indices), rb);
    }
    modelCollider(h.world, RAPIER, await stoneOf(m.kind), [m.x, m.y, m.z], m.yaw);
    h.world.step();
    for (let i = 0; i < 4; i++) {
      // Down near its middle, where its chest is, and about for eight seconds.
      const x = m.x + (rnd() - 0.5) * 10, z = m.z + (rnd() - 0.5) * 10, at = { x, y: top(x, z) + 1.2, z };
      useGameStore.setState({ resumeSpawn: at });
      placeBody(h.world, h.body, at);
      if (!mounted) { render(<Player isWorldBuilt />); setActive(true); mounted = true; act(() => { for (let k = 0; k < 40; k++) step(); }); placeBody(h.world, h.body, at); }
      const was = deeds.freed;
      let way = 0;
      act(() => {
        for (let k = 0; k < 60 * 8; k++) {
          const p = h.body.translation();
          if (k % 40 === 0) way = rnd() * Math.PI * 2;
          if (Math.hypot(p.x - m.x, p.z - m.z) > 8) way = Math.atan2(m.z - p.z, m.x - p.x);
          h.camera.position.set(p.x, p.y + 0.67, p.z);
          h.camera.lookAt(p.x + Math.cos(way), p.y + 0.67, p.z + Math.sin(way));
          h.camera.updateMatrixWorld();
          setIntent('moveF', true);
          if (k % 90 === 45) setIntent('jump', true);
          step();
        }
      });
      if (deeds.freed > was) held[m.kind] = (held[m.kind] ?? 0) + deeds.freed - was;
    }
  }
  expect(held, 'times the hero was taken out of rock, by landmark').toEqual({});
}, 60000);
