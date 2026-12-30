// The flask under a thumb: there while the player is hurt, in their own shape, and has one to drink (game/flasks.ts), over the full fire's own place
// or, on a phone on its side, beside it.
import { useShallow } from 'zustand/react/shallow';
import '../../theme/fightPad.css';
import { POTION } from '../../game/flasks.ts';
import { drink } from '../../player/drink.ts';
import { useGameStore } from '../../store/useGameStore.tsx';
import { useT } from '../../i18n/i18n.ts';
import { Icon } from '../primitives/index.ts';
import { useHudMode } from '../hudLayout.ts';
import { THUMB_CLUSTER } from '../thumbCluster.ts';
import { DRINK_LOW } from './fightPad.ts';

export function DrinkPad({ live }: { live: boolean }) {
  const t = useT();
  const { n, hurt, low } = useGameStore(useShallow((s) => ({ n: s.flasks + (s.inventory?.blocks?.[POTION] ?? 0), hurt: !s.beastFormActive && (s.playerHealth < s.maxHealth * 0.8 || s.drinkingUntil > 0), low: s.playerHealth < s.maxHealth * 0.45 })));
  const at = useHudMode() === 'short' ? DRINK_LOW : THUMB_CLUSTER.drink;
  if (!live || !hurt || n < 1) return null;
  return (
    <>
      <div className="fight-pad" aria-hidden>
        <div className="fp fp-drink" data-testid="pad-drink" data-low={low || undefined} style={at}><Icon name="potion" size={28} /><b className="num">{Math.min(99, n)}</b></div>
      </div>
      <button type="button" data-touch-btn data-testid="touch-drink" aria-label={t('a11y.drink')} style={{ position: 'absolute', opacity: 0, touchAction: 'none', pointerEvents: 'auto', ...at }}
        onPointerDown={(e) => { e.preventDefault(); drink(); }} onContextMenu={(e) => e.preventDefault()} />
    </>
  );
}
