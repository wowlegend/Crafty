import * as THREE from 'three';
import React from 'react';
// Read here, not in mountBoss: the game is a long read on a busy machine, and a hook is given up after ten seconds.
import { createRoot, advance, act, extend } from '@react-three/fiber';
import { tickWorldClock } from '../../src/game/worldClock.js';
import { bossCombat, resetBossCombat } from '../../src/game/bossCombat.js';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { Dragon } from '../../src/dragon/Dragon.tsx';

/**
 * The real Dragon mounted under R3F's createRoot with frameloop 'never' and a renderer that draws nothing, for gates
 * that read the dragon's own frame loop (its flight, its move machine and what they hand the store).
 *
 * The calling test file mocks '@react-three/fiber' to its ESM build and 'src/render/Outlines.jsx' to a null component
 * (vi.mock is hoisted only within the file that writes it), and sets IS_REACT_ACT_ENVIRONMENT. `storeState` is merged
 * into the game store before the mount. Each frame() advances the world clock by a 60 Hz step and runs one R3F frame.
 */
export async function mountBoss({ bossPhase, bossTier, bossHealth = 400, ground, eye, storeState = {} }) {
  extend(THREE);
  useGameStore.setState({ getMobGroundLevel: () => ground, isAlive: true, isPlayerInvincible: () => false,
    damagePlayer: () => {}, triggerCameraShake: () => {}, hitstopUntil: 0, hitstopStart: 0,
    litShrines: [], bossHealth, ...storeState });
  let clock = 1000;
  tickWorldClock(clock);
  const posRef = { current: [0, 0, 0] };
  const canvas = document.createElement('canvas');
  const renderer = {
    domElement: canvas, shadowMap: { enabled: false, type: THREE.PCFShadowMap }, xr: null,
    outputColorSpace: THREE.SRGBColorSpace, toneMapping: THREE.NoToneMapping, toneMappingExposure: 1,
    setPixelRatio() {}, getPixelRatio: () => 1, setSize() {}, dispose() {}, render() {},
    getDrawingBufferSize: (t) => t.set(canvas.width, canvas.height),
  };
  const root = createRoot(canvas);
  await act(async () => {
    await root.configure({
      gl: () => renderer, frameloop: 'never', size: { width: 800, height: 450, top: 0, left: 0 },
      camera: { fov: 75, near: 0.1, far: 500, position: [0, ground + eye, 0] }, events: undefined,
    });
  });
  let store;
  await act(async () => {
    store = root.render(<Dragon bossActive bossPositionRef={posRef} bossPhase={bossPhase}
      bossTier={bossTier} />);
  });
  return {
    posRef, bossCombat, resetBossCombat,
    camera: store.getState().camera,
    frame: async () => {
      clock += 1000 / 60;
      tickWorldClock(clock);
      await act(async () => { advance(clock / 1000, true, store.getState()); });
    },
    /** A twentieth of a second with the page out of sight: no frame is drawn, and the session's own beat steps it (net/heartbeat.ts). */
    beat: async () => {
      const { whileAway } = await import('../../src/net/heartbeat.ts');
      clock += 50;
      tickWorldClock(clock);
      for (const f of whileAway) f(0.05);
    },
    unmount: async () => { await act(async () => { root.unmount(); }); },
  };
}
