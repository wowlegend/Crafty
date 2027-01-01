// missions.ts — the root of the missions' chunk: it builds each mission's run (missions/<id>/run.ts), and gives the game its
// one door to them, GameMethods.mission, which the Player loop, the spells, the talk verb and the compass ask. Every
// answer is a plain read or a request; what a mission's world has is in the store's `missions`, a record per mission.
import { homeCaves } from '../world/caves/where.ts';
import type { GameState } from '../store/gameState.ts';
import type { BagKey } from '../data/items.ts';
import type { Mob } from '../ecs/entity.ts';
import { stockUp } from './stockUp.ts';
import { GameMethods } from '../GameMethods';
import { useGameStore } from '../store/useGameStore';
import { registerVoices } from '../audio/SoundManager.jsx';
import { mergeStrings } from '../night/nightStrings.js';
import { worldNow, isWorldFrozenNow } from '../game/worldClock.js';
import { registerTestHook } from '../devtest/testBridge.js';
import { notifyDenied } from '../store/denyToast.js';
import { mobsQuery } from '../ecs/world';
import { stance } from '../game/stanceState.ts';
import { swingAtFolk } from '../game/folkAnswer.ts';
import { retireMob } from '../game/retireMob.js';
import { on, EVENTS } from '../game/eventBus.js';
import { me, players } from '../net/players.js';
import { builtAt, hitsMission, sitesHere, softCells, takenByMission, wardHere } from './ward.ts';
import { climateNoise } from '../world/climate.js';
import { seekPupSite } from './pup/seek.ts';
import { MISSION_STRINGS } from './strings.ts';
import { MISSION_VOICES } from './voices.ts';
import { MISSIONS } from './list.ts';
import type { MissionDeps, MissionDoor, MissionId, MissionRun } from './types.ts';
import { MISSION_CHESTS, missionChests } from './sites.ts';
import { leadsWorld, worldHears } from '../net/role.ts';
import { growPet, resetPet, petOffer, touchPet } from '../pets/petBrain.ts';
import { climbOffer, climbOn } from '../pets/creatureRide.ts';
import { installFriendFilm } from '../pets/friendFilm.ts';
import { callFromHome, homeOffer } from '../pets/homeCreatures.ts';
import { littleOffer, strokeLittle } from '../pets/littleOnes.ts';
import { comesToHand, patMate, patOffer } from '../pets/creaturePat.ts';
import { catOffer, forgetHens, installAnimals, strokeCat, swingAtHens } from '../pets/villageAnimals.ts';
import { tansySees } from '../pets/villageChild.ts';
import { familyOffer, forgetFamily, talkToFamily } from '../pets/villageFamily.ts';
import { missionRuns, rematches, setMissionRuns } from './live.ts';
import { makeRematches } from './rematch.ts';
import { makeSunstone } from './sunstone.ts';
import { makeMend } from './mend/mend.ts';
import { makeRing } from './mend/ring.ts';
import { makeCaves, registerOreheart } from './caves/caves.ts';
import { WORDS as caveWords } from './caves/words.ts';
import { makeSecrets } from './secrets/secrets.ts';
import { registerSworn } from './secrets/knight.ts';
import { WORDS as secretWords } from './secrets/words.ts';
import { STAR_VOICES, VOICES as secretVoices } from './secrets/voices.ts';
import { hasPower } from './powers.ts';
import { RoadAtTitle, RoadGate } from './lanterns/hud.tsx';
import { makeLawLantern } from './lanterns/lawLantern.ts';
import { LAW_STRINGS } from '../i18n/lawStrings.ts';
import { Journey, MissionCard, MissionObjective, SeaMapButton, ToldLine } from './hud.tsx';
import { overdue } from './shot.ts';
import { goalOf, story } from '../game/road.ts';
import { mended } from '../game/story.ts';
import { opening } from '../night/opening.ts';
import { makeVoicesNear } from './voicesNear.ts';
import { GiantBar } from './giant/bar.tsx';
import { MissionScene } from './scene.tsx';
import { RiftLine } from './rift/hud.tsx';
import { risen } from './rift/powers.ts';

/** How near a mission's ground the player is when it wakes, and how far when it rests, metres from its middle. */
const WAKE_M = 80;
/** The longest one stay in a mission keeps the day: past it, whoever lives there has their nights back. */
const HOLD_DAY_MS = 12 * 60 * 1000;
const REST_M = 105;
/** How far from its middle a mission has rooms that does not say who is in them. */
const ROOMS_M = 16;
const TICK_MS = 250;

