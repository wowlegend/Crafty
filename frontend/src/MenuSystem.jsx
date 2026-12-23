import React, { Suspense, lazy, useEffect, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
// The on-demand panels come from ONE lazy chunk (ui/panels/lazyPanels.js, plan 2026-09-23-crafty-lazy-panels): each
// renders inside its own keyed <Suspense> below, so a panel opened before the chunk arrives shows nothing for that
// moment instead of unmounting its siblings, and AnimatePresence still sees one keyed child per panel.
import {
  Inventory,
  ForgePanel,
  CratePanel,
  BuildingTools,
  SettingsPanel,
  MagicSystem,
  CreditsScreen,
  WorldManager,
  TradingInterface,
  QuestLog,
  SpellUpgradePanel,
  ChestInventoryPanel,
  AchievementsPanel,
  ControlsPanel,
  FieldGuidePanel, PupNamePanel,
} from './ui/panels/lazyPanels.js';
import { Icon, Button } from './ui/primitives/index.js';
import { PanelTabs } from './ui/PanelTabs.jsx';
import { panelWrites, applyPanelWrites } from './ui/panelGroups.js';
import { shouldShowTitleMenu, shouldShowResumeOverlay, isAnyPanelOpen } from './ui/panelState.js';
import { isCaptureMode } from './devtest/captureMode.js';
import { isTouchDevice } from './input/touchDevice';
import { requestGameLock } from './input/pointerLock.js';
import { useT } from './i18n/i18n.js';
import { useGameStore } from './store/useGameStore';
import { TitleScreen } from './ui/title/TitleScreen.jsx';

const CoopPanel = lazy(() => import('./net/ui/CoopPanel.jsx').then((m) => ({ default: m.CoopPanel })));

/** @param {{ gameState: import('./store/hudState.ts').HudState, [more: string]: any }} props */
export function MenuSystem({
  gameState,
  showAchievements,
  setShowAchievements,
  showSpellUpgrades,
  setShowSpellUpgrades,
  isPointerLocked,
  setIsPointerLocked,
  showStats,
  setShowStats,
  questSystem
}) {
  const t = useT();
  // The title/pause menu shows on pointer-unlock, but opening ANY panel exits pointer-lock, so it must be
  // suppressed whenever a panel is open. The whole gate lives in panelState.js (shouldShowTitleMenu) so the
  // old hardcoded `!showInventory && ...` list can't silently omit panels (it omitted 8 -> menu-over-panel).
  const titleMenuVisible = shouldShowTitleMenu({ isPointerLocked, ...gameState, showSpellUpgrades, showAchievements });
  // The pointer-lock RECOVERY surface (Kevin, 2026-08-05: "ESC to open the menu, ESC to quit it, and
  // the character is frozen and dies"). The browser refuses to re-lock the mouse immediately after the
  // player's own ESC, so the optimistic relock every panel's onClose performs is guaranteed to fail on
  // that path and the player was left with no input and no UI. Derived from state, so no close path —
  // present or future — can strand a player again. Capture-suppressed: the visual gate must never see it.
  // Published for the game canvas, which paces itself down while this opaque layer covers it (render/canvasPace.js).
  // atTitle holds through a panel opened from the title: the world goes on being filmed behind it (render/titleView.js).
  const atTitle = !isPointerLocked && !gameState.gameStarted;
  useEffect(() => {
    useGameStore.setState({ titleCovering: titleMenuVisible, atTitle });
  }, [titleMenuVisible, atTitle]);
  // And whether a panel's full-screen scrim covers it (the same canvas pacing, plan 2026-10-27-crafty-steady-cool item g).
  // Published here, where every panel flag arrives (two of them as props from App). Every panel draws
  // a full-screen scrim (panelState.js says what a panel is); Show Stats is not one, so F3 does not pace the game it is
  // measuring.
  const panelCovering = isAnyPanelOpen({ ...gameState, showSpellUpgrades, showAchievements });
  useEffect(() => {
    useGameStore.setState({ panelCovering });
  }, [panelCovering]);
  const wayBackOwed = useGameStore(shouldShowResumeOverlay);
  const resumeOverlayVisible = !isPointerLocked && wayBackOwed && !isCaptureMode();
  // Whether play was ever live. Until then the overlay is the last step of a Start pressed early, not a pause.
  const [played, setPlayed] = useState(isPointerLocked);
  if (isPointerLocked && !played) setPlayed(true);

  // Enter (or re-enter) play = open the active gate. On desktop the active SoT is Pointer Lock
  // (Components.jsx's pointerlockchange -> setActive). iPad/iPhone have NO Pointer Lock, and the title
  // menu hides ONLY when active -- so without a direct bridge, tapping "Start Adventure" did nothing and
  // touch was stuck on the title screen. On touch we set the
  // active gate ourselves (single-active-authority still holds -- touch owns setActive on this path).
  // A close control calls this after its own flag write, so the lock request reads the store, not the render's gameState:
  // it is refused while any surface remains (input/pointerLock.js), and the render's copy still shows the panel closing.
  const enterPlay = () => {
    requestGameLock(useGameStore.getState());
    if (isTouchDevice()) setIsPointerLocked(true);
    // W1: touch has no pointerlockchange event, so latch gameStarted here too (one-way; desktop also
    // re-latches via Components' pointer-lock writer -- idempotent).
    useGameStore.getState().markGameStarted();
  };
  // Closing a panel goes back to where it was opened from: the game, or the title before a game has begun.
  const leavePanel = () => { if (useGameStore.getState().gameStarted) enterPlay(); };
  const openFromTitle = (panel) => ({ worlds: gameState.setShowWorldManager, friends: gameState.setShowFriends }[panel] ?? gameState.setShowSettings)(true);

  // A tab in the Character or Journal strip opens its panel and closes the group's others (ui/panelGroups.js).
  const tabFlags = { ...gameState, showSpellUpgrades, showAchievements };
  const selectTab = (flag) => applyPanelWrites(panelWrites(flag), useGameStore.getState(), { setShowSpellUpgrades, setShowAchievements });

  return (
    <>
      <PanelTabs group="character" flags={tabFlags} onSelect={selectTab} />
      <PanelTabs group="journal" flags={tabFlags} onSelect={selectTab} />
      <AnimatePresence>
        {gameState.showControls && (
          <Suspense key="ControlsPanel" fallback={null}>
            <ControlsPanel
              onClose={() => {
                gameState.setShowControls(false);
                leavePanel();
              }}
            />
          </Suspense>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {showAchievements && (
          <Suspense key="AchievementsPanel" fallback={null}>
            <AchievementsPanel
              achievements={questSystem.achievements}
              unlockedAchievements={questSystem.unlockedAchievements}
              stats={questSystem.stats}
              onClose={() => {
                setShowAchievements(false);
                leavePanel();
              }}
            />
          </Suspense>
        )}
      </AnimatePresence>
 
      <AnimatePresence>
        {showSpellUpgrades && (
          <Suspense key="SpellUpgradePanel" fallback={null}>
            <SpellUpgradePanel
              onClose={() => {
                setShowSpellUpgrades(false);
                leavePanel();
              }}
            />
          </Suspense>
        )}
      </AnimatePresence>
 
      <AnimatePresence>
        {gameState.showChestInterface && (
          <Suspense key="ChestInventoryPanel" fallback={null}>
            <ChestInventoryPanel
              coords={gameState.activeChestCoords}
              onClose={() => {
                gameState.setShowChestInterface(false);
                gameState.setActiveChestCoords(null);
                leavePanel();
              }}
            />
          </Suspense>
        )}
      </AnimatePresence>
 
      <AnimatePresence>
        {gameState.showInventory && (
          <Suspense key="Inventory" fallback={null}>
            <Inventory
              gameState={gameState}
              onClose={() => {
                gameState.setShowInventory(false);
                leavePanel();
              }}
            />
          </Suspense>
        )}
        {gameState.showFieldGuide && (
          <Suspense key="FieldGuidePanel" fallback={null}>
            <FieldGuidePanel
              onClose={() => {
                gameState.setShowFieldGuide(false);
                leavePanel();
              }}
            />
          </Suspense>
        )}
        {gameState.showPupName && (
          <Suspense key="PupNamePanel" fallback={null}>
            <PupNamePanel
              onClose={() => {
                gameState.setShowPupName(false);
                leavePanel();
              }}
            />
          </Suspense>
        )}
        {gameState.showQuestLog && (
          <Suspense key="QuestLog" fallback={null}>
            <QuestLog
              quests={questSystem.quests}
              onClose={() => {
                gameState.setShowQuestLog(false);
                leavePanel();
              }}
            />
          </Suspense>
        )}
        {gameState.showForge && (
          <Suspense key="ForgePanel" fallback={null}>
            <ForgePanel
              villager={gameState.selectedVillager}
              onClose={() => {
                gameState.setShowForge(false);
                gameState.setSelectedVillager(null);
                leavePanel();
              }}
            />
          </Suspense>
        )}
        {gameState.showCrates && (
          <Suspense key="CratePanel" fallback={null}>
            <CratePanel
              onClose={() => {
                gameState.setShowCrates(false);
                leavePanel();
              }}
            />
          </Suspense>
        )}
        {gameState.showMagic && (
          <Suspense key="MagicSystem" fallback={null}>
            <MagicSystem
              onClose={() => {
                gameState.setShowMagic(false);
                leavePanel();
              }}
            />
          </Suspense>
        )}
        {gameState.showBuildingTools && (
          <Suspense key="BuildingTools" fallback={null}>
            <BuildingTools
              gameState={gameState}
              onClose={() => {
                gameState.setShowBuildingTools(false);
                leavePanel();
              }}
            />
          </Suspense>
        )}
        {gameState.showSettings && (
          <Suspense key="SettingsPanel" fallback={null}>
            <SettingsPanel
              gameState={gameState}
              onClose={() => {
                gameState.setShowSettings(false);
                leavePanel();
              }}
              onOpenWorldManager={() => {
                gameState.setShowSettings(false);
                gameState.setShowWorldManager(true);
              }}
              onOpenFriends={gameState.gameStarted ? () => {
                gameState.setShowSettings(false);
                gameState.setShowFriends(true);
              } : null}
              onOpenControls={() => {
                gameState.setShowSettings(false);
                gameState.setShowControls(true);
              }}
              onOpenCredits={() => {
                gameState.setShowSettings(false);
                gameState.setShowCredits(true);
              }}
              showStats={showStats}
              setShowStats={setShowStats}
            />
          </Suspense>
        )}
        {gameState.showWorldManager && (
          <Suspense key="WorldManager" fallback={null}>
            <WorldManager
              onClose={() => {
                gameState.setShowWorldManager(false);
                leavePanel();
              }}
            />
          </Suspense>
        )}
        {gameState.showFriends && (
          <Suspense key="CoopPanel" fallback={null}>
            <CoopPanel
              onClose={() => {
                gameState.setShowFriends(false);
                leavePanel();
              }}
            />
          </Suspense>
        )}
        {gameState.showCredits && (
          <Suspense key="CreditsScreen" fallback={null}>
            <CreditsScreen
              onClose={() => {
                gameState.setShowCredits(false);
                leavePanel();
              }}
            />
          </Suspense>
        )}
      </AnimatePresence>

      {/* WRAPPED 2026-08-11. TradingInterface declares an `exit` variant and sat in the gap between two
          AnimatePresence blocks with no such ancestor anywhere on the path -- App.jsx has none at all and
          MenuSystem's own root is a bare fragment -- so framer-motion never deferred its unmount and the
          exit tween was discarded on every close. Every sibling panel here IS wrapped, so the merchant
          was the one panel that POPPED out while the rest faded. */}
      <AnimatePresence>
        {gameState.showTradingInterface && (
          <Suspense key="TradingInterface" fallback={null}>
            <TradingInterface
              villager={gameState.selectedVillager}
              gameState={gameState}
              onClose={() => {
                gameState.setShowTradingInterface(false);
                gameState.setSelectedVillager(null);
                leavePanel();
              }}
            />
          </Suspense>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {titleMenuVisible && <TitleScreen key="title" onPlay={enterPlay} onOpen={openFromTitle} />}
      </AnimatePresence>

      {/* PAUSED / click-to-resume. Deliberately NOT animated and NOT lazy: this is the surface a
          player sees when they have already lost control, so it must paint on the first frame it is
          true. Before play was ever live no control was lost: it asks for the click that begins it, and fades in late,
          since App asks for the lock itself a moment after the world is built and is usually given it. The whole overlay is the click target (a fresh user gesture is the ONE thing that can
          restore pointer lock), with an explicit button for keyboard/screen-reader users. */}
      {resumeOverlayVisible && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t(played ? 'ui.paused' : 'ui.awake')}
          data-testid="resume-overlay"
          onClick={enterPlay}
          // Bold-flat scrim, not frosted glass: the S1-C language draws in-game UI as solid fills with no blur.
          // Same tokens the panels use.
          className={`fixed inset-0 z-modal flex flex-col items-center justify-center gap-5 bg-ink/75 cursor-pointer ${played ? '' : 'animate-fade-in'}`}
          style={played ? undefined : { animationDelay: '400ms', animationFillMode: 'both' }}
        >
          {/* `text-text` (#ECECEF), NOT `text-text-inverse` — the inverse token is '#231708', documented in
              tokens.js as "text on gold fills". The first draft used it on a near-black scrim and the word
              PAUSED came out dark-brown-on-black: legible in a jsdom assertion, unreadable in the frame. */}
          <h2 className="text-3xl font-bold tracking-wide text-text" style={{ textShadow: '0 2px 12px rgba(0,0,0,0.9)' }}>
            {t(played ? 'ui.paused' : 'ui.awake')}
          </h2>
          <p className="max-w-sm px-6 text-center text-sm text-text/85" style={{ textShadow: '0 1px 8px rgba(0,0,0,0.9)' }}>
            {t(played ? 'ui.resume_hint' : 'ui.awake_hint')}
          </p>
          {/* No onClick of its own: a click here — including one synthesized by keyboard activation —
              bubbles to the overlay handler, so the gesture is handled exactly once. */}
          <Button variant="primary" size="lg" data-testid="resume-button">
            <Icon name="sword" size={20} className="flex-none" /> {t(played ? 'ui.resume' : 'ui.play')}
          </Button>
        </div>
      )}
    </>
  );
}
