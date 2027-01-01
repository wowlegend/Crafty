// HUD.tsx: what is drawn over the world while playing. theme/hud.css says where each piece stands, ui/hudLayout.ts which of the four layouts this
// window takes. It draws anew on events; what moves with the frame writes through refs (ui/hudTicker.ts) or on a timer of its own.
import React, { type ComponentProps, type ReactNode, useLayoutEffect, useState } from 'react';
import { m, AnimatePresence } from 'framer-motion';
import { useGameStore } from '../store/useGameStore.jsx';
import { isTouchDevice } from '../input/touchDevice.ts';
import { setActive } from '../input/inputState.ts';
import { requestGameLock } from '../input/pointerLock.ts';
import { Won } from '../systems/SimpleExperienceSystem.jsx';
import { useHudMode } from './hudLayout.ts';
import type { HudMode } from './hudMode.ts';
import { bloodMoonUp } from '../game/bloodMoon.ts';
import { Vitals } from './hud/Vitals.tsx';
import { Belt } from './hud/Belt.tsx';
import { Way } from './hud/Way.tsx';
import { News } from './hud/News.tsx';
import { PrizeCard, PrizeKeeper } from './hud/Prize.tsx';
import { FriendCard, FriendKeeper } from './hud/Friend.tsx';
import { CrateKeeper, CrateWon } from './hud/CrateWon.tsx';
import { WonderFound, WonderKeeper } from './hud/WonderFound.tsx';
import { ActPrompt } from './hud/ActPrompt.tsx';
import { DeathScreen } from './hud/Over.tsx';
import { Curtain } from './Curtain.tsx';
import { Crosshair } from './Crosshair.tsx';
import TouchControlsSurface from './TouchControlsSurface.tsx';
import { ControlsCardUntilSeen } from './CombatInstructions.tsx';
import { EndingSlot } from './ending/EndingSlot.tsx';
import { useHush } from './useHush.ts';
import { WordKeeper, useWords } from '../store/words.ts';
import { Coin } from './primitives/index.ts';
import { useT } from '../i18n/i18n.ts';
import DamageDirection, { DamageFlash } from './DamageDirection.tsx';
import LowHealthVignette from './LowHealthVignette.tsx';
import HeartbeatAudio from './HeartbeatAudio.tsx';
import DayNightAudio from './DayNightAudio.tsx';
import DuskWarning from './DuskWarning.tsx';
import UISounds from './UISounds.tsx';
import { BossHealthBar } from './panels/lazyPanels.ts';
import { PanelBoundary, lazySlot, onceRetrying } from '../utils/late.ts';
import { barsCome, barsDone, barsUp } from '../utils/turns.ts';
import { bonds } from '../powers/on.ts';

// The music waits for the player's first press anyway.
// The words of the stones that rise (powers/stones), where they are on.
const StoneWords = bonds.on ? lazySlot(() => import('./powers/StoneWords.tsx')) : () => null;
const MusicPlayer = lazySlot(() => import('./MusicPlayer.tsx'));

const loadLate = onceRetrying(() => import('./hudLate.ts'));
/** A piece of ui/hudLate.ts, absent until its chunk is in, and if it never comes. */
const late = (name: keyof typeof import('./hudLate.ts')) => lazySlot(() => loadLate().then((m) => ({ default: m[name] })));
const TargetFrame = late('TargetFrame');
const RadialMinimap = late('RadialMinimap');
const LandKeeper = late('LandKeeper');
const GreatBar = late('GreatBar');

const WindupChevrons = lazySlot(() => import('./WindupChevrons.tsx'));

// What the parts of play have to show here comes with their own chunks. The bar of a hold at a shrine (night/shrineHoldViews.tsx):
function HoldBarSlot() {
  const Bar = useGameStore((s) => (s.shrineHold ? s.holdViews?.Bar : null));
  return Bar ? <Bar /> : null;
}

// Who ends the night (night/lords/hud.tsx): its name, what it is and what is left of it; by day, whoever the fire shows.
function LordBarSlot() {
  const Bar = useGameStore((s) => s.lordViews?.Bar);
  return Bar ? <Bar /> : null;
}

// A mission's card (missions/hud.jsx): what was just won or woken, for a few seconds; and a run of the Ember Rift, while it lasts.
// The light of a journey between two mended places is over everything the HUD shows.
function MissionCardSlot() {
  const Card = useGameStore((s) => (s.missionCard || s.riftPowers ? s.missionViews?.Card : null));
  return Card ? <Card /> : null;
}
/** The same news as one line while there is somebody to fight (store/words.ts). */
function ToldSlot() {
  const line = useWords((w) => w.card === 'line');
  const Line = useGameStore((s) => (s.missionCard ? s.missionViews?.Told : null));
  return line && Line ? <Line /> : null;
}
function JourneySlot() {
  const Light = useGameStore((s) => s.missionViews?.Journey);
  return Light ? <Light /> : null;
}

// The pirate's map, on his sea and once he has given it (missions/hud.tsx).
function SeaMapSlot() {
  const Open = useGameStore((s) => (s.missionHere === 'maps' && s.missions?.maps?.seen === true ? s.missionViews?.SeaMap : null));
  return Open ? <Open /> : null;
}

// The ship's own lines (ship/ShipHud.tsx): how she sails. Boarding her and her wheel are ActPrompt's.
function ShipHudSlot() {
  const Hud = useGameStore((s) => (s.shipState ? s.shipViews?.Hud : null));
  return Hud ? <Hud /> : null;
}

