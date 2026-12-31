// night.ts: the root of the night's own chunk, for what nothing needs before the world is built (nightLoader.ts fetches it). Not called
// index: scripts/ci/bundle-budget.mjs could not tell its chunk from the boot's.
import type { Rarity } from '../game/weapons.ts';
import { NIGHT_STRINGS, mergeStrings } from './nightStrings.ts';
import { registerVoices } from '../audio/SoundManager.jsx';
import { NIGHT_VOICES, BLOOD_VOICES, installNightVoices } from './voices.ts';
import { emit, on, EVENTS } from '../game/eventBus.ts';
import { startSiegeDirector } from './siegeRun.ts';
import { lordsOn } from './lords/on.ts';
import { installLords, lastAt } from './lords/run.ts';
import { DEEP_STRINGS } from './deepWords.ts';
import { watchDeep } from './deep.ts';
import { LORD_STRINGS } from './lords/words.ts';
import { LORD_VOICES } from './lords/voices.ts';
import { LordWorld } from './lords/views.tsx';
import { t } from '../i18n/i18n.ts';
import { watchNights } from './lastNight.ts';
import { watchFilm } from './film/nightFilm.ts';
import { SendNight } from './SendNight.tsx';
import { AtTitle, called, LordBar, TonightCard } from './lords/hud.tsx';
import { makeGroupPlacer } from './groupPlacement.ts';
import { runKindle } from './kindle.ts';
import { makeFirstFight, PACK } from './firstFight.ts';
import { makeGuestCoach } from './guestCoach.ts';
import { company } from '../net/company.ts';
import { filmAsked } from '../net/invited.ts';
import { deeds } from '../game/playerDeeds.ts';
import { isHostile } from '../combat/targeting.ts';
import { relightHearth } from './hearthFlame.ts';
import { makeBringLight } from './bringLight.ts';
import { watchFire } from './fireWatch.ts';
import { darkHour, lightFor, wantsLight } from '../game/fireOut.ts';
import { playNow } from '../game/clock.ts';
import { act, leadsWorld, net, onAct } from '../net/role.ts';
import { tellsWay } from '../net/ways.ts';
import { me, nearestPlayer, players, type Player } from '../net/players.ts';
import { HEARTH_BRAZIER, HEARTH_Y } from '../world/homeAnchor.ts';
import { show } from '../arms/armsWorld.ts';
import { getInput } from '../input/inputState.ts';
import { KINDLE_RANGE, unlitShrineNear } from '../input/talk.ts';
import { startDawnPayoff } from './dawnPayoff.ts';
import { startBloodPay } from './bloodPay.ts';
import { BloodTally } from './bloodViews.tsx';
import { CrateDropRender } from './spoilsViews.tsx';
import { spillCoins, dropCrate, layOut } from './spoils.ts';
import { crateNear, friendCrate, strikeCrates } from './crateBreak.ts';
import { installBloodSky } from '../render/bloodSky.ts';
import { loadCharacterModel, MOB_MODEL_URLS } from '../render/characterModels.ts';
import { fetchCrate } from '../render/CrateModel.tsx';
import { firstBlow } from '../store/firstBlow.ts';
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
import type { CrateMade } from '../ecs/entity.ts';
import type { Flat, Triple } from '../types/place.ts';
import { seaWholeHere } from '../sea/seaClear.ts';
import { Vector3 } from 'three';
import { simStream } from '../game/simRandom.ts';
import { surely } from '../utils/late.ts';

const _look = new Vector3();
const _spark = new Vector3();

