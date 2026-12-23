// live.js — the missions running on this page, by id: missions.js fills it, the scenes and the HUD read it.
const runs = {};
export const missionRuns = () => runs;
export function setMissionRuns(next) {
  for (const k of Object.keys(runs)) delete runs[k];
  Object.assign(runs, next);
}