/** Strangers' worlds (net/shared.ts LED_ACTS) and the lands under a law have the places and none of their stories: nothing there answers, so no line may send anybody to it. */
const awake = () => worldHears('missions') && story.told;

/** Build the runs and the door over `deps`; installMissions gives them the game, a test gives them its own. */
export function makeMissions(deps: MissionDeps<GameState>) {
  setMissionRuns(Object.fromEntries(MISSIONS.map((m) => [m.id, m.make(deps)])));
  const all = Object.values(missionRuns());
  const { getState, setState } = deps;
  let heldFrom: number | null = null; // since when the day has waited
  const sunstone = makeSunstone(deps, () => all);
  const again = makeRematches(deps, () => all);
  rematches.beaten = again.beaten;
  const mend = makeMend(deps, () => all), ring = makeRing(deps, mend), secrets = makeSecrets(deps), caves = makeCaves(deps), pale = makeLawLantern(deps);
  let told = getState().missions; // the records as they last were
  let goalWas = goalOf(getState());
  let sleeps = false, apart = false; // said so, once; and whether the player is in a place of its own

  const here = () => {
    const p = getState().playerPosition;
    if (!p) return null;
    const was = getState().missionHere;
    for (const run of all) if (run.claims?.()) return run.id;
    // A mission that has the player wherever they go (a ride home) says so with holds(): ground that is done, and the Rift's, takes them from it only in
    // its rooms, or where it has something to say.
    const holds = all.find((run) => run.holds?.());
    for (const run of all) {
      const c = run.middle(), wake = run.wake ?? WAKE_M, d = c ? Math.hypot(p.x - c.x, p.z - c.z) : Infinity;
      if (d >= (run.id === was ? wake + REST_M - WAKE_M : wake)) continue;
      if (holds && (run.aside || run.record?.().done) && !(run.inside ? run.inside(p) : d < ROOMS_M) && !run.goal?.()) continue;
      return run.id;
    }
    return holds?.id ?? null;
  };

  /** Whether the player has been told of a mission or walked into it. */
  const known = (run: MissionRun) => { const r = run.record?.(); return !!r && !!(r.heard || r.seen); };
  /** The mission the player is at. */
  const hereRun = () => { const id = getState().missionHere; return id ? missionRuns()[id] ?? null : null; };
  /** The missions, that one before the rest. */
  const hereFirst = () => { const run = hereRun(); return run ? [run, ...all] : all; };

  const door: MissionDoor = {
    waterFace: (x, y, z) => {
      for (const run of all) { const f = run.waterFace?.(x, y, z); if (f != null) return f; }
      return null;
    },
    dropsAt: (p) => all.some((run) => run.dropsAt?.(p)),
    struckBySpell(p, weight = 1) {
      // A mere touch, a mantle's or an idol's again and again, only wounds: it would turn a mirror for ever, and ring the bells out of order.
      if (story.away) return false;
      for (const run of all) if (weight >= 1 || run.id === 'giant') { const by = run.struckBySpell?.(p, weight); if (by) return by; }
      return false;
    },
    /** `turned`: the way the hero has turned, seen from behind. What is in the cross is struck, or else what the blade goes at. */
    swing(at, dir, heavy, wallAt, turned) {
      const strikes = (way: typeof dir) => !story.away && all.map((run) => run.swing?.(at, way, heavy)).some(Boolean);
      secrets.swing(at, turned ?? dir, heavy);
      swingAtHens(at, turned ?? dir);
      swingAtFolk(mobsQuery.entities, at, turned ?? dir, worldNow(), getState(), stance.engaged);
      tansySees();
      const landed = strikes(dir) || (!!turned && strikes(turned)) || pale.swing(at, turned ?? dir);
      return (heavy && hasPower('sunstone', getState()) && sunstone.flash(at, dir, wallAt)) || landed;
    },
    flashFx: sunstone.fx,
    clang: (mob, source) => { all.forEach((run) => run.clang?.(mob, source)); secrets.clang(mob, source); },
    ward: wardHere,
    fills: builtAt,
    apart: () => apart,
    /** The day waits for whoever is inside a mission: a first dusk comes four minutes into play, and the horde goes for the
     *  Hearth. Only while everyone is, never the night, and no longer than HOLD_DAY_MS at a time. */
    holdsDay() {
      const s = getState();
      const waits = !!s.missionHere && s.isDay !== false && players().every((p) => all.some((run) => {
        const r = run.record?.(), c = run.middle();
        return r?.seen && !r.done && c && (run.inside ? run.inside(p) : Math.hypot(p.x - c.x, p.z - c.z) < (run.wake ?? WAKE_M));
      }));
      if (!waits) { heldFrom = null; return false; }
      heldFrom ??= deps.now();
      return deps.now() - heldFrom < HOLD_DAY_MS;
    },
    aimsPast(at, dir, hit, blocks) {
      // A block the player set down is theirs to mine, whatever stands behind it.
      if (hit && (blocks?.get(hit.targetCoords) ?? 0) > 0) return false;
      return hitsMission(hit, blocks) || all.some((run) => run.bellAhead?.(at, dir));
    },
    softCells,
    /** Whether a block set down at a cell would not stay there (world/placeAtHit.ts). */
    sheds: (x, y, z) => { for (const run of all) { const why = run.sheds?.(x, y, z); if (why) return why === true ? 'tower-sheds' : why; } return null; },
    use: () => !awake() ? pale.use() || secrets.own.use() || touchPet() || strokeLittle() || strokeCat() || callFromHome() || talkToFamily() || climbOn() : all.some((run) => run.use?.()) || pale.use() || again.use() || secrets.use() || (ring.onWay() && ring.use()) || touchPet() || strokeLittle() || strokeCat() || callFromHome() || talkToFamily() || climbOn() || ring.use(),
    /** What `use` would do, in its order. At a call stone nothing: its words name the boss, and input/talk.ts says them. */
    offer: () => { if (!awake()) return pale.offer() ?? secrets.own.offer() ?? petOffer() ?? littleOffer() ?? catOffer() ?? homeOffer() ?? familyOffer() ?? climbOffer(); for (const run of all) { const line = run.offer?.(); if (line) return line; } if (getState().callStone) return null; return pale.offer() ?? secrets.offer() ?? (ring.onWay() ? ring.offer() : null) ?? petOffer() ?? littleOffer() ?? catOffer() ?? homeOffer() ?? familyOffer() ?? climbOffer() ?? ring.offer(); },
    pat: { offer: patOffer, use: patMate, comes: comesToHand },
    stones: again.stones,
    cast: (el, at, dir) => { if (!story.away) for (const run of all) run.cast?.(at, dir); secrets.cast(el, at, dir); },
    air: secrets.air, lift: secrets.lift, soft: secrets.soft, carry: (p) => pale.carry(p) ?? secrets.carry(p), leave: secrets.leave, slings: () => missionRuns().lanterns?.slings?.() ?? false,
    tell: (role, brief) => awake() && secrets.tales.talk(role, brief),
    tale: () => secrets.tales.leads() ?? secrets.rumours.leads(), untold: secrets.tales.untold, out: () => { const run = hereRun(); return run?.leaving?.() ? run.mark?.() ?? null : null; }, lantern: () => missionRuns().lanterns?.waits?.() ?? null,
    mend, ring, secrets, caves, pale,
    deck: (on) => (on === 'isle' ? secrets.isle.deck() : missionRuns().giant?.deck) ?? null,
    stepsAt: (x, z, feet) => ring.stepsAt(x, z) ?? secrets.stands.stepsAt(x, z) ?? mend.stepsAt(x, z) ?? missionRuns().giant?.stepsAt?.(x, z, feet) ?? missionRuns().lanterns?.stepsAt?.(x, z, feet) ?? null,
    catches: (key) => all.some((run) => run.catches?.(key)) || (secrets.stands.catches() && (risen(me()), true)),
    riseAt(fell) {
      for (const run of all) { const a = run.riseAt?.(fell); if (a) return a; }
      return null;
    },
    riseLate(fell) { for (const run of all) { const a = run.riseLate?.(fell); if (a) return a; } return null; },
    rose(fell) { for (const run of all) if (run.riseAt?.(fell)) { run.rose?.(fell); return; } },
    /** What the compass shows: the mission the player is at, or else the first in the story that has something to show.
     *  Nothing else calls while they are in the middle of one. */
    mark() {
      const here = hereRun(), r = here?.record?.();
      if (r?.seen && !r.done && (!here!.aside || here!.inside?.(me()))) return here!.mark?.() ?? null;
      for (const run of hereFirst()) { const m = known(run) ? run.mark?.() : null; if (m) return m; }
      return null;
    },
    /** The places finished missions have mended, for the map to show in gold (ui/RadialMinimap.tsx). */
    mended: () => all.filter((run) => run.record?.().done).map((run) => run.middle()).filter((at) => at !== null),
    nearing: (p, m) => all.filter((run) => { const c = run.middle(); return c && Math.hypot(p.x - c.x, p.z - c.z) < (run.wake ?? WAKE_M) + m; }).map((run) => run.id as MissionId),
    /** The mission the player's road is at (HUD.jsx ObjectiveTracker): the one they are in, or else the first in the story they
     *  have heard of and not done. `at` is null while it means the player to find their own way. */
    road() {
      for (const run of hereFirst()) {
        if (!run.aside && known(run) && !run.record?.().done) return { id: run.id as MissionId, at: run.mark?.() ?? null };
      }
      return null;
    },
  };

  /**
   * What an old save left where a mission now stands. A chest gives its things back: nobody could reach it. Once a world and
   * mission, by the save's record of what it has run: a chest dug into the mountain since is its owner's to find there. A
   * block that was built or dug where a wall is now is forgotten: the Delete Tool takes back what the record says the player
   * built, and it took the wall.
   */
  const clearGround = () => {
    if (!leadsWorld()) return; // a friend's world is cleared by its host
    const s = getState();
    const cell = (key: string) => key.split('_').map(Number) as [x: number, y: number, z: number];
    const ran = s._tombstone?.migrated ?? [];
    const due = MISSION_CHESTS.filter((name) => !ran.includes(name));
    if (due.length) {
      const chests = new Map(s.chests);
      for (const [key, chest] of s.chests ?? []) {
        const id = takenByMission(...cell(key));
        if (!id || !due.includes(missionChests(id))) continue;
        for (const [item, n] of Object.entries(chest?.inventory || {}) as [BagKey, number][]) s.addToInventory(item, n);
        chests.delete(key);
      }
      setState({ _tombstone: { ...s._tombstone, migrated: [...ran, ...due] }, ...(chests.size !== (s.chests?.size ?? 0) && { chests }) });
    }
    if (s.worldBlocks?.size) {
      const kept = new Map([...s.worldBlocks].filter(([key]) => wardHere(...cell(key)) !== 'stone'));
      if (kept.size !== s.worldBlocks.size) s.setWorldBlocks(kept);
    }
  };

  /** Whose ground the player is on, and so whose scene is up. */
  const look = () => {
    const id = here(), run = id ? missionRuns()[id] : null;
    apart = !!run && (run.apart?.() ?? (!!run.claims?.() || !!run.inside?.(me())));
    const was = getState().missionHere;
    if (id !== was) { if (was) missionRuns()[was]?.away?.(); setState({ missionHere: id }); if (id && id !== 'lanterns' && !awake() && !story.vigil && !sleeps) { sleeps = true; getState().addNotification?.('mission.sleeps', 'info'); } }
  };
  const tick = () => {
    look();
    if (!story.away) for (const run of all) run.tick(); // this page would be their leader, and they would begin, and pay
    again.tick();
    mend.tick();
    ring.tick();
    secrets.tick();
    pale.tick();
    caves.tick();
    opening.tick();
    overdue();
    // The fifth piece stands, or all six in a world whose giant was beaten early: the ring's light has found the one who broke it.
    const goal = goalOf(getState());
    if (goal !== goalWas) {
      if (goalWas && goal === 'dragon') setState({ missionCard: { id: 'story.dragon', over: 'road.pieces', vars: { n: mended(getState().missions) }, title: 'story.dragon', text: 'story.dragon.text', at: deps.now() } });
      goalWas = goal;
    }
  };
  return { door, look, tick, changed: () => { all.forEach((run) => run.changed?.()); again.changed(); mend.changed(told); ring.changed(told?.mend); secrets.changed(told); caves.changed(); told = getState().missions; }, reset: () => { forgetHens(); forgetFamily(); again.reset(); mend.reset(); ring.reset(); secrets.reset(); pale.reset(); caves.reset(); told = getState().missions; goalWas = null; resetPet(); sunstone.reset(); all.forEach((run) => run.reset?.()); clearGround(); } };
}

