// hud.tsx — what the missions say on screen: the card for a moment (a power won, a guardian up) and the next step, which
// leads the quest tracker's line while the player is on a mission's ground. Both mount through the boot chunk's slots.
import React, { useEffect, useState } from 'react';
import { useGameStore } from '../store/useGameStore';
import { m } from 'framer-motion';
import { Sparks } from '../ui/title/Flame.jsx';
import { useT, type Line } from '../i18n/i18n.ts';
import { Icon, Key } from '../ui/primitives/index.ts';
import { useHudMode } from '../ui/hudLayout.ts';
import { onTap } from '../input/touchTap.ts';
import { missionRuns } from './live.ts';
import { RiftFlash } from './rift/hud.tsx';
import type { CardId } from './types.ts';

const CARD_MS = 9000;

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

export function MissionCard() {
  const t = useT();
  const card = useGameStore((s) => s.missionCard);
  // Another adventure's news waits for whoever is in the giant's fight, and not for a friend across the land.
  // And any of it waits for what a villager is saying, read at the same place, and for a film, which hides it.
  const waits = useGameStore((s) => !!s.spineCard || !!s.missionShot || (!!s.giantFight && s.missionHere === 'giant' && !card?.id.startsWith('mission.giant')));
  const shown = waits ? null : card;
  useEffect(() => {
    if (!shown) return undefined;
    const id = setTimeout(() => {
      if (useGameStore.getState().missionCard === shown) useGameStore.setState({ missionCard: null });
    }, CARD_MS);
    return () => clearTimeout(id);
  }, [shown]);
  if (!shown) return <RiftFlash />;
  if (shown.grand) return <><RiftFlash /><GrandCard key={shown.at} id={shown.id as CardId} prize={shown.prize} /></>;
  return (
    <>
      <RiftFlash />
      <div data-testid="mission-card" data-mission-card={shown.id} className="earned">
        {shown.over && <small>{t(shown.over, shown.vars)}</small>}
        <h3>{t(shown.title ?? shown.id, shown.vars)}</h3>
        <p>{t(shown.text ?? `${shown.id as CardId}.text`, shown.vars)}</p>
      </div>
    </>
  );
}

/** A card for the few moments a player tells of afterwards (`grand`): a line of light across the sky over the fight, with
 *  the game going on under it. */
function GrandCard({ id, prize }: { id: CardId; prize?: Line }) {
  const t = useT();
  return (
    <m.div data-testid="mission-card" data-mission-card={id} data-grand
      className="pointer-events-none absolute inset-x-0 top-[19%] z-30 text-center max-sm:top-[27%]"
      initial={{ opacity: 0 }} animate={{ opacity: [0, 1, 1, 0] }} transition={{ duration: CARD_MS / 1000, times: [0, 0.05, 0.9, 1] }}>
      <Sparks n={16} rise={150} spread={260} className="absolute inset-x-0 bottom-2 top-0" />
      <div className="relative py-3" style={{ background: 'linear-gradient(90deg, transparent, rgb(var(--ui-ink) / 0.74) 24%, rgb(var(--ui-ink) / 0.74) 76%, transparent)' }}>
        <div className="mx-auto h-px w-3/5" style={{ background: 'linear-gradient(90deg, transparent, rgb(var(--ui-accent)), transparent)' }} />
        <div className="px-4 pt-2 font-display font-bold text-accent-raise" style={{ fontSize: 'clamp(29px, 4.6vw, 60px)', lineHeight: 1.05, textShadow: '0 2px 0 rgb(66 26 8 / 0.7), 0 0 34px rgb(var(--ui-ember) / 0.6)' }}>{t(id)}</div>
        <div className="mx-auto max-w-[36em] px-4 pb-2 pt-1 text-md text-text" style={{ textWrap: 'balance' }}>{t(`${id}.text`)}</div>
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
    <button type="button" data-touch-btn data-testid="sea-map-open" className="sea-map cut" aria-label={t('maps.chart.title')} {...onTap(() => useGameStore.getState().setShowSeaMap(true))}>
      <Icon name="map" size={22} />{t('maps.chart.open')}
    </button>
  );
}
