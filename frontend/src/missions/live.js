// live.js — the missions running on this page, by id: missions.js fills it, the scenes and the HUD read it.
/** @type {Record<string, any>} */
const runs = {};
export const missionRuns = () => runs;
/** @param {Record<string, import('./contract.ts').MissionRun>} next */
export function setMissionRuns(next) {
  for (const k of Object.keys(runs)) delete runs[k];
  Object.assign(runs, next);
}
