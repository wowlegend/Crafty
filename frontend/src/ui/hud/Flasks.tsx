// The three flasks beside the health, with their key: one that is full is lit, and they beat while the player is badly hurt and has one to drink.
// Under a thumb the same row is a button of its own (ui/touch/DrinkPad.tsx).
import React from 'react';
import { useShallow } from 'zustand/react/shallow';
import { FLASK, POTION } from '../../game/flasks.ts';
import { useT } from '../../i18n/i18n.ts';
import { useGameStore } from '../../store/useGameStore.tsx';
import { Icon, Key } from '../primitives/index.ts';
import { keyName, usePad } from '../../input/pad.ts';

const PIPS = Array.from({ length: FLASK.most }, (_, i) => i);
export const Flasks = React.memo(function Flasks({ keys }: { keys: boolean }) {
  const t = useT(), pad = usePad();
  const { n, potions, low, drinking } = useGameStore(useShallow((s) => ({
    n: s.flasks, potions: s.inventory?.blocks?.[POTION] ?? 0, low: s.isAlive && !s.beastFormActive && s.playerHealth / s.maxHealth < 0.45, drinking: s.drinkingUntil > 0,
  })));
  return (
    <div className="flasks" data-testid="flasks" data-low={low && (n > 0 || potions > 0)} data-drinking={drinking} role="meter" aria-label={t('hud.flasks')} aria-valuenow={n} aria-valuemin={0} aria-valuemax={FLASK.most}>
      {PIPS.map((i) => <span key={i} className="flask" data-full={i < n}><Icon name="potion" size={20} /></span>)}
      {n === 0 && potions > 0 && <span className="flask-more num halo">+{potions}</span>}
      {keys && (pad ? <Key pad="r3" /> : <b className="flask-key halo">{keyName('Z')}</b>)}
    </div>
  );
});
