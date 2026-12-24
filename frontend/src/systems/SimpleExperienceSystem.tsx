import { useGameStore } from '../store/useGameStore.jsx';
import { useShallow } from 'zustand/react/shallow';
import React, { useState, useEffect, useRef } from 'react';
import { m, AnimatePresence } from 'framer-motion';
import { GameMethods } from '../GameMethods.ts';
import { xpForLevel } from '../game/progression.ts';
import { useT } from '../i18n/i18n.ts';
import { EVENTS, emit } from '../game/eventBus.ts';

interface Gain { id: number; amount: number; reason: string; timestamp: number }
export interface LevelGained { id: number; level: number; timestamp: number }

// Simple Experience System - No Runtime Errors
export const useSimpleExperience = () => {
  const { level, currentXP, totalXP } = useGameStore(useShallow((s) => ({
    level: s.level, currentXP: s.currentXP, totalXP: s.totalXP,
  })));
  const [xpGains, setXpGains] = useState<Gain[]>([]);
  const [levelUpEffects, setLevelUpEffects] = useState<LevelGained[]>([]);
  const xpGainId = useRef(0);
  const levelUpId = useRef(0);
  const prevTotal = useRef(totalXP);
  const prevLevel = useRef(level);

  // XP-gain floating VFX: fire on any totalXP increase (the store does the math).
  useEffect(() => {
    const delta = totalXP - prevTotal.current;
    prevTotal.current = totalXP;
    if (delta > 0) {
      const gain = { id: xpGainId.current++, amount: delta, reason: 'XP', timestamp: Date.now() };
      setXpGains((prev) => [...prev, gain]);
      setTimeout(() => setXpGains((prev) => prev.filter((g) => g.id !== gain.id)), 3000);
    }
  }, [totalXP]);

  // Level-up VFX + sound.
  useEffect(() => {
    if (level > prevLevel.current) {
      prevLevel.current = level;
      setLevelUpEffects((prev) => [...prev, { id: levelUpId.current++, level, timestamp: Date.now() }]);
      emit(EVENTS.levelUp, level);
    } else {
      prevLevel.current = level;
    }
    // B6c: tell the quest system the level, so the two level achievements can unlock. Deliberately OUTSIDE
    // the increase-only branch: a save loaded at level 7 arrives as a 1 -> 7 change and must retroactively
    // unlock 'Rising Star', which an increase-only VFX gate would also catch, but a future refactor of that
    // branch must not silently take the achievement with it. Rare transition, so no Game-Loop-Isolation
    // concern. Optional-call because the quest log may not have mounted yet on the very first tick.
    useGameStore.getState().onLevelChanged?.(level);
  }, [level]);

  // Legacy bridge: consumers that call GameMethods.grantXP route to the store action.
  useEffect(() => {
    GameMethods.grantXP = (amount, reason) => useGameStore.getState().grantXP(amount, reason);
  }, []);

  const addExperience = (amount: number, reason = 'Action') => useGameStore.getState().grantXP(amount, reason);

  return {
    playerLevel: level,
    currentXP,
    totalXP,
    xpRequired: xpForLevel(level),
    xpProgress: (currentXP / xpForLevel(level)) * 100,
    xpGains,
    levelUpEffects,
    addExperience,
    setLevelUpEffects,
  };
};

/** What was just earned, over the belt: the gains still in the air as one number, so a cleared pack is one line. */
export const SimpleXPGainVisual = ({ xpGains }: { xpGains: readonly Pick<Gain, 'id' | 'amount'>[] }) => {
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
export const SimpleLevelUpEffect = ({ levelUpEffects, onEffectComplete }: { levelUpEffects: readonly Pick<LevelGained, 'id' | 'level'>[]; onEffectComplete?: (id: number) => void }) => {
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
