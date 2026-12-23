import { useShallow } from 'zustand/react/shallow';
import { loadTouchStrings } from './i18n/i18n.ts';
import React, { useState, useEffect, useLayoutEffect, useRef, Suspense } from 'react';
import './App.css';
import { SoundProvider, useSounds, useGameSounds } from './SoundManager.tsx';
import { useSimpleExperience } from './SimpleExperienceSystem.tsx';
import { GameSystemsProvider, useGameSystems } from './GameSystems.tsx';
import { useGameStore } from './store/useGameStore.tsx';
import { selectHudState } from './store/hudState.ts';
import type { GameState } from './store/gameState.ts';
import { isCaptureMode } from './devtest/captureMode.ts';
import { useQuestSystem, useTreasureChests } from './QuestSystem.tsx';
import { useBossSystem } from './world/bossSystem.ts';
import { useSurvivalMode } from './world/survivalSystem.ts';
import { useEmberAccrual } from './world/accrualHooks.ts';

import { useInputManager } from './InputManager.tsx';
import { setActive, getInput } from './input/inputState.ts';
import { isInputLive } from './input/inputLive.ts';
import { useActiveInput } from './input/useActiveInput.ts';
import TouchSlot from './ui/TouchSlot.tsx';
import { isTouchDevice } from './input/touchDevice.ts';
import { GameScene, HUD } from './ui/lazyScene.ts';
import { MenuSystem } from './MenuSystem.tsx';
import { Waking } from './ui/title/Waking.tsx';
import { MotionProvider } from './ui/MotionProvider.tsx';
import { prefetchPanels } from './ui/panels/lazyPanels.ts';
import { lazySlot } from './utils/late.ts';
import { initSettingsPersistence } from './game/settingsPersist.ts';
import { ONBOARDING_TIPS } from './game/onboardingTips.ts';
import { readPrologueEligible } from './game/prologueFlags.ts';
import { loadNight } from './night/nightLoader.ts';
import { ContextLossPanel } from './ui/ContextLossPanel.tsx';
import { SlotConflictPanel } from './ui/SlotConflictPanel.tsx';
import { askDevice } from './render/askDevice.ts';
import { installAutosave } from './game/autosave.ts';
import { saveWorldInPlay, leaveTabNote } from './game/worldBoot.ts';
import { sessionStore } from './game/worldSwitch.ts';
import { useDayNightClock } from './game/useDayNightClock.ts';
import { shouldOpenPauseOnUnlock } from './ui/panelState.ts';
import { requestGameLock } from './input/pointerLock.ts';
import { startPads } from './input/gamepad.ts';
import { leadsWorld } from './net/role.ts';

// The DEV debug overlay is a lazy import a production build drops: a static one kept its module-load WebGL probe in production, which built and
// lost a throwaway context on every boot (DECISIONS 2026-11-01 (W3-A PR C) item 480).
const DebugOverlay = import.meta.env.DEV
  ? lazySlot(() => import('./ui/DebugOverlay.tsx').then((m) => ({ default: m.DebugOverlay })))
  : () => null;

const CoopLayer = lazySlot(() => import('./net/ui/CoopLayer.tsx').then((m) => ({ default: m.CoopLayer })));

loadTouchStrings(isTouchDevice());
startPads();

function App() {
  // Load the panel chunk once the page has settled (ui/panels/lazyPanels.js), so the first panel a player opens is
  // normally already here. On idle, not at mount: boot is busy streaming the world.
  useEffect(() => {
    const ric = window.requestIdleCallback as typeof window.requestIdleCallback | undefined; // Safari has none
    const id = ric ? ric(prefetchPanels, { timeout: 8000 }) : setTimeout(prefetchPanels, 4000);
    return () => (ric ? window.cancelIdleCallback(id) : clearTimeout(id));
  }, []);
  return (
    <MotionProvider>
      <SoundProvider openAfterMs={900}>
        <GameAppWrapper />
      </SoundProvider>
    </MotionProvider>
  );
}

function GameAppWrapper() {
  const experienceSystem = useSimpleExperience();
  return (
    <GameSystemsProvider>
      <GameApp experienceSystem={experienceSystem} />
    </GameSystemsProvider>
  );
}

// A fresh profile starts at a cold Hearth (W3-A D2). Read once, when the page loads, before the onboarding effect below
// writes the legacy key at world build; a save that holds hearthLit replaces this on its load.
const COLD_HEARTH_AT_BOOT = readPrologueEligible();
if (COLD_HEARTH_AT_BOOT) useGameStore.setState({ hearthLit: false });

/** How long after the land stands its picture may keep a player who pressed Start waiting (render/nodePostFx.tsx), ms. */
const LONGEST_WAIT_MS = 20_000;

