// hud.tsx — what the missions say on screen: the card for a moment (a power won, a guardian up) and the next step, which
// leads the quest tracker's line while the player is on a mission's ground. Both mount through the boot chunk's slots.
import React, { useEffect, useState } from 'react';
import { useGameStore } from '../store/useGameStore';
import { m } from 'framer-motion';
import { Sparks } from '../ui/title/Flame.jsx';
import { useT, type Line } from '../i18n/i18n.ts';
import { Icon, Key } from '../ui/primitives/index.ts';
import { useHudMode } from '../ui/hudLayout.ts';
import { setActive } from '../input/inputState.ts';
import { onTap } from '../input/touchTap.ts';
import { measured, useWords } from '../store/words.ts';
import type { GameState } from '../store/gameState.ts';
import { missionRuns } from './live.ts';
import { RiftFlash } from './rift/hud.tsx';
import type { CardId } from './types.ts';

/** The light a player goes through between two mended places (mend/ring.ts), with the name of where they are going. */
export function Journey() {
  const t = useT();
  const to = useGameStore((s) => s.journey?.to);
  const [kept, setKept] = useState<Line | null>(null);
  useEffect(() => {
    if (to) { setKept(to); return undefined; }
    const id = setTimeout(() => setKept(null), 700);
    return () => clearTimeout(id);
  }, [to]);
  return kept && <div className="journey" data-away={to ? undefined : ''} data-testid="journey"><h3>{t(kept)}</h3></div>;
}

/** What was just won or woken. How long it stands, and whether it does (a fight, somebody's words, a film), is store/words.ts's to say. */
export function MissionCard() {
  const t = useT();
  const card = useGameStore((s) => s.missionCard);
  const whole = useWords((w) => w.card === 'whole');
  if (!card || !whole) return <RiftFlash />;
  if (card.grand) return <><RiftFlash /><GrandCard key={card.at} card={card} /></>;
  return (
    <>
      <RiftFlash />
      <div ref={measured(card)} data-testid="mission-card" data-mission-card={card.id} className="earned">
        {card.over && <small>{t(card.over, card.vars)}</small>}
        <h3>{t(card.title ?? card.id, card.vars)}</h3>
        <p>{t(card.text ?? `${card.id as CardId}.text`, card.vars)}</p>
      </div>
    </>
  );
}

/** The same news while there is somebody to fight: its name alone, under the compass. */
export function ToldLine() {
  const t = useT();
  const card = useGameStore((s) => s.missionCard);
  return card && <div data-testid="told-line" className="told-line halo">{t(card.title ?? card.id, card.vars)}</div>;
}

/** A card for the few moments a player tells of afterwards (`grand`): a line of light across the sky over the fight, with
 *  the game going on under it. */
function GrandCard({ card }: { card: NonNullable<GameState['missionCard']> }) {
  const t = useT(), id = card.id as CardId, { prize } = card;
  return (
    <m.div ref={measured(card)} data-testid="mission-card" data-mission-card={id} data-grand
      className="pointer-events-none absolute inset-x-0 top-[19%] z-30 text-center max-sm:top-[27%]"
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.45 }}>
      <Sparks n={16} rise={150} spread={260} className="absolute inset-x-0 bottom-2 top-0" />
      <div className="relative py-3" style={{ background: 'linear-gradient(90deg, transparent, rgb(var(--ui-ink) / 0.74) 24%, rgb(var(--ui-ink) / 0.74) 76%, transparent)' }}>
        <div className="mx-auto h-px w-3/5" style={{ background: 'linear-gradient(90deg, transparent, rgb(var(--ui-accent)), transparent)' }} />
        <div className="px-4 pt-2 font-display font-bold text-accent-raise" style={{ fontSize: 'clamp(29px, 4.6vw, 60px)', lineHeight: 1.05, textShadow: '0 2px 0 rgb(66 26 8 / 0.7), 0 0 34px rgb(var(--ui-ember) / 0.6)' }}>{t(id, card.vars)}</div>
        <div className="mx-auto max-w-[36em] px-4 pb-2 pt-1 text-md text-text" style={{ textWrap: 'balance' }}>{t(`${id}.text`, card.vars)}</div>
        {prize && <div data-testid="card-prize" className="mx-auto flex max-w-[36em] items-center justify-center gap-3 px-4 pb-2 text-lg font-bold text-rarity-legendary" style={{ textWrap: 'balance' }}><Icon name="crown" size={44} className="shrink-0" />{t(prize)}</div>}
        <div className="mx-auto h-px w-3/5" style={{ background: 'linear-gradient(90deg, transparent, rgb(var(--ui-accent)), transparent)' }} />
      </div>
    </m.div>
  );
}

/** The mission's next step. The step can turn on a dug wall, which is no store key of its own, so it is
 *  asked again when the blocks change. */
export function MissionObjective() {
  const t = useT();
  const id = useGameStore((s) => s.missionHere);
  const key = useGameStore((s) => (s.missionHere && s.worldBlocks ? missionRuns()[s.missionHere]?.goal?.() : null));
  const [kept] = useState((): { key: Line | null } => ({ key: null }));
  if (key) kept.key = key;
  const line = key || kept.key;
  if (!id || !line) return null;
  return (
    <span data-testid="mission-objective" data-mission-goal={line}>{t(line)}</span>
  );
}

/** The way to the pirate's map on his sea (ui/SeaMapPanel.tsx): the key that opens it, or on touch a button that does. */
export function SeaMapButton() {
  const t = useT();
  if (useHudMode() === 'keys') return <div data-testid="sea-map-open" className="sea-map halo"><Key>M</Key>{t('maps.chart.open')}</div>;
  return (
    <button type="button" data-touch-btn data-testid="sea-map-open" className="sea-map cut" aria-label={t('maps.chart.title')} {...onTap(() => { useGameStore.getState().setShowSeaMap(true); setActive(false); })}>
      <Icon name="map" size={22} />{t('maps.chart.open')}
    </button>
  );
}
