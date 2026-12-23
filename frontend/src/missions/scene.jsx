// scene.jsx — the scene of the mission the player is at, mounted by the boot chunk's slot (world/Terrain.jsx MissionSlot).
import React from 'react';
import { useGameStore } from '../store/useGameStore';
import { PetScene } from '../pets/PetScene.tsx';
import { missionRuns } from './live.js';
import { MISSIONS } from './list.ts';

export function MissionScene() {
  const id = useGameStore((s) => s.missionHere);
  const Scene = MISSIONS.find((m) => m.id === id)?.Scene;
  const site = missionRuns()[id]?.site?.();
  return (
    <>
      {Scene && site ? <Scene key={`${id}:${site.x}:${site.z}`} run={missionRuns()[id]} /> : null}
      {MISSIONS.map((m) => {
        const at = m.Far && missionRuns()[m.id]?.site?.();
        return at ? <m.Far key={`${m.id}:${at.x}:${at.z}`} run={missionRuns()[m.id]} /> : null;
      })}
      <PetScene />
    </>
  );
}
