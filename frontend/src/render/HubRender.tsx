// HubRender.tsx: the Hearth's village (world/hubLayout.ts) and its fire. The models load as one lazy chunk
// (render/HubModels.tsx); the fire's light is here, mounted from the first frame and dark while the Hearth is cold,
// because mounting a light re-links every lit program (render/lightPool.tsx).
import React, { useRef } from 'react';
import type { PointLight } from 'three';
import { useFrame } from '@react-three/fiber';
import { useGameStore } from '../store/useGameStore.tsx';
import { HEARTH_Y, HEARTH_FIRE, HEARTH_BRAZIER } from '../world/homeAnchor.ts';
import { WorldPointLight } from './lightPool.tsx';
import { hearthFire, inFire, stepHearthFire } from './fireColour.ts';
import { hearthGlowRef, hearthLight, hearthMarksRef, hearthTurns, lampsFollow } from './hearthGlow.ts';
import { marksOf } from '../game/dark.ts';
import { fireIsOut } from '../game/fireOut.ts';
import { worldDelta } from '../game/worldClock.ts';
import { lazySlot } from '../utils/late.ts';
import type { GameState } from '../store/gameState.ts';
import type { createGroundIndex } from '../world/groundIndex.ts';

const loadHub = () => import('./HubModels.tsx');
// Asked for with the scene's own code: once the page is at the first picture, each step of a download waits behind a long piece of that.
void loadHub().catch(() => {});
const HubModels = lazySlot(loadHub, null, 'picture');
const KeepersStone = lazySlot(() => import('./KeepersStone.tsx'));

/** The Hearth's flame, 0 to 1: nothing before the kindle, then as the night leaves it (night/hearthFlame.ts). */
const hearthFlameOf = (s: Pick<GameState, 'hearthLit' | 'hearthFlame'>) => (s.hearthLit === false ? 0 : Math.max(0, Math.min(1, s.hearthFlame ?? 1)));

/** `index`: the ground as monsters read it (world/groundIndex.ts), which the houses are walls in. */
export const HubRender = React.memo(({ index }: { index?: Pick<ReturnType<typeof createGroundIndex>, 'setWalls'> | null }) => {
  // A rare subscription: it changes at the kindle and at the flame's quarter steps.
  const flame = useGameStore(hearthFlameOf), named = useGameStore((s) => s.keeper !== null), light = useRef<PointLight>(null);
  useFrame((_, delta) => {
    stepHearthFire(worldDelta(delta));
    // The drawn fire eases to its new height; the light steps, as the siege reads it.
    const k = 1 - Math.exp(-worldDelta(delta) * 3);
    const s = useGameStore.getState();
    hearthGlowRef.current += (hearthFlameOf(s) - hearthGlowRef.current) * k;
    // A colour its keeper chose stands before the one the dark has given it.
    const chosen = hearthFire.n;
    hearthTurns(chosen ? 0 : marksOf(s.dark), 1 - Math.exp(-worldDelta(delta) * 1.2));
    if (chosen) inFire(chosen, '#FFA23C', hearthLight);
    if (light.current) { if (!chosen && hearthMarksRef.current > 0.01) light.current.color.copy(hearthLight); else inFire(chosen, HEARTH_FIRE.color, light.current.color); }
    lampsFollow(fireIsOut(s) && !s.isDay ? 0 : 1, worldDelta(delta), s.worldLoadedAt);
  });
  return (
    <>
      <WorldPointLight ref={light} position={[HEARTH_BRAZIER.x, HEARTH_Y + 1 + HEARTH_FIRE.height, HEARTH_BRAZIER.z]} intensity={HEARTH_FIRE.intensity * flame} distance={HEARTH_FIRE.distance} color={HEARTH_FIRE.color} />
      <HubModels index={index} />
      {named && <KeepersStone />}
    </>
  );
});
