import { useGameStore } from '../store/useGameStore.jsx';
import { create } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import { useVitality } from './useVitality.ts';
import React, { useEffect, useRef } from 'react';
import { m, AnimatePresence, useIsPresent } from 'framer-motion';
import { GameMethods } from '../GameMethods.ts';
import { useT } from '../i18n/i18n.ts';
import { useWords } from '../store/words.ts';
import { EVENTS, emit } from '../game/eventBus.ts';

interface Gain { id: number; amount: number }
interface LevelGained { id: number; level: number }

/** What was just won and is still to be shown: read by the pieces that show it. */
const NONE: readonly LevelGained[] = [];
const useWon = create<{ gains: Gain[]; levels: LevelGained[] }>()(() => ({ gains: [], levels: [] }));
let nextId = 0;

/** Watches the experience and the level for the page's life; the store does the sums (store/hero.ts). */
export function useSimpleExperience() {
  const { level, totalXP } = useGameStore(useShallow((s) => ({ level: s.level, totalXP: s.totalXP })));
  const hadXP = useRef(totalXP), wasLevel = useRef(level);

  useEffect(() => {
    const amount = totalXP - hadXP.current;
    hadXP.current = totalXP;
    if (amount <= 0) return;
    const id = nextId++;
    useWon.setState((w) => ({ gains: [...w.gains, { id, amount }] }));
    setTimeout(() => useWon.setState((w) => ({ gains: w.gains.filter((g) => g.id !== id) })), 3000);
  }, [totalXP]);

  useEffect(() => {
    if (level > wasLevel.current) {
      useWon.setState((w) => ({ levels: [...w.levels, { id: nextId++, level }] }));
      emit(EVENTS.levelUp, level);
    }
    wasLevel.current = level;
    // The quests hear of a loaded world's level too, or its two level feats would never be given.
    useGameStore.getState().onLevelChanged?.(level);
  }, [level]);

  useEffect(() => {
    // For what grants through GameMethods.
    GameMethods.grantXP = (amount, reason) => useGameStore.getState().grantXP(amount, reason);
    return () => useWon.setState({ gains: [], levels: [] });
  }, []);
}

/** What goes on by itself in the hero, drawn by nobody: a piece of its own, so that a kill's XP redraws this nothing and not the whole screen. */
export function HeroUpkeep() {
  useSimpleExperience();
  useVitality();
  return null;
}

/** The XP and the level just won, over the fight. */
export const Won = () => {
  // As the HUD fades away it keeps what it had: a level won in that moment waits for the way back.
  const now = useWon(), here = useIsPresent(), last = useRef(now);
  if (here) last.current = now;
  const { gains, levels } = last.current;
  // The story's words stand where the level does, and it can wait.
  const card = useGameStore((s) => !!s.missionCard), says = useGameStore((s) => !!s.spineCard);
  const words = useWords((w) => w.taken || (card && w.card === 'whole') || (says && w.says === 'whole'));
  return <>
    <SimpleXPGainVisual xpGains={gains} />
    <SimpleLevelUpEffect levelUpEffects={words ? NONE : levels} onEffectComplete={(id) => useWon.setState((w) => ({ levels: w.levels.filter((l) => l.id !== id) }))} />
  </>;
};

/** What was just earned, over the belt: the gains still in the air as one number, so a cleared pack is one line. */
export const SimpleXPGainVisual = ({ xpGains }: { xpGains: readonly Gain[] }) => {
  const t = useT();
  const sum = xpGains.reduce((n, g) => n + g.amount, 0);
  const last = xpGains.at(-1);
  return (
    <AnimatePresence>
      {last && (
        <m.div key="gain" data-testid="xp-gain" className="gain halo" style={{ x: '-50%' }} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -14 }} transition={{ duration: 0.22 }}>
          <m.span key={last.id} style={{ display: 'inline-block' }} initial={{ scale: 1.25 }} animate={{ scale: 1 }} transition={{ duration: 0.18 }}>{t('notice.xp', { n: sum })}</m.span>
        </m.div>
      )}
    </AnimatePresence>
  );
};

/** A level gained: its number over the fight, a moment, and gone. One at a time; two levels at once show the last. */
export const SimpleLevelUpEffect = ({ levelUpEffects, onEffectComplete }: { levelUpEffects: readonly LevelGained[]; onEffectComplete?: (id: number) => void }) => {
  const last = levelUpEffects.at(-1);
  return <AnimatePresence>{last && <LevelUp key={last.id} level={last.level} onDone={() => levelUpEffects.forEach((e) => onEffectComplete?.(e.id))} />}</AnimatePresence>;
};

function LevelUp({ level, onDone }: { level: number; onDone: () => void }) {
  const t = useT();
  const done = useRef(onDone);
  done.current = onDone;
  // Opening a panel takes the whole HUD away. A level that has been on screen is told then too, or it would play again from
  // the start on the way back; one won behind a panel has not been, and still gets its moment.
  useEffect(() => () => done.current(), []);
  return (
    <m.div data-testid="level-up" className="levelup" initial={{ opacity: 0, scale: 1.18 }} animate={{ opacity: [0, 1, 1, 0], scale: [1.18, 1, 1, 0.99] }}
      transition={{ duration: 2.8, times: [0, 0.1, 0.8, 1], ease: 'easeOut' }} onAnimationComplete={() => done.current()}>
      <div className="levelup-n">{t('hud.levelReached', { level })}</div>
      <div className="levelup-rule" />
    </m.div>
  );
}