/** Called once a page, by nightLoader.ts. */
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
    mergeStrings(DEEP_STRINGS);
    for (const [name, make] of Object.entries(LORD_VOICES)) idle(() => registerVoices({ [name]: make }));
  }
  startSiegeDirector({ lord: lordsOn ? installLords() : undefined });
  // Where friends hold the night round one fire, its own part comes too (vigil/run.ts).
  let held = false;
  const holds = ({ vigil }: { vigil: object | null }) => { if (vigil && !held) { held = true; void surely(() => import('../vigil/run.ts').then(({ installVigil }) => { installVigil(); }))(); } };
  holds(useGameStore.getState());
  useGameStore.subscribe(holds);
  if (lordsOn) watchDeep(useGameStore, { fellAt: () => lastAt });
  if (lordsOn) useGameStore.setState({ lordViews: { World: LordWorld, Bar: LordBar, Tonight: TonightCard, AtTitle, called, Send: SendNight } });
  if (lordsOn) { watchNights(); watchFilm(t, filmAsked); }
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
    crateComing: () => { void fetchCrate('lord'); },
    play: (voice, at) => useGameStore.getState().playSpatialSound?.(voice, at, 1, 60, false),
  });
  useGameStore.setState({ bloodViews: { Tally: BloodTally, Crate: CrateDropRender } });
  Object.assign(GameMethods, { strikeCrates, crateNear, friendCrate, layCrates: layOut, dropCrate: (at: Triple, wait?: number, made?: CrateMade, how: { away?: Flat; least?: Rarity } = {}) => dropCrate(at, how.away ?? null, wait, made, how.least), nextRelic: (roll: number) => pickRelic(useGameStore.getState(), roll) });
  // The world's mobs arrive in groups from here on: the spawner hands its anchors to this placer.
  useGameStore.setState({
    // One Hearth for everyone: whoever presses, its leader lights it (net/role.ts act).
    kindleHearth: () => act('night.kindle'),
    relightHearth: () => { const s = useGameStore.getState(); if (darkHour(s)) s.addNotification?.('fire.dead', 'warning'); else act('night.relight'); },
    takeLight: () => bring.take(),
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
  onAct('night.relight', (a, by) => {
    const s = useGameStore.getState(), told = atHearth(by) && !darkHour(s) ? relightHearth(useGameStore, wantsLight(s) && !!lightFor(s.litShrines, HEARTH_BRAZIER)) : null;
    if (told) net.tell?.(told, 'success');
  });
  // A shrine's light, carried home to it.
  const bring = makeBringLight({
    store: useGameStore, me, mobs: () => mobsQuery.entities, hostile: isHostile, now: worldNow,
    ask: () => act('night.bringLight'),
    hurt: (e, n) => { GameMethods.damageMob?.(e.id, n, 'fireball', 'ally'); },
    done: () => emit(EVENTS.lightHome),
  });
  onAct('night.bringLight', (_a, by) => { bring.give(by ?? me()); });
  on(EVENTS.lightHome, () => bring.home());
  tellsWay('light', () => (useGameStore.getState().lightCarried ? [1] : null));
  watchFire({ ...useGameStore, on, me, leads: leadsWorld, playNow, show });
  setInterval(() => { if (!isWorldFrozenNow()) bring.tick(); }, 250);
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
      s.triggerCameraShake(1);
    },
    drop: (at) => dropCrate(at, null, 0, 'oak'),
    crate: () => cratesQuery.entities.find((c) => c.of === undefined)?.position ?? null, // not a friend's
    waits: () => !!crateNear() && !crateNear(true),
    owe: (crate) => useGameStore.setState((s) => { const { first: _had, ...rest } = s.crates; return { crates: crate ? { ...rest, first: true } : rest }; }),
    reveal: ({ position: { x, y, z } }) => {
      const s = useGameStore.getState();
      show('quake', 1100, { x, y: y + 0.15, z, r: 7, color: '#7FBF5A', seed: 0.7, told: true });
      s.triggerCameraShake(1.4);
      s.playSpatialSound?.('roar', [x, y, z], 1, 60);
    },
    coach: (coach, at) => { const s = useGameStore.getState(); if (s.coach !== coach || s.coachAt !== at) useGameStore.setState({ coach, coachAt: at }); },
  });
  if (first.stage() !== 'done') {
    if (leadsWorld()) opening.due();
    // The pack comes over the ridge some seconds after the blow that lights the fire, and the brute's crate at the end of the fight.
    void firstBlow().then(() => { for (const kind of new Set(PACK)) void loadCharacterModel(MOB_MODEL_URLS[kind]!); fetchCrate(); });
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
    dropCrate: (at) => dropCrate(at, null, 0, 'oak'),
    crateComing: () => { void fetchCrate(); },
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
  // A hold at a frontier shrine: Talk at an unlit one starts it (input/talk.ts), stepped four times a second on the world clock.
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
    const site = unlitShrineNear(at, useGameStore.getState().litShrines);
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
  // The story's first beats: a Talk to a villager asks it first (input/talk.ts).
  const spine = makeQuestSpine({ getState: useGameStore.getState, setState: useGameStore.setState, on, events: EVENTS, now: () => performance.now() });
  useGameStore.setState({ spineTalk: spine.talk, spineViews: { Card: SpineCard } });
  useGameStore.subscribe(spine.onStore);
  return { chunk: 'crafty:night-chunk' };
}
