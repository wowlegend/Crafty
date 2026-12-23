// live.ts — the missions running on this page, by id: missions.ts fills it, the scenes and the HUD read it.
import type { MissionRun } from './types.ts';

const runs: Record<string, MissionRun> = {};
export const missionRuns = () => runs;
export function setMissionRuns(next: Record<string, MissionRun>) {
  for (const k of Object.keys(runs)) delete runs[k];
  Object.assign(runs, next);
}
