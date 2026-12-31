// scene.tsx — the scene of the mission the player is at, mounted by the boot chunk's slot (world/Terrain.jsx MissionSlot).
import React, { useEffect, useState } from 'react';
import { useGameStore } from '../store/useGameStore';
import { PetScene } from '../pets/PetScene.tsx';
import { VillageAnimals } from '../pets/VillageAnimalsView.tsx';
import { HomeCreatures } from '../pets/HomeCreaturesView.tsx';
import { VillageFamily } from '../pets/VillageFamilyView.tsx';
import { GameMethods } from '../GameMethods';
import { Later } from '../utils/late.ts';
import { SunFlash, TheirFlash } from './SunFlash.tsx';
import { TollRings } from './TollRings.tsx';
import { CallStones } from './CallStones.tsx';
import { Shot } from './ShotView.tsx';
import { Seals } from './mend/Seal.tsx';
import { HomeRingScene } from './mend/RingView.tsx';
import { CavePosts, CavesScene } from './caves/CavesView.tsx';
import { LawLanternView } from './lanterns/LawLanternView.tsx';
import { SecretsScene } from './secrets/SecretsView.tsx';
import { opening } from '../night/opening.ts';
import { OpeningView } from '../night/OpeningView.tsx';
import { missionRuns } from './live.ts';
import { hasPower } from './powers.ts';
import { MISSIONS } from './list.ts';
import { sceneStands } from './solid.ts';
import type { MissionRun } from './types.ts';

/** A mission's scenes are given its own run, whatever it holds past what every run has. */
const runOf = (id: string) => missionRuns()[id] as MissionRun as never;

/** After a scene, so that its effect comes after all of the scene's own: every box of it has been made. */
const Stands = ({ id }: { id: string }) => { useEffect(() => sceneStands(id), [id]); return null; };

export function MissionScene() {
  const id = useGameStore((s) => s.missionHere);
  const sun = useGameStore((s) => hasPower('sunstone', s));
  // The dragon's own winners were promised their stones before the giant had come (missions/rematch.ts).
  const won = useGameStore((s) => s.gameWon || (s.missions?.rematch as { told?: boolean } | undefined)?.told === true);
  const at = MISSIONS.find((m) => m.id === id);
  const [opens] = useState(opening.wanted); // the opening film begins at the ring
  return (
    <>
      {MISSIONS.map((m) => {
        const site = at && (m.id === id || m.id === at.within) ? missionRuns()[m.id]?.site() : null;
        return site ? <group name={`mission-${m.id}`} key={`${m.id}:${site.x}:${site.z}`}><m.Scene run={runOf(m.id)} /><Stands id={m.id} /></group> : null;
      })}
      {MISSIONS.map((m) => {
        const far = missionRuns()[m.id]?.site();
        return m.Far && far ? <group name={`mission-${m.id}`} key={`${m.id}:${far.x}:${far.z}`}><Later soon={m.id === 'rift' /* it hangs where a new player first looks */}><m.Far run={runOf(m.id)} /></Later></group> : null;
      })}
      <PetScene />
      <Later><VillageAnimals /></Later>
      <HomeCreatures />
      <Later><VillageFamily /></Later>
      <Shot />
      <Later soon="first"><OpeningView /></Later>
      <group name="mission-stones">
        {GameMethods.mission?.mend && <Later><Seals mend={GameMethods.mission.mend} /></Later>}
        {GameMethods.mission?.ring && <Later soon={opens && 'first'}><HomeRingScene ring={GameMethods.mission.ring} /></Later>}
        {won && GameMethods.mission?.stones && <CallStones stones={GameMethods.mission.stones} />}
      </group>
      {GameMethods.mission?.pale && <group name="pale-lantern"><LawLanternView run={GameMethods.mission.pale} /></group>}
      {GameMethods.mission?.secrets && <group name="wonders"><Later><SecretsScene secrets={GameMethods.mission.secrets} /></Later></group>}
      {GameMethods.mission?.caves && <Later><CavesScene caves={GameMethods.mission.caves} /><CavePosts caves={GameMethods.mission.caves} /></Later>}
      <group name="flashes">
        {sun && GameMethods.mission?.flashFx && <SunFlash fx={GameMethods.mission.flashFx} />}
        <TheirFlash />
        <TollRings />
      </group>
    </>
  );
}
