// How a crate weapon is told: how its kind fights, and what only it does.
import { useT } from '../../i18n/i18n.ts';
import { weaponByName, TEMPER_MAX, TEMPER_STEP } from '../../game/weapons.ts';
import { useGameStore } from '../../store/useGameStore.jsx';
import { greatIn } from '../../game/wonders.ts';
import { WonderCard } from './WonderCard.tsx';
import './armsStrings.js';

/** The wonders in the player's own `name`. */
export function WeaponWonders({ name }: { name: string | null | undefined }) {
  const wonders = useGameStore((s) => s.wonders);
  return <>{greatIn(wonders, name).map(([id, tier]) => <WonderCard key={id} id={id} tier={tier} />)}</>;
}

/** What `name` does in a fight, in two or three lines; nothing for a weapon no crate holds. */
export function WeaponLines({ name, temper = 0, className = 'text-sm' }: { name: string | null | undefined; temper?: number; className?: string }) {
  const t = useT();
  const w = weaponByName(name);
  if (!w) return null;
  return (
    <div className={className}>
      <p className="text-text"><b className="font-display">{t(`arms.style.${w.style}`)}</b> {t(`arms.how.${w.style}`)}</p>
      {w.art && <p className="text-accent-raise mt-1">{t(`arms.art.${w.art}`)}</p>}
      {w.giant && <p className="text-text-muted mt-1">{t('arms.giant')}</p>}
      {w.giant && temper > 0 && <p className="text-text-muted mt-1">{t('arms.temper', { n: temper, max: TEMPER_MAX, pct: Math.round(temper * TEMPER_STEP * 100) })}</p>}
    </div>
  );
}
