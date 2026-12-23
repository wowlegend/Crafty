// scene.tsx — the scene of the mission the player is at, mounted by the boot chunk's slot (world/Terrain.jsx MissionSlot).
import React from 'react';
import { useGameStore } from '../store/useGameStore';
import { PetScene } from '../pets/PetScene.tsx';
import { GameMethods } from '../GameMethods';
import { SunFlash } from './SunFlash.tsx';
import { CallStones } from './CallStones.tsx';
import { Shot } from './ShotView.tsx';
import { Seals } from './mend/Seal.tsx';
import { HomeRingScene } from './mend/RingView.tsx';
import { SecretsScene } from './secrets/SecretsView.tsx';
import { missionRuns } from './live.ts';
import { hasPower } from './powers.ts';
import { MISSIONS } from './list.ts';
import type { MissionRun } from './types.ts';

/** A mission's scenes are given its own run, whatever it holds past what every run has. */
const runOf = (id: string) => missionRuns()[id] as MissionRun as never;

export function MissionScene() {
  const id = useGameStore((s) => s.missionHere);
  const sun = useGameStore((s) => hasPower('sunstone', s));
  // The dragon's own winners were promised their stones before the giant had come (missions/rematch.ts).
  const won = useGameStore((s) => s.gameWon || (s.missions?.rematch as { told?: boolean } | undefined)?.told === true);
  const at = MISSIONS.find((m) => m.id === id);
  return (
    <>
      {MISSIONS.map((m) => {
        const site = at && (m.id === id || m.id === at.within) ? missionRuns()[m.id]?.site() : null;
        return site ? <group name={`mission-${m.id}`} key={`${m.id}:${site.x}:${site.z}`}><m.Scene run={runOf(m.id)} /></group> : null;
      })}
      {MISSIONS.map((m) => {
        const far = missionRuns()[m.id]?.site();
        return m.Far && far ? <group name={`mission-${m.id}`} key={`${m.id}:${far.x}:${far.z}`}><m.Far run={runOf(m.id)} /></group> : null;
      })}
      <PetScene />
      <Shot />
      {GameMethods.mission?.mend && <Seals mend={GameMethods.mission.mend} />}
      {GameMethods.mission?.ring && <HomeRingScene ring={GameMethods.mission.ring} />}
      {GameMethods.mission?.secrets && <SecretsScene secrets={GameMethods.mission.secrets} />}
      {won && GameMethods.mission?.stones && <CallStones stones={GameMethods.mission.stones} />}
      {sun && GameMethods.mission?.flashFx && <SunFlash fx={GameMethods.mission.flashFx} />}
    </>
  );
}
