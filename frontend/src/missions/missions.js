// missions.js — the root of the missions' chunk: it builds each mission's run (missions/<id>/run.js), and gives the game its
// one door to them, GameMethods.mission, which the Player loop, the spells, the talk verb and the compass ask. Every
// answer is a plain read or a request; what a mission's world has is in the store's `missions`, a record per mission.
import { GameMethods } from '../GameMethods';
import { useGameStore } from '../store/useGameStore';
import { registerVoices } from '../SoundManager.jsx';
import { mergeStrings } from '../night/nightStrings.js';
import { worldNow, isWorldFrozenNow } from '../game/worldClock.js';
import { registerTestHook } from '../devtest/testBridge.js';
import { isCaptureMode } from '../devtest/captureMode';
import { notifyDenied } from '../ui/denyToast.js';
import { mobsQuery } from '../ecs/world';
import { retireMob } from '../game/retireMob.js';
import { on, EVENTS } from '../game/eventBus.js';
import { hitsMission, sitesHere, softCells, takenByMission, wardHere } from './ward.js';
import { MISSION_STRINGS } from './strings.js';
import { MISSION_VOICES } from './voices.js';
import { makeBell } from './bell/run.js';
import { makeMirror } from './mirror/run.js';
import { missionRuns, setMissionRuns } from './live.js';
import { hasPower } from './powers.js';
import { MissionCard, MissionObjective } from './hud.jsx';
import { MissionScene } from './scene.jsx';

/** How near a mission's ground the player is when it wakes, and how far when it rests, metres from its middle. */
const WAKE_M = 80;
const REST_M = 105;
const TICK_MS = 250;

/** Build the runs and the door over `deps`; installMissions gives them the game, a test gives them its own. */
export function makeMissions(deps) {
  setMissionRuns({ bell: makeBell(deps), mirror: makeMirror(deps) });
  /** @type {import('./contract.ts').MissionRun[]} */
  const all = Object.values(missionRuns());
  const { getState, setState } = deps;

  const here = () => {
    const p = getState().playerPosition;
    if (!p) return null;
    const was = getState().missionHere;
    for (const run of all) {
      const c = run.middle();
      if (c && Math.hypot(p.x - c.x, p.z - c.z) < (run.id === was ? REST_M : WAKE_M)) return run.id;
    }
    return null;
  };

  /** @type {import('./contract.ts').MissionDoor} */
  const door = {
    waterFace: (x, y, z) => {
      for (const run of all) { const f = run.waterFace(x, y, z); if (f !== null) return f; }
      return null;
    },
    struckBySpell: (p) => all.some((run) => run.struckBySpell(p)),
    swing: (at, dir, heavy) => all.map((run) => run.swing(at, dir, heavy)).some(Boolean),
    clang: (mob, source) => all.forEach((run) => run.clang(mob, source)),
    ward: wardHere,
    aimsPast(at, dir, hit, blocks) {
      // A block the player set down is theirs to mine, whatever stands behind it.
      if (hit && blocks?.get(hit.targetCoords) > 0) return false;
      return hitsMission(hit, blocks) || all.some((run) => run.bellAhead(at, dir));
    },
    softCells,
    use: () => all.some((run) => run.use()),
    riseAt: (fell) => { for (const run of all) { const a = run.riseAt(fell); if (a) return a; } return null; },
    mark: () => { for (const run of all) { const m = run.mark(); if (m) return m; } return null; },
  };

  /** A chest an old save left where a mission now stands gives its things back: nobody could reach it. */
  const freeChests = () => {
    const s = getState();
    if (!s.chests?.size) return;
    const kept = new Map(s.chests);
    for (const [key, chest] of s.chests) {
      if (!takenByMission(...key.split('_').map(Number))) continue;
      for (const [item, n] of Object.entries(chest?.inventory || {})) s.addToInventory?.(item, n);
      kept.delete(key);
    }
    if (kept.size !== s.chests.size) setState({ chests: kept });
  };

  const tick = () => {
    const id = here();
    if (id !== getState().missionHere) setState({ missionHere: id });
    for (const run of all) run.tick();
  };
  return { door, tick, changed: () => all.forEach((run) => run.changed()), reset: () => { all.forEach((run) => run.reset()); freeChests(); } };
}

/** Install the missions; called once per page by missions/missionLoader.js. */
export function installMissions() {
  mergeStrings(MISSION_STRINGS);
  registerVoices(MISSION_VOICES);
  const store = useGameStore;
  const { door, tick, changed, reset } = makeMissions({
    getState: store.getState,
    setState: store.setState,
    methods: GameMethods,
    deny: notifyDenied,
    sites: sitesHere,
    mobs: () => mobsQuery.entities,
    remove: retireMob,
    now: worldNow,
  });
  GameMethods.mission = door;
  GameMethods.hasPower = hasPower;
  store.setState({ missionViews: { Card: MissionCard, Objective: MissionObjective, Scene: MissionScene, open: (s) => !!missionRuns()[s.missionHere]?.goal() } });
  let loadedAt = store.getState().worldLoadedAt;
  reset();
  store.subscribe((s, prev) => {
    if (s.worldLoadedAt !== loadedAt) { loadedAt = s.worldLoadedAt; reset(); return; }
    if (s.missions !== prev.missions) changed();
  });
  on(EVENTS.mobKill, (_type, _at, _source, entity) => { for (const run of Object.values(missionRuns())) run.killed(entity); });
  setInterval(() => { if (!isWorldFrozenNow() && !isCaptureMode()) tick(); }, TICK_MS);
  registerTestHook('missions', missionRuns);
  return { chunk: 'crafty:missions-chunk' };
}
