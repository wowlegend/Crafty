// scene.jsx — the scene of the mission the player is at, mounted by the boot chunk's slot (world/Terrain.jsx MissionSlot).
import React from 'react';
import { useGameStore } from '../store/useGameStore';
import { missionRuns } from './live.js';
import { BellScene } from './bell/scene.jsx';
import { MirrorScene } from './mirror/scene.jsx';

const SCENES = { bell: BellScene, mirror: MirrorScene };

export function MissionScene() {
  const id = useGameStore((s) => s.missionHere);
  const Scene = SCENES[id];
  const run = missionRuns()[id];
  return Scene && run?.site() ? <Scene key={`${id}:${run.site().x}:${run.site().z}`} run={run} /> : null;
}
