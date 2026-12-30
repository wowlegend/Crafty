import React, { Suspense, useEffect, useState } from 'react';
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
  CreditsScreen,
  WorldManager,
  TradingInterface,
  QuestLog,
  PowersPanel,
  ChestInventoryPanel,
  AchievementsPanel,
  ControlsPanel,
  FieldGuidePanel, PupNamePanel, SeaMapPanel,
  CoopPanel, HomeScreenPage, PicturePage,
} from './panels/lazyPanels.ts';
import { Standstill } from './Standstill.tsx';
import { PanelTabs } from './PanelTabs.tsx';
import { FullScreenButton } from './FullScreenButton.tsx';
import { openTab, panelWrites, applyPanelWrites, closeAllPanels } from './panelGroups.ts';
import { shouldShowTitleMenu, shouldShowResumeOverlay, isAnyPanelOpen, type PanelFlag } from './panelState.ts';
import { ACHIEVEMENTS, statsOr } from '../quests/journal.ts';
import { isTouchDevice } from '../input/touchDevice.ts';
import { requestGameLock } from '../input/pointerLock.ts';
import { inSession } from '../net/role.ts';
import { fillForPlay, watchFullScreen } from '../input/fullScreen.ts';
import { isInputLive } from '../input/inputLive.ts';
import { getInput } from '../input/inputState.ts';
import { useT } from '../i18n/i18n.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import type { HudState } from '../store/hudState.ts';
import { TitleScreen } from './title/TitleScreen.tsx';
import { playRecorded } from '../night/recorded/recorded.ts';
import { audioGain } from '../game/audioSettings.ts';
import { TitleBackdrop } from './title/TitleBackdrop.tsx';

/** After the next picture, or soon where none is drawn: the browser still counts it to the press. */
function onceDrawn(go: () => void) {
  let done = false;
  const once = () => { if (!done) { done = true; go(); } };
  requestAnimationFrame(() => { setTimeout(once, 0); });
  setTimeout(once, 300);
}

interface MenuProps {
  gameState: HudState;
  showAchievements: boolean;
  setShowAchievements: (show: boolean) => void;
  showPowers: boolean;
  setShowPowers: (show: boolean) => void;
  isPointerLocked: boolean;
  setIsPointerLocked: (on: boolean) => void;
  showStats: boolean;
  setShowStats: (on: boolean) => void;
}
// The quest log's two pages read it themselves: it counts every block and every spell, and the menus need not hear of each.
const Feats = ({ onClose }: { onClose: () => void }) => {
  const log = useGameStore((s) => s.questState);
  return <AchievementsPanel achievements={ACHIEVEMENTS} unlockedAchievements={new Set(log?.unlockedAchievements)} stats={statsOr(log?.stats)} onClose={onClose} />;
};
const Quests = ({ onClose }: { onClose: () => void }) => <QuestLog quests={useGameStore((s) => s.questState?.quests) ?? []} onClose={onClose} />;

