// HUD: what is drawn over the world while playing (theme/hud.css says where each piece stands, ui/hudLayout.js which of the
// four layouts this window takes). Declarative: it re-renders on events, and whatever moves with the frame is written through
// refs on ui/hudTicker.js or an interval of the piece's own.
import React, { useEffect, type ComponentProps, type ComponentType, type LazyExoticComponent, type ReactNode } from 'react';
import { m, AnimatePresence } from 'framer-motion';
import { useGameStore } from './store/useGameStore.jsx';
import { isTouchUIMode } from './input/touchDevice.ts';
import { requestGameLock } from './input/pointerLock.ts';
import { SimpleXPGainVisual, SimpleLevelUpEffect } from './SimpleExperienceSystem.jsx';
import { useHudMode, type HudMode } from './ui/hudLayout.ts';
import { bloodMoonUp } from './game/bloodMoon.ts';
import { Vitals } from './ui/hud/Vitals.tsx';
import { Belt } from './ui/hud/Belt.tsx';
import { Way } from './ui/hud/Way.tsx';
import { NotificationStack } from './ui/hud/News.tsx';
import { ActPrompt } from './ui/hud/ActPrompt.tsx';
import { DeathScreen, VictoryOverlay } from './ui/hud/Over.tsx';
import { Crosshair } from './ui/Crosshair.tsx';
import { ControlsCardUntilSeen } from './ui/CombatInstructions.tsx';
import { useHush } from './ui/useHush.ts';
import { Coin } from './ui/primitives/index.ts';
import type { Quest } from './QuestSystem.tsx';
import { useT } from './i18n/i18n.ts';
import DamageDirection, { DamageFlash } from './ui/DamageDirection.tsx';
import LowHealthVignette from './ui/LowHealthVignette.tsx';
import HeartbeatAudio from './ui/HeartbeatAudio.tsx';
import DayNightAudio from './ui/DayNightAudio.tsx';
import DuskWarning from './ui/DuskWarning.tsx';
import UISounds from './ui/UISounds.tsx';
import AspectHintToast from './ui/AspectHintToast.tsx';
import { PanelBoundary, onceRetrying, BossHealthBar } from './ui/panels/lazyPanels.ts';

// The music waits for the player's first press anyway.
const MusicPlayer = React.lazy(() => import('./ui/MusicPlayer.tsx'));

const loadLate = onceRetrying(() => import('./ui/hudLate.ts'));
/** A piece of ui/hudLate.js, absent until its chunk is in, and if it never comes. */
const late = (name: keyof typeof import('./ui/hudLate.ts')) => {
  const Piece = React.lazy(() => loadLate().then((m) => ({ default: m[name] })));
  return function LatePiece() { return <PanelBoundary><React.Suspense fallback={null}><Piece /></React.Suspense></PanelBoundary>; };
};
const TargetFrame = late('TargetFrame');
const RadialMinimap = late('RadialMinimap');

// The windup chevrons (combat-stance Task 7) load behind a lazy boundary: the combat-stance lane's share of the index
// chunk is +9,000 B (plan Global Constraints and Task 12 Step 3), and the build with it in the boot chunk measured
// +9,024 B. The layer is DOM-only and reads nothing until a windup is off screen, so it arriving a moment after the HUD
// mounts costs nothing a player can see.
const loadChevrons = onceRetrying(() => import('./ui/WindupChevrons.tsx'));
let ChevronsLazy: LazyExoticComponent<ComponentType> | null = null;
/** After a failed load the slot asks again this many times, CHEVRON_RETRY_MS after the failure and doubling. */
export const CHEVRON_RETRIES = 4;
export const CHEVRON_RETRY_MS = 4000;
// A rejected React.lazy rethrows on every render, and the nearest boundary would be the app-wide one, which replaces
// the game with the reload screen; the panels' boundary (ui/panels/lazyPanels.js PanelBoundary) holds the failure in
// the slot instead. A React.lazy also keeps its rejection for good, so a failure drops that lazy, and the slot mounts
// a fresh one on a retry or a remount: one failed fetch at boot (flaky Wi-Fi) no longer drops the chevrons for the
// session. The retries are bounded, so a tab left open across a deploy, whose hashed chunk now 404s, stops asking.
export function WindupChevronsSlot() {
  const [attempt, setAttempt] = React.useState(0);
  const [failed, setFailed] = React.useState(false);
  useEffect(() => {
    if (!failed || attempt >= CHEVRON_RETRIES) return undefined;
    const t = setTimeout(() => { setFailed(false); setAttempt((a) => a + 1); }, CHEVRON_RETRY_MS * 2 ** attempt);
    return () => clearTimeout(t);
  }, [failed, attempt]);
  if (failed) return null;
  if (!ChevronsLazy) ChevronsLazy = React.lazy(loadChevrons);
  return (
    <PanelBoundary onFail={() => { ChevronsLazy = null; setFailed(true); }}>
      <React.Suspense fallback={null}><ChevronsLazy /></React.Suspense>
    </PanelBoundary>
  );
}

