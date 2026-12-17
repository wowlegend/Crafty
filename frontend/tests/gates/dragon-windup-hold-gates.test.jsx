// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import * as THREE from 'three';
import React from 'react';

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
// drei resolves its own copy of the fiber, whose hooks see no root here; the outline draws nothing this gate reads.
vi.mock('../../src/render/Outlines.jsx', () => ({ Outlines: () => null }));
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

/**
 * THE DRAGON HOLDS STILL THROUGH A WINDUP, in the real BossEntity frame loop (R3F createRoot, frameloop 'never').
 *
 * Every tell rests on it: the bite's arc and the roar's ring are drawn where the windup began, and a dragon that kept
 * charging through its windup would strike from somewhere its tell never showed. The dragon is grounded (phase 1) and
 * unpinned, the player stands within its bite at a bearing each trial turns, and the frames step the world clock; each
 * frame that holds a move (one that is not flown to its aim) must leave the dragon where that move's first frame found
 * it.
 *
 * Mutation-Proof: via scripts/dev/mutate.sh against src/render/BossEntity.jsx, observed RED:
 *   MB1 the hold reads only the test's pin ('rec.pinned || rec.move' cut to 'rec.pinned')
 */
const GROUND = 20;
const PLAYER_EYE_M = 1.62;
const TRIALS = 24;
const FRAMES = 150;

let root, store, act, advance, tickWorldClock, bossCombat, resetBossCombat, useGameStore;
let clock = 1000;
const posRef = { current: [0, 0, 0] };

function nullRenderer(canvas) {
  return {
    domElement: canvas, shadowMap: { enabled: false, type: THREE.PCFShadowMap }, xr: null,
    outputColorSpace: THREE.SRGBColorSpace, toneMapping: THREE.NoToneMapping, toneMappingExposure: 1,
    setPixelRatio() {}, getPixelRatio: () => 1, setSize() {}, dispose() {}, render() {},
    getDrawingBufferSize: (t) => t.set(canvas.width, canvas.height),
  };
}

const frame = async () => {
  clock += 1000 / 60;
  tickWorldClock(clock);
  await act(async () => { advance(clock / 1000, true, store.getState()); });
};

beforeAll(async () => {
  let createRoot, extend;
  ({ createRoot, advance, act, extend } = await import('@react-three/fiber'));
  ({ tickWorldClock } = await import('../../src/game/worldClock.js'));
  ({ bossCombat, resetBossCombat } = await import('../../src/game/bossCombat.js'));
  ({ useGameStore } = await import('../../src/store/useGameStore.jsx'));
  const { BossEntity } = await import('../../src/render/BossEntity.jsx');
  extend(THREE);
  useGameStore.setState({ getMobGroundLevel: () => GROUND, isAlive: true, isPlayerInvincible: () => false,
    damagePlayer: () => {}, triggerCameraShake: () => {}, hitstopUntil: 0, hitstopStart: 0, isCaptureMode: false,
    litShrines: [] });
  tickWorldClock(clock);
  const canvas = document.createElement('canvas');
  root = createRoot(canvas);
  await act(async () => {
    await root.configure({
      gl: () => nullRenderer(canvas), frameloop: 'never', size: { width: 800, height: 450, top: 0, left: 0 },
      camera: { fov: 75, near: 0.1, far: 500, position: [0, GROUND + PLAYER_EYE_M, 0] }, events: undefined,
    });
  });
  await act(async () => {
    store = root.render(<BossEntity bossActive bossPositionRef={posRef} bossPhase={1} bossHealth={400} bossTier={0} />);
  });
});
afterAll(async () => { await act(async () => { root.unmount(); }); });

describe('the dragon through a windup, grounded and unpinned', () => {
  it('stays where the windup began on every frame of every windup, at every bearing', async () => {
    const camera = store.getState().camera;
    let windups = 0, held = 0;
    const drift = [];
    for (let k = 0; k < TRIALS; k++) {
      const a = (k / TRIALS) * Math.PI * 2;
      resetBossCombat(bossCombat);
      bossCombat.pinned = false;
      posRef.current = [Math.sin(a) * 3.5, GROUND + 0.8, Math.cos(a) * 3.5];
      camera.position.set(0, GROUND + PLAYER_EYE_M, 0);
      let move = null, at = null;
      for (let f = 0; f < FRAMES; f++) {
        await frame();
        const m = bossCombat.move;
        if (!m || m === 'diveBomb') { move = null; continue; }
        const p = posRef.current;
        if (m !== move) { move = m; at = [p[0], p[1], p[2]]; windups++; continue; }
        held++;
        const d = Math.hypot(p[0] - at[0], p[1] - at[1], p[2] - at[2]);
        if (d > 1e-6) drift.push(`trial ${k} ${m} frame ${f}: ${d.toFixed(3)} m`);
        // The player walks a little each frame, so a dragon that followed would move.
        camera.position.x += 0.04;
      }
    }
    expect(windups, 'SETUP: no windup began, so nothing was held').toBeGreaterThanOrEqual(TRIALS);
    expect(held, 'SETUP: no frame was read inside a windup').toBeGreaterThan(TRIALS * 10);
    expect(drift, `the dragon moved through its windup on ${drift.length} frames`).toEqual([]);
  });
});