export function MenuSystem({
  gameState,
  showAchievements,
  setShowAchievements,
  showPowers,
  setShowPowers,
  isPointerLocked,
  setIsPointerLocked,
  showStats,
  setShowStats
}: MenuProps) {
  const t = useT();
  // The title/pause menu shows on pointer-unlock, but opening ANY panel exits pointer-lock, so it must be
  // suppressed whenever a panel is open. The whole gate lives in panelState.js (shouldShowTitleMenu) so the
  // old hardcoded `!showInventory && ...` list can't silently omit panels (it omitted 8 -> menu-over-panel).
  const titleMenuVisible = shouldShowTitleMenu({ isPointerLocked, ...gameState, showPowers, showAchievements });
  // The pointer-lock RECOVERY surface (Kevin, 2026-08-05: "ESC to open the menu, ESC to quit it, and
  // the character is frozen and dies"). The browser refuses to re-lock the mouse immediately after the
  // player's own ESC, so the optimistic relock every panel's onClose performs is guaranteed to fail on
  // that path and the player was left with no input and no UI. Derived from state, so no close path —
  // present or future — can strand a player again.
  // Published for the game canvas, which paces itself down while the title's opaque picture covers it (render/canvasPace.js). It holds through a page
  // opened from the title: the picture stays behind the page, and under it the world goes on being filmed (render/titleView.js).
  const atTitle = !isPointerLocked && !gameState.gameStarted;
  useEffect(() => {
    useGameStore.setState({ atTitle });
  }, [atTitle]);
  // And whether a panel's full-screen scrim covers it (the same canvas pacing, plan 2026-10-27-crafty-steady-cool item g).
  // Published here, where every panel flag arrives (two of them as props from App). Every panel draws
  // a full-screen scrim (panelState.js says what a panel is); Show Stats is not one, so F3 does not pace the game it is
  // measuring.
  const panelCovering = isAnyPanelOpen({ ...gameState, showPowers, showAchievements });
  const wayBackOwed = useGameStore(shouldShowResumeOverlay);
  const resumeOverlayVisible = !isPointerLocked && wayBackOwed;
  // PAUSED, the ending, a visit that is over and another tab's newer save lie over it as a panel does.
  const pageUp = useGameStore((s) => s.endingPending || s.visitOver || !!s.slotConflict);
  const pageCovering = panelCovering || resumeOverlayVisible || pageUp;
  useEffect(() => {
    useGameStore.setState({ panelCovering: pageCovering });
  }, [pageCovering]);
  // Whether play was ever live. Until then the overlay is the last step of a Start pressed early, not a pause.
  const [played, setPlayed] = useState(isPointerLocked);
  if (isPointerLocked && !played) setPlayed(true);

  // Enter (or re-enter) play = open the active gate. On desktop the active SoT is Pointer Lock
  // (player/keys.ts's pointerlockchange -> setActive). iPad/iPhone have NO Pointer Lock, and the title
  // menu hides ONLY when active -- so without a direct bridge, tapping "Start Adventure" did nothing and
  // touch was stuck on the title screen. On touch we set the
  // active gate ourselves (single-active-authority still holds -- touch owns setActive on this path).
  // A close control calls this after its own flag write, so the lock request reads the store, not the render's gameState:
  // it is refused while any surface remains (input/pointerLock.js), and the render's copy still shows the panel closing.
  const enterPlay = () => {
    const enter = () => {
      requestGameLock(useGameStore.getState());
      if (isTouchDevice()) setIsPointerLocked(true);
      // W1: touch has no pointerlockchange event, so latch gameStarted here too (one-way; desktop also
      // re-latches via player/keys.ts's pointer-lock writer -- idempotent).
      useGameStore.getState().markGameStarted();
      fillForPlay();
    };
    const { gameStarted, hearthLit, opened, masterMuted, sfxVolume } = useGameStore.getState();
    // The recorded opening is on the screen before anything else is done: the game's first step holds the page for up to two seconds, and the title
    // would stand there as if nobody had pressed.
    if (!gameStarted && hearthLit === false && !opened && playRecorded(audioGain(sfxVolume, masterMuted))) onceDrawn(enter); else enter();
  };
  useEffect(() => watchFullScreen({
    playing: () => isInputLive(useGameStore.getState(), getInput().active),
    left: () => { useGameStore.getState().addNotification?.(t('notice.fullLeft'), 'info'); },
  }), [t]);
  // Closing a panel goes back to where it was opened from: the game, or the title before a game has begun.
  const leavePanel = () => { if (useGameStore.getState().gameStarted) enterPlay(); };
  const openFromTitle = (panel: 'worlds' | 'friends' | 'settings' | 'homeScreen') => {
    useGameStore.setState({ titleNotice: null });
    ({ worlds: gameState.setShowWorldManager, friends: gameState.setShowFriends, settings: gameState.setShowSettings, homeScreen: gameState.setShowHomeScreen }[panel])(true);
  };

  // A tab in the strip opens its page and closes every other (ui/panelGroups.js).
  const tabFlags = { ...gameState, showPowers, showAchievements };
  const selectTab = (flag: PanelFlag) => applyPanelWrites(panelWrites(flag), useGameStore.getState(), { setShowPowers, setShowAchievements });
  const closeMenu = () => { closeAllPanels(useGameStore.getState(), { setShowPowers, setShowAchievements }); leavePanel(); };
  // The pages the settings lead to, and the way back from them.
  const toSettings = () => selectTab('showSettings');

  return (
    <>
      {openTab(null, tabFlags) && <div className="menu-frame" aria-hidden />}
      <PanelTabs flags={tabFlags} onSelect={selectTab} onClose={closeMenu} />
      <AnimatePresence>
        {gameState.showControls && (
          <Suspense key="ControlsPanel" fallback={null}>
            <ControlsPanel
              onBack={toSettings}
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
            <Feats
              onClose={() => {
                setShowAchievements(false);
                leavePanel();
              }}
            />
          </Suspense>
        )}
      </AnimatePresence>
 
      <AnimatePresence>
        {showPowers && (
          <Suspense key="PowersPanel" fallback={null}>
            <PowersPanel
              onClose={() => {
                setShowPowers(false);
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
        {gameState.showSeaMap && (
          <Suspense key="SeaMapPanel" fallback={null}>
            <SeaMapPanel
              onClose={() => {
                gameState.setShowSeaMap(false);
                leavePanel();
              }}
            />
          </Suspense>
        )}
        {gameState.showPicture && (
          <Suspense key="PicturePage" fallback={null}>
            <PicturePage
              onClose={() => {
                gameState.setShowPicture(false);
                leavePanel();
              }}
            />
          </Suspense>
        )}
        {gameState.showQuestLog && (
          <Suspense key="QuestLog" fallback={null}>
            <Quests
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
        {gameState.showBuildingTools && (
          <Suspense key="BuildingTools" fallback={null}>
            <BuildingTools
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
              onClose={() => {
                gameState.setShowSettings(false);
                leavePanel();
              }}
              onOpenWorldManager={() => {
                gameState.setShowSettings(false);
                gameState.setShowWorldManager(true);
              }}
              onOpenControls={() => selectTab('showControls')}
              onOpenFriends={gameState.gameStarted ? () => {
                gameState.setShowSettings(false);
                gameState.setShowFriends(true);
              } : null}
              onOpenHomeScreen={() => selectTab('showHomeScreen')}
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
              onBack={toSettings}
              onOpenHomeScreen={() => selectTab('showHomeScreen')}
              onPlay={() => {
                gameState.setShowWorldManager(false);
                enterPlay();
              }}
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
        {gameState.showHomeScreen && (
          <Suspense key="HomeScreenPage" fallback={null}>
            <HomeScreenPage
              onBack={toSettings}
              onClose={() => {
                gameState.setShowHomeScreen(false);
                leavePanel();
              }}
            />
          </Suspense>
        )}
        {gameState.showCredits && (
          <Suspense key="CreditsScreen" fallback={null}>
            <CreditsScreen
              onBack={toSettings}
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
              onClose={() => {
                gameState.setShowTradingInterface(false);
                gameState.setSelectedVillager(null);
                leavePanel();
              }}
            />
          </Suspense>
        )}
      </AnimatePresence>

      {atTitle && panelCovering && <div className="fixed inset-0 z-40"><TitleBackdrop className="meadow-rest" /></div>}
      <AnimatePresence>
        {titleMenuVisible && <TitleScreen key="title" onPlay={enterPlay} onOpen={openFromTitle} />}
      </AnimatePresence>

      {/* PAUSED / click-to-resume. Deliberately NOT animated and NOT lazy: a player sees it when they have already lost
          control, so it must paint on the first frame it is true. The whole screen is the click target (a fresh user gesture is
          the ONE thing that can restore pointer lock), and the button's click, a key's included, bubbles to it. Before play was
          ever live no control was lost: it asks for the click that begins it, and comes in late, since App asks for the mouse
          itself as the world is built and is usually given it. */}
      {resumeOverlayVisible && <Standstill late={!played} testId="resume-overlay" actionTestId="resume-button" title={t(played ? (inSession() ? 'ui.goes_on' : 'ui.paused') : 'ui.awake')}
        text={t(played ? (inSession() ? 'ui.goes_on_hint' : 'ui.resume_hint') : 'ui.awake_hint')} action={t(played ? 'ui.resume' : 'ui.play')} onPress={enterPlay} />}
      {resumeOverlayVisible && played && <FullScreenButton className="pause-fill" />}
    </>
  );
}