// The bar of a hold at a shrine (W3-B): the night chunk's (night/shrineHoldViews.jsx), mounted only while one is live.
function HoldBarSlot() {
  const Bar = useGameStore((s) => (s.shrineHold ? s.holdViews?.Bar : null));
  return Bar ? <Bar /> : null;
}

// A mission's card (missions/hud.jsx): what was just won or woken, for a few seconds; and a run of the Ember Rift, while it lasts.
// The light of a journey between two mended places is over everything the HUD shows.
function MissionCardSlot() {
  const Card = useGameStore((s) => (s.missionCard || s.riftPowers ? s.missionViews?.Card : null));
  return Card ? <Card /> : null;
}
function JourneySlot() {
  const Light = useGameStore((s) => s.missionViews?.Journey);
  return Light ? <Light /> : null;
}

// The ship's own lines (ship/ShipHud.tsx): how she sails. Boarding her and her wheel are ActPrompt's.
function ShipHudSlot() {
  const Hud = useGameStore((s) => (s.shipState ? s.shipViews?.Hud : null));
  return Hud ? <Hud /> : null;
}

// How to reach the kite on the watchtower, and how to fly it (travel/lookoutSpot.ts), one short line while it is wanted.
function TravelHint({ live }: { live: boolean }) {
  const word = useGameStore((s) => (live ? s.travelHint : null));
  const t = useT();
  return word ? (
    <div data-testid="travel-hint" role="status" className="travel-hint halo">{t(`kite.word.${word}`)}</div>
  ) : null;
}

// Fishing's words (fishing/hud.jsx): the line's gauge and the catch; the offer to cast is ActPrompt's.
function FishingHudSlot({ live }: { live: boolean }) {
  const views = useGameStore((s) => s.fishViews);
  const out = useGameStore((s) => s.fishing), caught = useGameStore((s) => !!s.fishCard);
  if (!views || !live) return null;
  return <PanelBoundary>{out && <views.Gauge />}{caught && <views.Card />}</PanelBoundary>;
}

// The quest spine's dialogue card (W3-B): the night chunk's (night/questSpineViews.jsx), mounted only while it shows.
function SpineCardSlot() {
  const Card = useGameStore((s) => (s.spineCard ? s.spineViews?.Card : null));
  return Card ? <Card /> : null;
}

// The blood moon's count (night/bloodViews.tsx), while one is up. A small screen's top is full: its player reads it at dawn.
function BloodTallySlot({ mode }: { mode: HudMode }) {
  const Tally = useGameStore((s) => (s.bloodViews && bloodMoonUp(s) ? s.bloodViews.Tally : null));
  return Tally && (mode === 'keys' || mode === 'tall') ? <Tally /> : null;
}

/** The coins carried, once there are any. */
const Purse = React.memo(() => {
  const coins = useGameStore((s) => s.coins);
  if (!(coins > 0)) return null;
  // A new count is a new element, so the coin jumps each time some land in it.
  return <div data-testid="coin-readout" className="purse num halo"><span key={coins} className="purse-pop"><Coin size={28} /></span>{coins}</div>;
});

type BossSystem = Omit<ComponentProps<typeof BossHealthBar>, 'bossActive'> & { bossActive: boolean };

/** The fight, under the way: a hold at a shrine, the one aimed at, the dragon; on a phone the news too, since its left edge has
 *  no room of its own. */
export const Fight = ({ bossSystem, news }: { bossSystem: BossSystem; news?: ReactNode }) => (
  <div className="fight">
    <HoldBarSlot />
    <TargetFrame />
    {/* Lazy and in its own boundary: the HUD never waits on it. */}
    {bossSystem.bossActive && (
      <React.Suspense fallback={null}>
        <BossHealthBar bossActive bossHealth={bossSystem.bossHealth} bossMaxHealth={bossSystem.bossMaxHealth} bossTier={bossSystem.bossTier} shrinesLit={bossSystem.shrinesLit || 0} />
      </React.Suspense>
    )}
    {news}
  </div>
);

