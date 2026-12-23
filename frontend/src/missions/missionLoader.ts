// missionLoader.ts — the boot chunk's one door to the missions' own chunk (missions/missions.ts): their rules, scenes, words
// and voices, fetched once the world is built and installed once. What must hold before then is in the boot chunk: the
// ground they lie in (sites.js); the terrain worker builds their rooms (stamp.js).
import { onceRetrying, surely } from '../utils/late.ts';

const loadMissions = onceRetrying(() => import('./missions.ts').then(async (m) => { await m.findSites(); m.installMissions(); }));

/** Again until they come: nothing else in the game asks for them a second time, and the temple's rooms are in the ground whether
 *  or not their water, bells and doors are. */
export const loadMissionsSurely = surely(loadMissions);