/** The one place that takes a search, found between frames before the missions ask for it. */
export const findSites = async () => { await seekPupSite(climateNoise()); homeCaves(climateNoise()); };

/** How near a statue the first of its secret is heard: the sleeper's breath, metres. */
const STATUE_M = 45;
/** How far off the nearest of what stands in the water is, past what is its own to be heard, metres. */
const inTheSea = () => { const p = me(), sky = GameMethods.mission?.secrets; return Math.min(...[sky?.listener.near(), sky?.grotto.near(), sky?.deeps.near()].map((s) => (s ? Math.hypot(p.x - s.x, p.z - s.z) : Infinity))) - 90; };
/** The missions' voices and the statues', each heard where it stands. */
const voicesByPlace = () => makeVoicesNear([
  ...MISSIONS.map(({ id, voices = {} }) => ({ voices, off: () => {
    const run = missionRuns()[id], c = run?.middle();
    return c ? Math.min(...players().map((p) => Math.hypot(p.x - c.x, p.z - c.z))) - (run?.wake ?? WAKE_M) : Infinity;
  } })),
  // What stands in the water (a bay's ice, a pearl's rock, a ship) speaks with the voices of both.
  { voices: STAR_VOICES, off: () => { const sky = GameMethods.mission?.secrets; return sky?.stars.near().length || sky?.bow.near().length || sky?.gyre.near().length || sky?.carp.near().length ? 0 : inTheSea(); } },
  { voices: secretVoices, off: () => { const p = me(); return Math.min(Math.min(Infinity, ...(GameMethods.mission?.secrets.near() ?? []).map((s) => Math.hypot(p.x - s.x, p.z - s.z))) - STATUE_M, inTheSea()); } },
]);