function GameApp({ experienceSystem }: { experienceSystem: ReturnType<typeof useSimpleExperience> }) {
  const withFriends = useGameStore((s) => s.withFriends);
  const gameState = useGameStore(useShallow(selectHudState));
  // Capture-only HUD suppression (character-studio shots). Default false in gameplay.
  const hudHidden = useGameStore(s => s.hudHidden);
  const { musicEnabled, playBackgroundMusic, resumeAudio } = useSounds();
  const { playSwing, playHit, playDefeat } = useGameSounds();

  const [isWorldBuilt, setIsWorldBuilt] = useState(false);

  useEffect(() => { if (gameState.isSpawnChunkLoaded) setIsWorldBuilt(true); }, [gameState.isSpawnChunkLoaded]);
  // The land carries the player, and what it shows is on the card.
  const shown = isWorldBuilt && gameState.worldDrawn, asked = useRef(false);
  useEffect(() => {
    if (!shown || asked.current) return;
    asked.current = true;
    setTimeout(() => {
      const state = useGameStore.getState();
      // For a player who pressed Start while the world was waking. One still on the title keeps it, whatever they last
      // clicked there: the lock would begin their game. Capture drives its own start.
      if (state.isCaptureMode || !state.gameStarted) return;
      requestGameLock(state);
    }, 100);
  }, [shown]);

  useEffect(() => {
    if (!gameState.isSpawnChunkLoaded || gameState.worldDrawn) return;
    const id = setTimeout(() => useGameStore.setState({ worldDrawn: true }), LONGEST_WAIT_MS);
    return () => clearTimeout(id);
  }, [gameState.isSpawnChunkLoaded, gameState.worldDrawn]);

  // First-session onboarding (broad-audience legibility): the title screen teaches the KEYS; this
  // teaches the GOAL LOOP in-world, ONCE (localStorage flag) — a brand-new player otherwise spawns
  // with no sense of the day-build / night-survive objective. It begins with play, not with the world, which is built
  // behind the title: a player who read the menu first never saw it. Capture-SUPPRESSED (no toast in the gated frames).
  // A guest's first world is their own, later: it is not taught in a friend's.
  useEffect(() => {
    if (!shown || !gameState.gameStarted || useGameStore.getState().isCaptureMode || !leadsWorld()) return;
    try {
      if (localStorage.getItem('crafty_onboarded')) return;
      const say = (...line: Parameters<NonNullable<GameState['addNotification']>>) => useGameStore.getState().addNotification?.(...line);
      // A cold Hearth's profile is marked onboarded by its kindle (night/kindle.js), so a reload before it still
      // meets the cold Hearth; Old Pike's first line sends the player to it, and the compass marks it.
      if (COLD_HEARTH_AT_BOOT && useGameStore.getState().hearthLit === false) {
        // Pike's line is the night chunk's (night/nightStrings.js): it waits for the chunk, which loadNight fetches
        // again if the world-build fetch failed. The campaign's goal is said once the first fight is over (night/firstFight.js).
        setTimeout(() => { loadNight().then(() => say('notice.lightHearth', 'quest')).catch(() => {}); }, 1600);
        return;
      }
      localStorage.setItem('crafty_onboarded', '1');
      // S10: the CAMPAIGN goal after the loop, so a new player knows the point. The compass already shows the SHRINE +
      // BLIGHT HEART markers it names.
      setTimeout(() => say(ONBOARDING_TIPS[0].text, ONBOARDING_TIPS[0].type), 1600);
      setTimeout(() => say(ONBOARDING_TIPS[1].text, ONBOARDING_TIPS[1].type), 8600);
    } catch { /* localStorage blocked -> skip onboarding (non-fatal) */ }
  }, [shown, gameState.gameStarted]);

  const gameSystems = useGameSystems();
  // Day/night CLOCK ticker (M3a): advances gameTime over real time so the cycle
  // runs. Coarse 1s setInterval (Game-Loop Isolation -- NOT useFrame); pauses in
  // menus / at click-to-play / on death / during visual capture.
  useDayNightClock({ isWorldBuilt: shown, isAlive: gameSystems?.isAlive });
  const questSystem = useQuestSystem();
  const treasureChests = useTreasureChests();
  useSurvivalMode(gameState.isDay);
  useEmberAccrual(); // day kills by the player's own hand fill the ember bar
  const bossSystem = useBossSystem(experienceSystem.playerLevel);

  const {
    showStats, setShowStats,
    showAchievements, setShowAchievements,
    showPowers, setShowPowers
  } = useInputManager(gameSystems);

  // Reactive projection of inputState.active (the single pointer-lock/active SoT).
  // active changes only on a rare pointer-lock enter/exit gesture (NOT per-frame),
  // so this useSyncExternalStore subscription is SAFE under Game-Loop Isolation.
  const isPointerLocked = useActiveInput();

  // KEVIN-FIX C5: ESC = PAUSE. While locked the browser CONSUMES the Escape keydown (only
  // the lock-change event arrives), so the old keydown-driven settings branch was
  // unreachable in the very state it targeted — ESC dumped players on the title menu
  // instead. The pause menu now opens on the active true->false TRANSITION, here in App
  // where ALL panel flags are visible: a panel-open unlock is
  // suppressed (the flag is set before the lock exits), death is suppressed (the
  // DeathScreen owns it), pre-game is suppressed (gameStarted).
  // The decision is panelState.js shouldOpenPauseOnUnlock, over the SINGLE canonical panel set — it replaced a
  // 4th hand-kept list (that was missing showCredits); the click-to-play overlay + title menu + key handlers all
  // gate on the same set. Show Stats is not in it (2026-10-27): with F3 on, an ESC opened no pause panel at all.
  // useLayoutEffect, NOT useEffect: between the unlock and this opening the pause panel there is one
  // committed render where the game has started, nothing is locked and no panel is open — which is
  // exactly the state the resume overlay is derived from, so with a post-paint effect the overlay
  // FLASHES for a frame before the pause menu replaces it. A layout effect runs before the browser
  // paints, so that intermediate state is never visible. (Same class as the C5 title-menu flash.)
  const prevLockedRef = useRef(false);
  useLayoutEffect(() => {
    const was = prevLockedRef.current;
    prevLockedRef.current = isPointerLocked;
    if (was && !isPointerLocked) {
      const s = useGameStore.getState();
      if (shouldOpenPauseOnUnlock({ ...s, showPowers, showAchievements, isTouch: isTouchDevice() })) {
        s.setShowSettings(true);
      }
    }
  }, [isPointerLocked, showPowers, showAchievements]);

  // The quality tier this device opens on (render/deviceTier.ts).
  useEffect(() => { askDevice(); }, []);

  // M6 settings-persistence: hydrate audio/feedback/look prefs from localStorage + persist on change.
  // ITS OWN EFFECT, and that is the fix. This call used to be the last statement of the DEV-only
  // test-bridge effect, behind `if (!import.meta.env.DEV) return;` — so in the build Vercel actually
  // ships, settings never hydrated and never persisted. Invisible everywhere the repo looks: the dev
  // server, the capture harness and the e2e suite all run with DEV true, where it works fine.
  // Returning the unsubscribe so React uses it as cleanup; it was previously discarded, leaking the
  // store subscription on unmount. Capture-guarded inside settingsPersist, so the visual harness still
  // never touches localStorage.
  useEffect(() => initSettingsPersistence(useGameStore, isCaptureMode), []);

  // Local-first autosave (game/autosave.js): a change to any field the save records schedules one, and hiding the tab or
  // closing it saves a pending one at once. It saves only a world in play (game/worldBoot.js saveWorldInPlay). As the
  // page goes it leaves the tab a note naming its world, so a refresh continues it (game/worldBoot.js leaveTabNote).

  useEffect(() => installAutosave(useGameStore, {
    save: () => saveWorldInPlay(useGameStore.getState),
    onLeave: () => leaveTabNote(useGameStore.getState(), sessionStore()),
    delayMs: 5000,
  }), []);

  // The DEV test bridge (devtest/devBridge.js). The import sits inside a branch a production build drops, so the
  // shipped bundle holds no hook and no chunk for it.
  useEffect(() => {
    let live = true;
    if (import.meta.env.DEV) {
      import('./devtest/devBridge.ts').then(({ installDevBridge }) => {
        if (live) installDevBridge();
      });
    }
    return () => { live = false; };
  }, []);

  // Swallow the benign ResizeObserver loop errors some browsers emit (a harmless warning, not a real
  // error) so they don't spam the console or trip an error overlay.
  useEffect(() => {
    const handleResizeError = (e: ErrorEvent) => {
      if (e.message === 'ResizeObserver loop limit exceeded' ||
        e.message === 'ResizeObserver loop completed with undelivered notifications.') {
        e.stopImmediatePropagation();
      }
    };
    window.addEventListener('error', handleResizeError);
    return () => window.removeEventListener('error', handleResizeError);
  }, []);

  useEffect(() => {
    useGameStore.setState({ playAttackSounds: playSwing });
    useGameStore.setState({ playHitSound: playHit });
    useGameStore.setState({ playDefeatSound: playDefeat });
  }, [playSwing, playHit, playDefeat]);

  useEffect(() => {
    // Windows raises the menu at the button's release: a right click has by then opened its chest and given the pointer
    // back, and the menu came up over the panel. Whether it was the game's click is known at the press.
    let pressedInPlay = false;
    const handleMouseDown = (e: MouseEvent) => {
      if (e.button === 2) pressedInPlay = isInputLive(useGameStore.getState(), getInput().active);
    };
    const handleContextMenu = (e: MouseEvent) => {
      if (pressedInPlay || getInput().active) e.preventDefault();
      pressedInPlay = false;
    };
    document.addEventListener('mousedown', handleMouseDown, true);
    document.addEventListener('contextmenu', handleContextMenu);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown, true);
      document.removeEventListener('contextmenu', handleContextMenu);
    };
  }, []);

  useEffect(() => {
    if (isPointerLocked) {
      // Resume the audio ctx on the entry gesture regardless of music -> SFX work even with music off
      // (the music-start path resumes too but early-returns when music is disabled). Idempotent.
      resumeAudio();
      if (musicEnabled) playBackgroundMusic();
    }
  }, [isPointerLocked, musicEnabled, playBackgroundMusic, resumeAudio]);

  // M3 #3: respect the OS prefers-reduced-motion preference -> drive the feedback-intensity dial to 0
  // (kills screenshake + hitstop juice). Applies the OS default on mount + re-applies on change; the
  // Settings slider/toggle remain the manual override between change events. No-op in capture.
  useEffect(() => {
    if (isCaptureMode() || typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    // applyReducedMotion, NOT setJuiceIntensity(motionIntensity(matches, 1)). The literal 1 is what
    // overwrote a player's chosen 40% with 100% on every OS reduced-motion OFF transition, persisted --
    // and reading the live dial back in instead would have latched at 0 forever, because the ON
    // transition had already destroyed it. The store keeps the CHOICE in its own field now.
    const apply = () => useGameStore.getState().applyReducedMotion(mq.matches);
    // On mount only when the OS asks for it and the player has not said otherwise in Settings (restored above).
    if (mq.matches && useGameStore.getState().reducedMotionChoice === null) apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);

  return (
    <div data-app
      // Its four edges are the page's: 100vh in a phone's browser is the page without its bars, and the bottom would lie under them.
      className="fixed inset-0 bg-panel-inset overflow-hidden"
    >
      {/* gameState / showAchievements / showPowers were passed here and DELETED 2026-08-11:
          GameScene's signature destructures exactly isWorldBuilt, the boss PRIMITIVES and showStats (the
          bossSystem object itself went 2026-09-23: a new object every render defeated GameScene's memo), has no rest
          element and no spread onto a child, and no identifier in the file reads the other three. Nothing
          broke -- the cost was the implication that the 3D scene reacts to an open panel, which it does
          not, and which is precisely the kind of thing a reader takes on trust from a prop list. */}
      <Suspense fallback={null}>
        <GameScene
          isWorldBuilt={isWorldBuilt}
          bossActive={bossSystem.bossActive}
          bossPositionRef={bossSystem.bossPositionRef}
          bossPhase={bossSystem.bossPhase}
          bossHealth={bossSystem.bossHealth}
          bossTier={bossSystem.bossTier}
          showStats={showStats}
        />
      </Suspense>

      {/* A lost WebGL context gets a way back: save, reload into the same world (ui/ContextLossPanel.jsx). */}
      <ContextLossPanel />

      {/* Another tab saved this world: this tab stops saving, and offers the reload (ui/SlotConflictPanel.jsx). */}
      <SlotConflictPanel />

      {/* Play was pressed before the world was built: the title's painting stays until it is (ui/title/Waking.jsx). */}
      {!shown && gameState.gameStarted && <Waking />}

      {!hudHidden && (
        <Suspense fallback={null}><HUD
          isPointerLocked={isPointerLocked}
          isWorldBuilt={shown}
          gameState={gameState}
          gameSystems={gameSystems}
          experienceSystem={experienceSystem}
          questSystem={questSystem}
          treasureChests={treasureChests}
          bossSystem={bossSystem}
        /></Suspense>
      )}

      {/* The two panels App itself holds: a held button is let go when one opens. */}
      <TouchSlot powersOpen={showPowers} otherPanelOpen={showAchievements} />

      {/* MenuSystem's setIsPointerLocked prop is wired to setActive — the OPTIMISTIC
          active writer, used by the touch entry path (the prop NAME is kept to avoid
          churn in that component). player/keys.ts's pointerlock listener is the
          AUTHORITATIVE active writer (the single source of truth). */}
      <MenuSystem
        gameState={gameState}
        showAchievements={showAchievements}
        setShowAchievements={setShowAchievements}
        showPowers={showPowers}
        setShowPowers={setShowPowers}
        isPointerLocked={isPointerLocked}
        setIsPointerLocked={setActive}
        showStats={showStats}
        setShowStats={setShowStats}
        questSystem={questSystem}
      />

      {withFriends && !hudHidden && <CoopLayer />}

      {import.meta.env.DEV && !hudHidden && <DebugOverlay isWorldBuilt={isWorldBuilt} />}

    </div>
  );
}

export default App;