// A phone's news stands over the sight's own column, so it keeps to what fits above the sight: one while the dragon's name
// has the room.
const newsMax = (mode: HudMode, boss: boolean) => (mode === 'keys' || mode === 'tall' ? 3 : mode === 'phone' && boss ? 1 : 2);

interface HudProps extends Pick<ComponentProps<typeof Way>, 'treasureChests'> {
  isPointerLocked: boolean;
  isWorldBuilt: boolean;
  gameState: ComponentProps<typeof Belt>['gameState'];
  gameSystems: ComponentProps<typeof Vitals>['gameSystems'] & { isAlive: boolean; respawn: () => void };
  /** The hero's level, and what is in the air of the XP just earned (SimpleExperienceSystem.jsx). */
  experienceSystem: {
    playerLevel: number; xpProgress: number;
    xpGains: { id: number; amount: number }[];
    levelUpEffects: LevelUp[]; setLevelUpEffects: (next: (was: LevelUp[]) => LevelUp[]) => void;
  };
  questSystem: { quests: readonly Quest[]; notifications: ComponentProps<typeof NotificationStack>['notifications'] };
  bossSystem: BossSystem;
}
interface LevelUp { id: number; level: number }

export function HUD({ isPointerLocked, isWorldBuilt, gameState, gameSystems, experienceSystem, questSystem, treasureChests, bossSystem }: HudProps) {
  const mode = useHudMode();
  const victoryPending = useGameStore((s) => s.victoryPending); // a rare event, not a per-frame value
  const playing = isPointerLocked && gameSystems.isAlive && isWorldBuilt;
  const hush = useHush(playing, isTouchUIMode());
  const news = <NotificationStack notifications={questSystem.notifications} max={newsMax(mode, bossSystem.bossActive)} />;
  return (
    <>
      <AnimatePresence>
        {playing && (
          <m.div key="hud" className="hud" data-hud={mode} data-hush={hush || undefined} data-testid="hud" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
            <Way quests={questSystem.quests} treasureChests={treasureChests} bossSystem={bossSystem}>
              <Fight bossSystem={bossSystem} news={mode === 'phone' ? news : null} />
            </Way>
            {mode === 'phone' ? null : news}
            <Vitals gameSystems={gameSystems} />
            <Belt gameState={gameState} level={experienceSystem.playerLevel} xpProgress={experienceSystem.xpProgress} />
            <Purse />
            <BloodTallySlot mode={mode} />
            <RadialMinimap />
            <ActPrompt />
            <SpineCardSlot />
            <MissionCardSlot />
            <JourneySlot />
            <TravelHint live={playing} />
            <FishingHudSlot live={playing} />
            <ShipHudSlot />
            {!isTouchUIMode() && <ControlsCardUntilSeen />}
            <SimpleXPGainVisual xpGains={experienceSystem.xpGains} />
            <SimpleLevelUpEffect
              levelUpEffects={experienceSystem.levelUpEffects}
              onEffectComplete={(id: number) => experienceSystem.setLevelUpEffects((prev) => prev.filter((effect) => effect.id !== id))}
            />
          </m.div>
        )}
      </AnimatePresence>

      <DamageFlash />
      <LowHealthVignette />
      <DamageDirection />
      <WindupChevronsSlot />
      <HeartbeatAudio />
      <DayNightAudio />
      <DuskWarning />
      <PanelBoundary><React.Suspense fallback={null}><MusicPlayer /></React.Suspense></PanelBoundary>
      <UISounds />
      <AspectHintToast live={playing} />

      {!gameSystems.isAlive && (
        <DeathScreen onRespawn={() => {
          gameSystems.respawn();
          useGameStore.getState().onPlayerDeath?.();
          // Pointer lock is the one writer of play on a desktop: a failed lock falls back to click-to-play.
          requestGameLock(useGameStore.getState());
        }} />
      )}
      {victoryPending && (
        <VictoryOverlay onDismiss={() => {
          useGameStore.setState({ victoryPending: false });
          // The screen took the pointer back when it went up (InputManager); the click on the button is the gesture that can
          // take it again. On touch there is no lock, and play was never dropped.
          requestGameLock(useGameStore.getState());
        }} />
      )}

      {isPointerLocked && <Crosshair />}
    </>
  );
}
