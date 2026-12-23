// scene.jsx — the scene of the mission the player is at, mounted by the boot chunk's slot (world/Terrain.jsx MissionSlot).
import { useDeferredValue } from 'react';
import { useGameStore } from '../store/useGameStore';
import { PetScene } from '../pets/PetScene.tsx';
import { GameMethods } from '../GameMethods';
import { SunFlash } from './SunFlash.tsx';
import { missionRuns } from './live.js';
import { MISSIONS } from './list.ts';

export function MissionScene() {
  // Deferred, so React builds a site's stone, coral and bells a few milliseconds at a time: in one go they stop the game for
  // up to a quarter of a second, on the walk towards them. A site left goes at once.
  const near = useGameStore((s) => s.missionHere);
  const id = useDeferredValue(near, null) === near ? near : null;
  const far = useDeferredValue(true, false);
  const sun = useGameStore((s) => s.missions?.mirror?.done === true);
  const Scene = MISSIONS.find((m) => m.id === id)?.Scene;
  const site = missionRuns()[id]?.site?.();
  return (
    <>
      {Scene && site ? <Scene key={`${id}:${site.x}:${site.z}`} run={missionRuns()[id]} /> : null}
      {far && MISSIONS.map((m) => {
        const at = m.Far && missionRuns()[m.id]?.site?.();
        return at ? <m.Far key={`${m.id}:${at.x}:${at.z}`} run={missionRuns()[m.id]} /> : null;
      })}
      <PetScene />
      {sun && GameMethods.mission?.flashFx && <SunFlash fx={GameMethods.mission.flashFx} />}
    </>
  );
}