/** Install the missions; called once per page by missions/missionLoader.ts. */
export function installMissions() {
  const callVoices = voicesByPlace();
  void stockUp('homeShapes');
  void stockUp('farShapes');
  mergeStrings(MISSION_STRINGS);
  mergeStrings(LAW_STRINGS);
  registerVoices(MISSION_VOICES);
  installAnimals();
  installFriendFilm();
  registerSworn();
  registerOreheart();
  mergeStrings(secretWords);
  mergeStrings(caveWords);
  registerVoices(secretVoices);
  registerVoices(STAR_VOICES);
  for (const m of MISSIONS) {
    if (m.words) mergeStrings(m.words);
    if (m.voices) registerVoices(m.voices);
  }
  const store = useGameStore;
  const { door, look, tick, changed, reset } = makeMissions({
    getState: store.getState,
    setState: store.setState,
    methods: GameMethods,
    deny: notifyDenied,
    sites: sitesHere,
    mobs: () => mobsQuery.entities as Mob[],
    remove: retireMob,
    now: worldNow,
  });
  GameMethods.mission = door;
  GameMethods.hasPower = hasPower;
  store.setState({ missionViews: { Card: MissionCard, Told: ToldLine, Journey, Objective: MissionObjective, Scene: MissionScene, SeaMap: SeaMapButton, Rift: RiftLine, Gate: RoadGate, AtTitle: RoadAtTitle, Giant: GiantBar, open: (s) => awake() && !!(s.missionHere && missionRuns()[s.missionHere]?.goal?.()), leaving: (s) => awake() && !!(s.missionHere && missionRuns()[s.missionHere]?.leaving?.()) } });
  let loadedAt = store.getState().worldLoadedAt;
  reset();
  store.subscribe((s, prev) => {
    if (s.worldLoadedAt !== loadedAt) { loadedAt = s.worldLoadedAt; reset(); return; }
    if (s.missions !== prev.missions) { changed(); growPet(); }
  });
  on(EVENTS.mobKill, (_type, _at, source, entity) => {
    if (entity) for (const run of Object.values(missionRuns())) run.killed?.(entity);
    if (entity) { door.secrets.killed(entity); door.caves.killed(entity); }
    if (source === 'player' || source === 'ally') growPet(true);
  });
  setInterval(() => {
    if (!isWorldFrozenNow()) { tick(); callVoices(); }
    else if (store.getState().resumeSpawn) look(); // a load waits for the scene it is to stand in (player/place.ts), and the game for the load
  }, TICK_MS);
  registerTestHook('missions', missionRuns);
  return { chunk: 'crafty:missions-chunk' };
}
