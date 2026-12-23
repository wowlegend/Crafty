import * as THREE from 'three';
import React from 'react';

/**
 * The real BossEntity mounted under R3F's createRoot with frameloop 'never' and a renderer that draws nothing, for gates
 * that read the dragon's own frame loop (its flight, its move machine and what they hand the store).
 *
 * The calling test file mocks '@react-three/fiber' to its ESM build and 'src/render/Outlines.jsx' to a null component
 * (vi.mock is hoisted only within the file that writes it), and sets IS_REACT_ACT_ENVIRONMENT. `storeState` is merged
 * into the game store before the mount. Each frame() advances the world clock by a 60 Hz step and runs one R3F frame.
 */
export async function mountBoss({ bossPhase, bossTier, bossHealth = 400, ground, eye, storeState = {} }) {
  const { createRoot, advance, act, extend } = await import('@react-three/fiber');
  const { tickWorldClock } = await import('../../src/game/worldClock.ts');
  const { bossCombat, resetBossCombat } = await import('../../src/game/bossCombat.js');
  const { useGameStore } = await import('../../src/store/useGameStore.jsx');
  const { BossEntity } = await import('../../src/render/BossEntity.jsx');
  extend(THREE);
  useGameStore.setState({ getMobGroundLevel: () => ground, isAlive: true, isPlayerInvincible: () => false,
    damagePlayer: () => {}, triggerCameraShake: () => {}, hitstopUntil: 0, hitstopStart: 0, isCaptureMode: false,
    litShrines: [], ...storeState });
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
    store = root.render(<BossEntity bossActive bossPositionRef={posRef} bossPhase={bossPhase} bossHealth={bossHealth}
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
    unmount: async () => { await act(async () => { root.unmount(); }); },
  };
}
