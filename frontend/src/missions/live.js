// live.js — the missions running on this page, by id: missions.js fills it, the scenes and the HUD read it.
/** @type {Record<string, any>} */
const runs = {};
export const missionRuns = () => runs;
/** What a run tells when its boss, called back, falls again (missions/rematch.ts), by the run's id: missions.js fills it. */
export const rematches = { beaten: (_id) => {} };
/** @param {Record<string, import('./types.ts').MissionRun>} next */
export function setMissionRuns(next) {
  for (const k of Object.keys(runs)) delete runs[k];
  Object.assign(runs, next);
}
