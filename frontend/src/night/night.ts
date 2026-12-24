// night.ts — the root of the First Night's own chunk (W3-A task script, U1): the night's code that nothing needs before
// the world is built rides here, so it costs the boot chunk nothing. night/nightLoader.js fetches it once the world is
// built and calls installNight once. Named for the chunk it roots: a root called index.js names its chunk
// index-<hash>.js, which scripts/ci/bundle-budget.mjs cannot tell from the boot chunk.
import { NIGHT_STRINGS, mergeStrings } from './nightStrings.ts';
import { registerVoices } from '../audio/SoundManager.jsx';
import { NIGHT_VOICES, BLOOD_VOICES, installNightVoices } from './voices.ts';
import { on, EVENTS } from '../game/eventBus.ts';
import { startSiegeDirector } from './siegeRun.ts';
import { lordsOn } from './lords/on.ts';
import { installLords } from './lords/run.ts';
import { LORD_STRINGS } from './lords/words.ts';
import { LORD_VOICES } from './lords/voices.ts';
import { LordWorld } from './lords/views.tsx';
import { LordBar, TonightCard } from './lords/hud.tsx';
import { makeGroupPlacer } from './groupPlacement.ts';
import { runKindle } from './kindle.ts';
import { makeFirstFight } from './firstFight.ts';
import { makeGuestCoach } from './guestCoach.ts';
import { company } from '../net/company.ts';
import { deeds } from '../game/playerDeeds.ts';
import { isHostile } from '../combat/targeting.ts';
import { relightHearth, RELIT_NOTICE } from './hearthFlame.ts';
import { act, leadsWorld, net, onAct } from '../net/role.ts';
import { me, nearestPlayer, players, type Player } from '../net/players.ts';
import { HEARTH_BRAZIER, HEARTH_Y } from '../world/homeAnchor.ts';
import { show } from '../arms/armsWorld.ts';
import { getInput } from '../input/inputState.ts';
import { KINDLE_RANGE, unlitShrineNear } from '../input/talk.ts';
import { startDawnPayoff } from './dawnPayoff.ts';
import { startBloodPay } from './bloodPay.ts';
import { BloodTally } from './bloodViews.tsx';
import { CrateDropRender } from './spoilsViews.tsx';
import { spillCoins, dropCrate } from './spoils.ts';
import { installBloodSky } from '../render/bloodSky.ts';
import { fetchCrate } from '../render/CrateModel.tsx';
import { makeDungeonGuardians } from './dungeonGuardians.ts';
import { makeRoomPrize } from './roomPrize.ts';
import { pickRelic } from '../arms/relicPowers.ts';
import { roomCovered } from '../world/dungeonStamp.ts';
import { surfaceBlockAt } from '../world/climate.ts';
import { GameMethods } from '../GameMethods.ts';
import { makeShrineHold } from './shrineHoldRun.ts';
import { HoldRing, HoldBar } from './shrineHoldViews.tsx';
import { makeQuestSpine } from './questSpineRun.ts';
import { SpineCard } from './questSpineViews.tsx';
import { STORY_STRINGS } from './storyWords.ts';
import { opening } from './opening.ts';
import { worldNow, isWorldFrozenNow } from '../game/worldClock.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { cratesQuery, mobsQuery } from '../ecs/world.ts';
import type { Flat } from '../types/place.ts';
import { seaWholeHere } from '../sea/seaClear.ts';
import { Vector3 } from 'three';
import { simStream } from '../game/simRandom.ts';

const _look = new Vector3();
const _spark = new Vector3();

