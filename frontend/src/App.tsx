import { useShallow } from 'zustand/react/shallow';
import { loadTouchStrings } from './i18n/i18n.ts';
import React, { useState, useEffect, useLayoutEffect, useRef, Suspense } from 'react';
import { SoundProvider, useSounds, useGameSounds } from './audio/SoundManager.tsx';
import { HeroUpkeep } from './systems/SimpleExperienceSystem.tsx';
import { useGameStore } from './store/useGameStore.tsx';
import { selectHudState } from './store/hudState.ts';
import type { GameState } from './store/gameState.ts';
import { QuestKeeper } from './quests/useQuestSystem.ts';
import { useTreasureChests } from './drops/useTreasureChests.ts';
import { useBossSystem } from './dragon/encounter.ts';
import { useSurvivalMode } from './world/survivalSystem.ts';
import { useEmberAccrual } from './world/accrualHooks.ts';

import { useInputManager } from './input/InputManager.tsx';
import { setActive, getInput } from './input/inputState.ts';
import { isInputLive } from './input/inputLive.ts';
import { useActiveInput } from './input/useActiveInput.ts';
import TouchSlot from './ui/TouchSlot.tsx';
import { isTouchDevice } from './input/touchDevice.ts';
import { GameScene, HUD } from './ui/lazyScene.ts';
import { MenuSystem } from './ui/MenuSystem.tsx';
import { Recorded } from './night/recorded/RecordedView.tsx';
import { Waking } from './ui/title/Waking.tsx';
import { MotionProvider } from './ui/MotionProvider.tsx';
import { prefetchPanels } from './ui/panels/lazyPanels.ts';
import { lazySlot } from './utils/late.ts';
import { initSettingsPersistence } from './game/settingsPersist.ts';
import { ONBOARDING_TIPS } from './game/onboardingTips.ts';
import { readPrologueEligible } from './game/prologueFlags.ts';
import { ContextLossPanel } from './ui/ContextLossPanel.tsx';
import { SlotConflictPanel } from './ui/SlotConflictPanel.tsx';
import { askDevice } from './render/askDevice.ts';
import { installAutosave } from './game/autosave.ts';
import { saveWorldInPlay, leaveTabNote } from './game/worldBoot.ts';
import { sessionStore } from './game/worldSwitch.ts';
import { useDayNightClock } from './game/useDayNightClock.ts';
import { shouldOpenPauseOnUnlock } from './ui/panelState.ts';
import { onGlass, onHands } from './input/hands.ts';
import { tellOfSafari } from './ui/keepWorlds.ts';
import { requestGameLock } from './input/pointerLock.ts';
import { startPads } from './input/gamepad.ts';
import { leadsWorld } from './net/role.ts';

// The DEV debug overlay is a lazy import a production build drops.
const DebugOverlay = import.meta.env.DEV
  ? lazySlot(() => import('./ui/DebugOverlay.tsx').then((m) => ({ default: m.DebugOverlay })))
  : () => null;

const CoopLayer = lazySlot(() => import('./net/ui/CoopLayer.tsx').then((m) => ({ default: m.CoopLayer })));

loadTouchStrings(isTouchDevice());
onHands(() => { void loadTouchStrings(isTouchDevice()); });
startPads();

function App() {
  // Load the panel chunk once the page has settled (ui/panels/lazyPanels.ts), so the first panel a player opens is
  // normally already here. On idle, not at mount: boot is busy streaming the world.
  useEffect(() => {
    const ric = window.requestIdleCallback as typeof window.requestIdleCallback | undefined; // Safari has none
    const id = ric ? ric(prefetchPanels, { timeout: 8000 }) : setTimeout(prefetchPanels, 4000);
    return () => (ric ? window.cancelIdleCallback(id) : clearTimeout(id));
  }, []);
  return (
    <MotionProvider>
      <SoundProvider openAfterMs={900}>
        <GameApp />
        <HeroUpkeep />
      </SoundProvider>
    </MotionProvider>
  );
}

// A fresh profile starts at a cold Hearth. Read once, when the page loads, before the onboarding effect below writes its key;
// a save that holds hearthLit replaces this on its load.
const COLD_HEARTH_AT_BOOT = readPrologueEligible();
if (COLD_HEARTH_AT_BOOT) useGameStore.setState({ hearthLit: false });

/** How long after the land stands its picture may keep a player who pressed Start waiting (render/nodePostFx.tsx), ms. */
const LONGEST_WAIT_MS = 20_000;