// How to reach the kite on the watchtower, and how to fly it (travel/lookout.ts), one short line while it is wanted.
function TravelHint({ live }: { live: boolean }) {
  const word = useGameStore((s) => (live ? s.travelHint : null));
  const t = useT();
  return word ? (
    <div data-testid="travel-hint" role="status" className="travel-hint halo">{t(`kite.word.${word}`)}</div>
  ) : null;
}

// Fishing's words (fishing/hud.tsx): the line's gauge and the catch; the offer to cast is ActPrompt's.
function FishingHudSlot({ live }: { live: boolean }) {
  const views = useGameStore((s) => s.fishViews);
  const out = useGameStore((s) => s.fishing), caught = useGameStore((s) => !!s.fishCard);
  if (!views || !live) return null;
  return <PanelBoundary>{out && <views.Gauge />}{caught && <views.Card />}</PanelBoundary>;
}

// What a neighbour says of the story (night/questSpineViews.tsx).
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

type BossSystem = ComponentProps<typeof BossHealthBar> & { bossActive: boolean };
const inDragonsFight = (s: { dragonHere: boolean }) => s.dragonHere;

function GiantBarSlot() {
  const Bar = useGameStore((s) => (s.giantFight && s.missionHere === 'giant' ? s.missionViews?.Giant : null));
  return Bar ? <Bar /> : null;
}

/** The fight, under the way: a hold at a shrine, the one aimed at, the dragon; on a phone the news too, since its left edge has
 *  no room of its own. */
export const Fight = ({ bossSystem, news }: { bossSystem: BossSystem; news?: ReactNode }) => (
  <div className="fight">
    <ToldSlot />
    <HoldBarSlot />
    <LordBarSlot />
    <TargetFrame />
    <GreatBar />
    <GiantBarSlot />
    {/* Lazy and in its own boundary: the HUD never waits on it. */}
    {useGameStore(inDragonsFight) && (
      <React.Suspense fallback={null}>
        <BossHealthBar bossMaxHealth={bossSystem.bossMaxHealth} bossTier={bossSystem.bossTier} shrinesLit={bossSystem.shrinesLit || 0} />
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
  bossSystem: BossSystem;
}

/** The bars behind the title, as soon as the world stands there, until they were painted once: what the browser builds for them it has by the press on Start, when the
 *  film begins over them. Whoever presses before has them painted under the film (utils/turns.ts). */
function BehindTheTitle({ mode, children }: { mode: HudMode; children: ReactNode }) {
  const [wanted, setWanted] = useState(true);
  useLayoutEffect(() => { barsCome(); barsUp(); let here = true; void barsDone().then(() => { if (here) setWanted(false); }); return () => { here = false; }; }, []);
  return wanted && <div className="hud" data-hud={mode} aria-hidden inert>{children}</div>;
}

export function HUD({ isPointerLocked, isWorldBuilt, treasureChests, bossSystem }: HudProps) {
  const mode = useHudMode(), isAlive = useGameStore((s) => s.isAlive);
  const playing = isPointerLocked && isAlive && isWorldBuilt;
  const hush = useHush(playing, isTouchDevice());
  useLayoutEffect(() => { if (playing) barsUp(); }, [playing]);
  const news = <News max={newsMax(mode, useGameStore(inDragonsFight))} />;
  const atTitle = useGameStore((s) => !s.gameStarted);
  return (
    <>
      {atTitle && isWorldBuilt && !playing && (
        <BehindTheTitle mode={mode}>
          <Way treasureChests={treasureChests} bossSystem={bossSystem} /><Vitals /><Belt /><RadialMinimap />{isTouchDevice() && <TouchControlsSurface />}
        </BehindTheTitle>
      )}
      <AnimatePresence>
        {playing && (
          <m.div key="hud" className="hud" data-hud={mode} data-hush={hush || undefined} data-testid="hud" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
            <Way treasureChests={treasureChests} bossSystem={bossSystem}>
              <Fight bossSystem={bossSystem} news={mode === 'phone' ? news : null} />
            </Way>
            {mode === 'phone' ? null : news}
            <Vitals />
            <Belt />
            <Purse />
            <BloodTallySlot mode={mode} />
            <RadialMinimap />
            <ActPrompt />
            <WordKeeper />
            <StoneWords />
            <SpineCardSlot />
            <MissionCardSlot />
            <JourneySlot />
            <PrizeCard />
            <FriendCard />
            <WonderFound />
            <CrateWon />
            <TravelHint live={playing} />
            <FishingHudSlot live={playing} />
            <ShipHudSlot />
            <SeaMapSlot />
            {!isTouchDevice() && <ControlsCardUntilSeen />}
            <Won />
          </m.div>
        )}
      </AnimatePresence>

      <PrizeKeeper />
      <FriendKeeper />
      <WonderKeeper />
      <CrateKeeper />
      <LandKeeper />
      <DamageFlash />
      <LowHealthVignette />
      <DamageDirection />
      <WindupChevrons />
      <HeartbeatAudio />
      <DayNightAudio />
      <DuskWarning />
      <MusicPlayer />
      <UISounds />

      {!isAlive && (
        <DeathScreen onRespawn={(lifted) => {
          useGameStore.getState().respawn(lifted);
          useGameStore.getState().onPlayerDeath?.();
          requestGameLock(useGameStore.getState());
          // A finger has no lock to be granted, and the death dropped its input: without this the player rises behind PAUSED.
          if (isTouchDevice()) setActive(true);
        }} />
      )}
      <EndingSlot />

      {isPointerLocked && <Crosshair />}
      <Curtain />
    </>
  );
}