/** Install the night; called once per page by night/nightLoader.js. Returns the chunk's handle. */
export function installNight() {
  mergeStrings(NIGHT_STRINGS);
  mergeStrings(STORY_STRINGS);
  registerVoices(NIGHT_VOICES);
  const idle = globalThis.requestIdleCallback ?? ((fn) => setTimeout(fn, 1000));
  for (const [name, make] of Object.entries(BLOOD_VOICES)) idle(() => registerVoices({ [name]: make }));
  installNightVoices({
    on,
    play: (voice, at, distance, jitter) => useGameStore.getState().playSpatialSound?.(voice, at, 1, distance, jitter),
    listener: () => useGameStore.getState().gameCamera?.position ?? useGameStore.getState().playerPosition,
    mobs: () => mobsQuery.entities,
  });
  // Each night ends with a lord of the dark (night/lords).
  if (lordsOn) {
    mergeStrings(LORD_STRINGS);
    for (const [name, make] of Object.entries(LORD_VOICES)) idle(() => registerVoices({ [name]: make }));
  }
  startSiegeDirector({ lord: lordsOn ? installLords() : undefined });
  if (lordsOn) useGameStore.setState({ lordViews: { World: LordWorld, Bar: LordBar, Tonight: TonightCard } });
  // After the siege's own dawn handler, so the marchers it releases are free for the payoff's rout.
  startDawnPayoff({ store: useGameStore, mobs: () => mobsQuery.entities, later: (fn, ms) => setTimeout(fn, ms) });
  installBloodSky();
  startBloodPay({
    on,
    added: (cb) => mobsQuery.onEntityAdded.subscribe(cb),
    getState: useGameStore.getState,
    setState: useGameStore.setState,
    spill: spillCoins,
    dropCrate,
    crateComing: fetchCrate,
    play: (voice, at) => useGameStore.getState().playSpatialSound?.(voice, at, 1, 60, false),
  });
  useGameStore.setState({ bloodViews: { Tally: BloodTally, Crate: CrateDropRender } });
  // The world's mobs arrive in groups from here on: the spawner hands its anchors to this placer.
  useGameStore.setState({
    // One Hearth for everyone: whoever presses, its leader lights it (net/role.js act).
    kindleHearth: () => act('night.kindle'),
    relightHearth: () => act('night.relight'),
    ambientGroups: makeGroupPlacer({
      getState: useGameStore.getState,
      spawn: (...args) => useGameStore.getState().spawnMob?.(...args) ?? null,
      mobs: () => mobsQuery.entities,
      rng: simStream('groups'),
      dice: simStream('traits'),
    }),
  });
  // The cobblestone rooms' guardians, checked once a second; a paused or hit-stopped world holds them, like the siege.
  const atHearth = (by: Flat | null | undefined) => !by || Math.hypot(by.x - HEARTH_BRAZIER.x, by.z - HEARTH_BRAZIER.z) < KINDLE_RANGE * 3;
  const light = () => { if (runKindle({ store: useGameStore })) net.tell?.('notice.kindled', 'success'); };
  onAct('night.kindle', (_f, by) => { if (atHearth(by)) light(); });
  onAct('night.relight', (a, by) => { if (atHearth(by) && relightHearth(useGameStore)) net.tell?.(RELIT_NOTICE, 'success'); });
  // A new player's first fight, and the spark it lights the Hearth with.
  const first = makeFirstFight({
    getState: useGameStore.getState,
    playing: () => useGameStore.getState().gameStarted && getInput().active && !opening.holds(),
    now: worldNow,
    player: () => { const p = me(), d = useGameStore.getState().gameCamera?.getWorldDirection?.(_look) ?? _look.set(0, 0, -1); return { x: p.x, y: p.y, z: p.z, dx: d.x, dz: d.z }; },
    mobs: () => mobsQuery.entities,
    kindle: () => {
      const s = useGameStore.getState();
      light(); // the husk's own fire does it, however far off the player felled it
      const { x, z } = HEARTH_BRAZIER, y = HEARTH_Y + 1.4;
      show('quake', 1100, { x, y: HEARTH_Y + 0.15, z, r: 13, color: '#FFB050', seed: 0.4, told: true });
      s.triggerGPUSparks?.(new Vector3(x, y, z), '#FFB050', 90, 'fireball');
      s.playSpatialSound?.('ignite', [x, y, z], 0.7, 40);
      s.triggerCameraShake?.(1);
    },
    drop: (at) => dropCrate(at),
    crate: () => cratesQuery.first?.position ?? null,
    owe: (crate) => useGameStore.setState((s) => { const { first: _had, ...rest } = s.crates; return { crates: crate ? { ...rest, first: true } : rest }; }),
    reveal: ({ position: { x, y, z } }) => {
      const s = useGameStore.getState();
      show('quake', 1100, { x, y: y + 0.15, z, r: 7, color: '#7FBF5A', seed: 0.7, told: true });
      s.triggerCameraShake?.(1.4);
      s.playSpatialSound?.('roar', [x, y, z], 1, 60);
    },
    coach: (coach, at) => { const s = useGameStore.getState(); if (s.coach !== coach || s.coachAt !== at) useGameStore.setState({ coach, coachAt: at }); },
  });
  if (first.stage() !== 'done') {
    if (leadsWorld()) opening.due();
    setTimeout(fetchCrate, 8000); // the brute's is a minute away
    const offKill = on(EVENTS.mobKill, (_type, at, _source, entity) => { if (at && entity) first.fell(entity, at); });
    let quarter = 0;
    const timer = setInterval(() => {
      if (first.stage() === 'done') { clearInterval(timer); offKill?.(); return; }
      if (isWorldFrozenNow() || !leadsWorld()) return;
      const at = first.sparkAt();
      if (at) useGameStore.getState().triggerGPUSparks?.(_spark.set(...at), '#FFB050', 6, 'fireball');
      if ((quarter = (quarter + 1) % 5) === 0) first.tick();
    }, 50);
  }
  // The worker makes no room under the pirate sea, nor over a deep bed.
  const roomBuilt = (x: number, z: number) => !seaWholeHere(x, z) && roomCovered(x, z, (px, pz) => surfaceBlockAt(px, pz).surfaceY);
  const prize = makeRoomPrize({
    getState: useGameStore.getState,
    setState: useGameStore.setState,
    player: me,
    built: roomBuilt,
    spill: spillCoins,
    dropCrate: (at) => dropCrate(at),
    crateComing: fetchCrate,
    dropRelic: (item, at) => GameMethods.spawnLootDrop?.(item, 0, at),
    pickRelic,
  });
  if (company.firstGame && !leadsWorld()) {
    const lessons = makeGuestCoach({
      getState: useGameStore.getState,
      playing: () => useGameStore.getState().gameStarted && getInput().active,
      now: worldNow,
      deeds,
      foeWithin: (m) => { const p = me(); return mobsQuery.entities.some((e) => isHostile(e) && e.health > 0 && Math.hypot(e.position.x - p.x, e.position.z - p.z) < m && Math.abs(e.position.y - p.y) < 8); },
      coach: (coach) => useGameStore.setState({ coach, coachAt: null }),
    });
    const timer = setInterval(() => {
      if (lessons.done() || leadsWorld()) { lessons.stop(); clearInterval(timer); } else lessons.tick();
    }, 250);
  }
  // A room is guarded when anyone nears it: the watch looks from each player in turn.
  let looking: Player | null = null;
  const guardians = makeDungeonGuardians({
    player: () => looking,
    spawn: (...args) => useGameStore.getState().spawnMob?.(...args) ?? null,
    mobs: () => mobsQuery.entities,
    rng: simStream('guardians'),
    built: roomBuilt,
    runs: (id) => net.runs?.(id) ?? false,
    won: prize.won,
    win: prize.win,
  });
  on(EVENTS.mobKill, (_type, _at, _source, mob) => guardians.kill(mob));
  useGameStore.subscribe((s, was) => {
    if (s.worldLoadedAt !== was.worldLoadedAt) { guardians.reset(); prize.reset(); } else if (s.missions !== was.missions) prize.changed();
  });
  setInterval(() => {
    if (isWorldFrozenNow()) return;
    if (useGameStore.getState().gameStarted) prize.listen();
    if (!leadsWorld()) return;
    for (looking of players()) if (looking.alive) guardians.tick();
  }, 1000);
  // A hold at a frontier shrine (W3-B): Talk at an unlit one starts it (input/talk.js), stepped four times a second on
  // the world clock; its ring and bar mount through the boot chunk's slots.
  const hold = makeShrineHold({
    getState: useGameStore.getState,
    setState: useGameStore.setState,
    spawn: (...args) => useGameStore.getState().spawnMob?.(...args) ?? null,
    mobs: () => mobsQuery.entities,
    now: worldNow,
    holder: (x, z) => { const { player } = nearestPlayer(x, z); return player ? { x: player.x, z: player.z, alive: true } : { x, z, alive: false }; },
  });
  // The shrine is found again from where the player stands, never taken from their browser's word.
  onAct('night.holdShrine', (a, by) => {
    const at = by ?? me();
    const site = unlitShrineNear(at.x, at.z, useGameStore.getState().litShrines);
    if (site) hold.begin(site);
  });
  useGameStore.setState({ holdShrine: () => act('night.holdShrine'), holdViews: { Ring: HoldRing, Bar: HoldBar } });
  // Its fire takes, on the page of everyone who stands there. The lit ones that a load brings had no hold just before.
  useGameStore.subscribe((s, { shrineHold: held, litShrines }) => {
    if (s.litShrines === litShrines || !held || litShrines.includes(held.key) || !s.litShrines.includes(held.key)) return;
    const { x, z } = held, y = (held.y ?? me().y) + 2.4;
    s.triggerGPUSparks?.(new Vector3(x, y, z), '#FFB050', 90, 'fireball');
    s.playSpatialSound?.('ignite', [x, y, z], 0.6, 60);
  });
  setInterval(() => { if (!isWorldFrozenNow() && leadsWorld()) hold.tick(); }, 250);
  // The quest spine (W3-B): the Hearth's people tell the story; a Talk to a villager asks it first (input/talk.js), and
  // its card and objective mount through the boot chunk's slots.
  const spine = makeQuestSpine({ getState: useGameStore.getState, setState: useGameStore.setState, on, events: EVENTS, now: () => performance.now() });
  useGameStore.setState({ spineTalk: spine.talk, spineViews: { Card: SpineCard } });
  useGameStore.subscribe(spine.onStore);
  // The chunk's name, an inline literal only this chunk carries: scripts/ci/bundle-budget.mjs finds it here and nowhere
  // in the boot chunk.
  return { chunk: 'crafty:night-chunk' };
}
