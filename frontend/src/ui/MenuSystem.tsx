// MenuSystem.tsx: every page and panel over the game, the title, and the way back from a pause.
import { Suspense, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { AnimatePresence } from 'framer-motion';
import { useShallow } from 'zustand/react/shallow';
import {
  AchievementsPanel, BuildingTools, ChestInventoryPanel, ControlsPanel, CoopPanel, CratePanel, CreditsScreen, DarkPage, FieldGuidePanel, ForgePanel, HomeScreenPage,
  Inventory, LandMapPage, PicturePage, PowersPanel, PupNamePanel, QuestLog, SeaMapPanel, SettingsPanel, ShopPage, TradingInterface, WorldManager,
} from './panels/lazyPanels.ts';
import { Standstill } from './Standstill.tsx';
import { PanelTabs } from './PanelTabs.tsx';
import { FullScreenButton } from './FullScreenButton.tsx';
import { openOnly, shutPanel } from './panelGroups.ts';
import { shouldShowTitleMenu, shouldShowResumeOverlay, isAnyPanelOpen, PANEL_FLAGS, type PanelFlag } from './panelState.ts';
import { isTouchDevice } from '../input/touchDevice.ts';
import { requestGameLock } from '../input/pointerLock.ts';
import { onCompany } from '../net/players.ts';
import { inSession } from '../net/role.ts';
import { fillForPlay, watchFullScreen } from '../input/fullScreen.ts';
import { isInputLive } from '../input/inputLive.ts';
import { getInput, setActive } from '../input/inputState.ts';
import { useActiveInput } from '../input/useActiveInput.ts';
import { useT } from '../i18n/i18n.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { TitleScreen } from './title/TitleScreen.tsx';
import { playRecorded } from '../night/recorded/recorded.ts';
import { story } from '../game/road.ts';
import { audioGain } from '../game/audioSettings.ts';
import { TitleBackdrop } from './title/TitleBackdrop.tsx';

/** After the next picture, or soon where none is drawn: the browser still counts it to the press. */
function onceDrawn(go: () => void) {
  let done = false;
  const once = () => { if (!done) { done = true; go(); } };
  requestAnimationFrame(() => { setTimeout(once, 0); });
  setTimeout(once, 300);
}

interface Closes { onClose: () => void }
// The quest log's page reads it itself: it counts every block and every spell, and the menus need not hear of each.
const Quests = ({ onClose }: Closes) => <QuestLog quests={useGameStore((s) => s.questState?.quests) ?? []} onClose={onClose} />;
/** What a panel was opened on, to its end: the store lets go of it as it closes, and to an open chest that is a chest broken under its reader. */
function useOpenedOn<T>(now: T | null) {
  const [on, setOn] = useState(now);
  if (now !== null && now !== on) setOn(now);
  return now ?? on;
}
const Chest = ({ onClose }: Closes) => <ChestInventoryPanel coords={useOpenedOn(useGameStore((s) => s.activeChestCoords))} onClose={onClose} />;
const Trade = ({ onClose }: Closes) => <TradingInterface villager={useOpenedOn(useGameStore((s) => s.selectedVillager))} onClose={onClose} />;

/** Begin or go on: the mouse is asked for (input/pointerLock.ts says when not), and a finger, which has no lock to be granted, is in at once. */
function enterPlay() {
  const enter = () => {
    requestGameLock(useGameStore.getState());
    if (useGameStore.getState().cameBack) useGameStore.setState({ cameBack: false, _spawnTime: Date.now() }); // the first safe seconds are for playing, and not for the pause before it
    if (isTouchDevice()) setActive(true);
    useGameStore.getState().markGameStarted();
    fillForPlay();
  };
  const { gameStarted, hearthLit, opened, masterMuted, sfxVolume } = useGameStore.getState();
  // The recorded opening is on the screen before anything else is done: the game's first step holds the page for up to two seconds, and the title
  // would stand there as if nobody had pressed.
  if (!gameStarted && hearthLit === false && !opened && playRecorded(audioGain(sfxVolume, masterMuted))) onceDrawn(enter); else enter();
}
/** Back to where a panel was opened from: the game, or the title before one has begun. */
const leavePanel = () => { const s = useGameStore.getState(); if (s.gameStarted && !s.endingPending) enterPlay(); }; // the storybook opens over the ending, which has its own way back
const openFromTitle = (panel: 'worlds' | 'friends' | 'settings' | 'homeScreen') => {
  const s = useGameStore.getState();
  useGameStore.setState({ titleNotice: null });
  ({ worlds: s.setShowWorldManager, friends: s.setShowFriends, settings: s.setShowSettings, homeScreen: s.setShowHomeScreen })[panel](true);
};

export function MenuSystem({ showStats, setShowStats }: { showStats: boolean; setShowStats: (on: boolean) => void }) {
  const t = useT();
  const playing = useActiveInput(), started = useGameStore((s) => s.gameStarted);
  const up = useGameStore(useShallow((s) => PANEL_FLAGS.filter((flag) => s[flag])));

  const titleUp = useGameStore(shouldShowTitleMenu) && !playing, stopped = useGameStore(shouldShowResumeOverlay) && !playing, panelUp = useGameStore(isAnyPanelOpen);
  // Published for the canvas, which slows down under what covers it (render/canvasPace.ts): the title's picture, which stays behind a page opened
  // from it, with the world under it still being filmed (render/titleView.ts); and over the game a panel, PAUSED, the ending, a visit that is over
  // or another tab's newer save.
  const atTitle = !playing && !started, panelCovering = useGameStore((s) => s.endingPending || s.visitOver || !!s.slotConflict) || panelUp || stopped;
  useEffect(() => { useGameStore.setState({ atTitle }); }, [atTitle]);
  useEffect(() => { useGameStore.setState({ panelCovering }); }, [panelCovering]);

  // Whoever asked for a night with friends (title/TitleScreen.tsx) finds the invite made, once.
  useEffect(() => {
    if (new URLSearchParams(location.search).get('hold') !== 'friends') return;
    history.replaceState(null, '', '?hold');
    openFromTitle('friends');
    void import('../net/session.ts').then(({ openWorld }) => openWorld());
  }, []);

  const Send = useGameStore((s) => s.lordViews?.Send);
  const goesOn = useSyncExternalStore(onCompany, inSession); // friends come and go while it is up

  // Whether play was ever live, on this page or on the one it goes on from. Until then the way back is the last step of a Start pressed early, not a pause.
  const [played, setPlayed] = useState(playing || useGameStore.getState().cameBack);
  if (playing && !played) setPlayed(true);

  const comes = useGameStore((s) => s.cameBack) && story.flown, land = story.away; // whoever comes down under a lantern reads where

  useEffect(() => watchFullScreen({
    playing: () => isInputLive(useGameStore.getState(), getInput().active),
    left: () => { useGameStore.getState().addNotification?.(t('notice.fullLeft'), 'info'); },
  }), [t]);

  /** `flag`'s panel while it is up. Each waits for its own download alone, and fades out by its key when it closes. */
  const panel = (flag: PanelFlag, draw: (onClose: () => void) => ReactNode) => up.includes(flag) && (
    <Suspense key={flag} fallback={null}>{draw(() => { shutPanel(flag); leavePanel(); })}</Suspense>
  );
  return (
    <>
      <PanelTabs onClose={() => { openOnly(null); leavePanel(); }} />
      <AnimatePresence>
        {panel('showControls', (onClose) => <ControlsPanel onClose={onClose} />)}
        {panel('showAchievements', (onClose) => <AchievementsPanel onClose={onClose} />)}
        {panel('showPowers', (onClose) => <PowersPanel onClose={onClose} />)}
        {panel('showChestInterface', (onClose) => <Chest onClose={onClose} />)}
        {panel('showInventory', (onClose) => <Inventory onClose={onClose} />)}
        {panel('showFieldGuide', (onClose) => <FieldGuidePanel onClose={onClose} />)}
        {panel('showPupName', (onClose) => <PupNamePanel onClose={onClose} />)}
        {panel('showSeaMap', (onClose) => <SeaMapPanel onClose={onClose} />)}
        {panel('showLandMap', (onClose) => <LandMapPage onClose={onClose} />)}
        {panel('showPicture', (onClose) => <PicturePage onClose={onClose} />)}
        {panel('showQuestLog', (onClose) => <Quests onClose={onClose} />)}
        {panel('showForge', (onClose) => <ForgePanel onClose={onClose} />)}
        {panel('showCrates', (onClose) => <CratePanel onClose={onClose} />)}
        {panel('showDark', (onClose) => <DarkPage onClose={onClose} />)}
        {panel('showBuildingTools', (onClose) => <BuildingTools onClose={onClose} />)}
        {panel('showSettings', (onClose) => <SettingsPanel onClose={onClose} showStats={showStats} setShowStats={setShowStats} />)}
        {panel('showWorldManager', (onClose) => <WorldManager onClose={onClose} onOpenHomeScreen={() => openOnly('showHomeScreen')} onPlay={() => { shutPanel('showWorldManager'); enterPlay(); }} />)}
        {panel('showFriends', (onClose) => <CoopPanel onClose={onClose} />)}
        {panel('showHomeScreen', (onClose) => <HomeScreenPage onClose={onClose} />)}
        {panel('showCredits', (onClose) => <CreditsScreen onClose={onClose} />)}
        {panel('showShop', (onClose) => <ShopPage onClose={onClose} />)}
        {panel('showTradingInterface', (onClose) => <Trade onClose={onClose} />)}
      </AnimatePresence>

      {atTitle && panelUp && <div className="fixed inset-0 z-40"><TitleBackdrop className="meadow-rest" /></div>}
      <AnimatePresence>
        {titleUp && <TitleScreen key="title" onPlay={enterPlay} onOpen={openFromTitle} />}
      </AnimatePresence>

      {/* Not lazy and not animated: whoever sees it has lost control. The whole screen is the button, since only a fresh press gives the mouse
          back. Before play was ever live nothing was lost: it comes in late, since App asks for the mouse itself as the world is built. */}
      {stopped && <Standstill late={!played} testId="resume-overlay" actionTestId="resume-button" title={t(comes && land ? `law.${land}` : played && !comes ? (goesOn ? 'ui.goes_on' : 'ui.paused') : 'ui.awake')}
        text={t(played && !comes ? (goesOn ? 'ui.goes_on_hint' : 'ui.resume_hint') : 'ui.awake_hint')} action={t(played && !comes ? 'ui.resume' : 'ui.play')} onPress={enterPlay} />}
      {stopped && played && <FullScreenButton className="pause-fill" />}
      {stopped && played && Send && <Send />}
    </>
  );
}