function GameApp() {
  const withFriends = useGameStore((s) => s.withFriends);
  const gameState = useGameStore(useShallow(selectHudState));
  const { playBackgroundMusic, resumeAudio } = useSounds();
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
      // clicked there: the lock would begin their game.
      if (!state.gameStarted) return;
      requestGameLock(state);
    }, 100);
  }, [shown]);

  useEffect(() => {
    if (!gameState.isSpawnChunkLoaded || gameState.worldDrawn) return;
    const id = setTimeout(() => useGameStore.setState({ worldDrawn: true }), LONGEST_WAIT_MS);
    return () => clearTimeout(id);
  }, [gameState.isSpawnChunkLoaded, gameState.worldDrawn]);

  // What the game is about, told once to a new player. It begins with play, not with the world, which is built behind the
  // title: a player who read the menu first never saw it.
  // A guest's first world is their own, later: it is not taught in a friend's.
  useEffect(() => {
    if (!shown || !gameState.gameStarted || !leadsWorld()) return;
    try {
      if (localStorage.getItem('crafty_onboarded')) return;
      const say = (...line: Parameters<NonNullable<GameState['addNotification']>>) => useGameStore.getState().addNotification?.(...line);
      // A cold Hearth's profile is marked onboarded by its kindle (night/kindle.ts), so a reload before it still meets the cold
      // Hearth. What the game is about it is told by the opening film (night/opening.ts) and the first fight.
      if (COLD_HEARTH_AT_BOOT && useGameStore.getState().hearthLit === false) return;
      localStorage.setItem('crafty_onboarded', '1');
      setTimeout(() => say(ONBOARDING_TIPS[0].text, ONBOARDING_TIPS[0].type), 1600);
      setTimeout(() => say(ONBOARDING_TIPS[1].text, ONBOARDING_TIPS[1].type), 8600);
    } catch { /* localStorage blocked -> skip onboarding (non-fatal) */ }
  }, [shown, gameState.gameStarted]);

  useDayNightClock({ isWorldBuilt: shown, isAlive: gameState.isAlive });
  const treasureChests = useTreasureChests();
  useSurvivalMode(gameState.isDay);
  useEmberAccrual(); // day kills by the player's own hand fill the ember bar
  const bossSystem = useBossSystem(useGameStore((s) => s.level));

  const {
    showStats, setShowStats,
    showAchievements, setShowAchievements,
    showPowers, setShowPowers
  } = useInputManager(gameState.isAlive);

  const isPointerLocked = useActiveInput();

  // Escape is the pause key, and while the mouse is locked the browser keeps the key to itself: only the lock's end arrives. So
  // the pause menu opens on that, unless a panel, death or the title is why it ended.
  // A layout effect: after the paint, the overlay for a game that is neither locked nor paused would flash for a frame.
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

  // Hands that go back from the glass to the mouse in the middle of play need its lock to look around with (input/hands.ts).
  useEffect(() => onHands(() => { if (!onGlass() && getInput().active && !document.pointerLockElement) requestGameLock(useGameStore.getState()); }), []);

  // The quality tier this device opens on (render/deviceTier.ts).
  useEffect(() => { askDevice(); }, []);

  // The settings a player chose, from localStorage and back.
  useEffect(() => initSettingsPersistence(useGameStore), []);

  // A change to any field the save records schedules a save, and hiding the tab or closing it makes a pending one at once. As
  // the page goes it leaves the tab a note naming its world, so that a refresh continues it.
  useEffect(() => installAutosave(useGameStore, {
    save: () => { if (saveWorldInPlay(useGameStore.getState)) tellOfSafari(useGameStore.getState()); },
    onLeave: () => leaveTabNote(useGameStore.getState(), sessionStore()),
    delayMs: 5000,
  }), []);

  // The test bridge. The import sits inside a branch a production build drops, so the shipped bundle holds none of it.
  useEffect(() => {
    let live = true;
    if (import.meta.env.DEV) {
      import('./devtest/devBridge.ts').then(({ installDevBridge }) => {
        if (live) installDevBridge();
      });
    }
    return () => { live = false; };
  }, []);

  useEffect(() => {
    useGameStore.setState({ playAttackSounds: playSwing, playHitSound: playHit, playDefeatSound: playDefeat });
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
      resumeAudio();
      playBackgroundMusic();
    }
  }, [isPointerLocked, playBackgroundMusic, resumeAudio]);

  // A system set to less motion stills the shaking and the hitstop, until the player says otherwise in Settings.
  useEffect(() => {
    if (!window.matchMedia) return; // a test's page
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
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
      {/* The boss piece by piece: its object is new at every render, and the scene would be drawn anew for each. */}
      <Suspense fallback={null}>
        <GameScene
          isWorldBuilt={isWorldBuilt}
          bossActive={bossSystem.bossActive}
          bossPositionRef={bossSystem.bossPositionRef}
          bossPhase={bossSystem.bossPhase}
          bossTier={bossSystem.bossTier}
          showStats={showStats}
        />
      </Suspense>

      {/* Lost graphics get a way back: save, reload into the same world. */}
      <ContextLossPanel />

      {/* Another tab saved this world: this tab stops saving, and offers the reload. */}
      <SlotConflictPanel />

      {/* Play was pressed before the world was built: the title's painting stays until it is. */}
      {!shown && gameState.gameStarted && <Waking />}
      <Recorded />

      <Suspense fallback={null}><HUD
        isPointerLocked={isPointerLocked}
        isWorldBuilt={shown}
        gameState={gameState}
        treasureChests={treasureChests}
        bossSystem={bossSystem}
      /></Suspense>

      {/* The two panels App itself holds: a held button is let go when one opens. */}
      <TouchSlot powersOpen={showPowers} otherPanelOpen={showAchievements} />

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
      />

      {/* After the menus: they say whether the title is up, and a notice waits behind it. */}
      <QuestKeeper />

      {withFriends && <CoopLayer />}

      {import.meta.env.DEV && <DebugOverlay isWorldBuilt={isWorldBuilt} />}

    </div>
  );
}

export default App;
