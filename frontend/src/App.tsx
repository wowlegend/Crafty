import { loadTouchStrings } from './i18n/i18n.ts';
import React, { useState, useEffect, useLayoutEffect, useRef, Suspense } from 'react';
import { SoundProvider, useSounds, useGameSounds } from './audio/SoundManager.tsx';
import { HeroUpkeep } from './systems/SimpleExperienceSystem.tsx';
import { useGameStore } from './store/useGameStore.tsx';
import type { GameState } from './store/gameState.ts';
import { QuestKeeper } from './quests/useQuestSystem.ts';
import { useTreasureChests } from './drops/useTreasureChests.ts';
import { useBossSystem } from './dragon/encounter.ts';
import { useSurvivalMode } from './world/survivalSystem.ts';
import { useEmberAccrual } from './world/accrualHooks.ts';

import { useInputManager } from './input/InputManager.tsx';
import { getInput } from './input/inputState.ts';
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

const CoopLayer = lazySlot(() => import('./net/ui/CoopLayer.tsx').then((m) => ({ default: m.CoopLayer })));

loadTouchStrings(isTouchDevice());
onHands(() => { void loadTouchStrings(isTouchDevice()); });
startPads();

function App() {
  // The panels' file once the page has settled, so that the first one a player opens is here already. Boot is busy with the world.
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

// A new player starts at a cold Hearth. Read once, as the page loads, before the effect below marks them as told; a save says for itself.
const COLD_HEARTH_AT_BOOT = readPrologueEligible();
if (COLD_HEARTH_AT_BOOT) useGameStore.setState({ hearthLit: false });

/** How long after the land stands its picture may keep a player who pressed Start waiting (render/nodePostFx.tsx), ms. */
const LONGEST_WAIT_MS = 20_000;

function GameApp() {
  const withFriends = useGameStore((s) => s.withFriends);
  const landBuilt = useGameStore((s) => s.isSpawnChunkLoaded), worldDrawn = useGameStore((s) => s.worldDrawn);
  const gameStarted = useGameStore((s) => s.gameStarted), isAlive = useGameStore((s) => s.isAlive), isDay = useGameStore((s) => s.isDay);
  const { playBackgroundMusic, resumeAudio } = useSounds();
  const { playSwing, playHit, playDefeat } = useGameSounds();

  const [isWorldBuilt, setIsWorldBuilt] = useState(false);

  useEffect(() => { if (landBuilt) setIsWorldBuilt(true); }, [landBuilt]);
  // The land carries the player, and what it shows is on the card.
  const shown = isWorldBuilt && worldDrawn, asked = useRef(false);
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
    if (!landBuilt || worldDrawn) return;
    const id = setTimeout(() => useGameStore.setState({ worldDrawn: true }), LONGEST_WAIT_MS);
    return () => clearTimeout(id);
  }, [landBuilt, worldDrawn]);

  // What the game is about, said once, as play begins. In a friend's world nobody is taught: a guest's first world is their own, later.
  useEffect(() => {
    if (!shown || !gameStarted || !leadsWorld()) return;
    try {
      if (localStorage.getItem('crafty_onboarded')) return;
      const say = (...line: Parameters<NonNullable<GameState['addNotification']>>) => useGameStore.getState().addNotification?.(...line);
      // At a cold Hearth the opening film and the first fight say it (night/opening.ts), and lighting it marks them as told (night/kindle.ts).
      if (COLD_HEARTH_AT_BOOT && useGameStore.getState().hearthLit === false) return;
      localStorage.setItem('crafty_onboarded', '1');
      setTimeout(() => say(ONBOARDING_TIPS[0].text, ONBOARDING_TIPS[0].type), 1600);
      setTimeout(() => say(ONBOARDING_TIPS[1].text, ONBOARDING_TIPS[1].type), 8600);
    } catch { /* storage blocked */ }
  }, [shown, gameStarted]);

  useDayNightClock({ isWorldBuilt: shown, isAlive });
  const treasureChests = useTreasureChests();
  useSurvivalMode(isDay);
  useEmberAccrual();
  const bossSystem = useBossSystem(useGameStore((s) => s.level));

  const { showStats, setShowStats } = useInputManager();
  const isPointerLocked = useActiveInput();

  // Esc is the pause. Under a lock the browser takes the key itself and only the unlock is heard, so the settings open on that. In a layout effect:
  // for one render between the two there would be nothing up, and PAUSED would flash.
  const prevLockedRef = useRef(false);
  useLayoutEffect(() => {
    const was = prevLockedRef.current;
    prevLockedRef.current = isPointerLocked;
    if (was && !isPointerLocked) {
      const s = useGameStore.getState();
      if (!isTouchDevice() && shouldOpenPauseOnUnlock(s)) {
        s.setShowSettings(true);
      }
    }
  }, [isPointerLocked]);

  // Hands that go back from the glass to the mouse in the middle of play need its lock to look around with (input/hands.ts).
  useEffect(() => onHands(() => { if (!onGlass() && getInput().active && !document.pointerLockElement) requestGameLock(useGameStore.getState()); }), []);

  // The quality tier this device opens on (render/deviceTier.ts).
  useEffect(() => { askDevice(); }, []);

  useEffect(() => initSettingsPersistence(useGameStore), []);

  // It saves only a world in play, and as the page goes it leaves the tab a note naming its world, so a refresh continues it (game/worldBoot.ts).
  useEffect(() => installAutosave(useGameStore, {
    save: () => { if (saveWorldInPlay(useGameStore.getState)) tellOfSafari(useGameStore.getState()); },
    onLeave: () => leaveTabNote(useGameStore.getState(), sessionStore()),
    delayMs: 5000,
  }), []);

  // The tests' bridge, in a branch a production build drops.
  useEffect(() => {
    let live = true;
    if (import.meta.env.DEV) {
      import('./devtest/devBridge.ts').then(({ installDevBridge }) => {
        if (live) installDevBridge();
      });
    }
    return () => { live = false; };
  }, []);

  // Browsers call it an error when a ResizeObserver has more to say than fits in a frame. It is none.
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
      resumeAudio(); // for the sounds, with the music off too
      playBackgroundMusic();
    }
  }, [isPointerLocked, playBackgroundMusic, resumeAudio]);

  // The device's own wish for less motion.
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)') as MediaQueryList | undefined;
    if (!mq) return undefined;
    const apply = () => useGameStore.getState().applyReducedMotion(mq.matches);
    // At the start only where the device asks for it and the player has not said otherwise in Settings (restored above).
    if (mq.matches && useGameStore.getState().reducedMotionChoice === null) apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);

  return (
    <div data-app
      // Its four edges are the page's: 100vh in a phone's browser is the page without its bars, and the bottom would lie under them.
      className="fixed inset-0 bg-panel-inset overflow-hidden"
    >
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

      <ContextLossPanel />
      <SlotConflictPanel />
      {!shown && gameStarted && <Waking />}
      <Recorded />

      <Suspense fallback={null}><HUD
        isPointerLocked={isPointerLocked}
        isWorldBuilt={shown}
        treasureChests={treasureChests}
        bossSystem={bossSystem}
      /></Suspense>

      <TouchSlot />

      <MenuSystem showStats={showStats} setShowStats={setShowStats} />

      {/* After the menus: they say whether the title is up, and a notice waits behind it. */}
      <QuestKeeper />

      {withFriends && <CoopLayer />}

    </div>
  );
}

export default App;
