// How a crate weapon is told: its rarity as a colour and a count of cubes, how its kind fights, and what only it does.
import { RARITY_ORDER } from '../../theme/tokens.js';
import { useT } from '../../i18n/i18n.ts';
import { weaponByName, TEMPER_MAX, TEMPER_STEP, type Rarity } from '../../game/weapons.ts';
import './armsStrings.js';

const TEXT = { common: 'text-rarity-common', uncommon: 'text-rarity-uncommon', rare: 'text-rarity-rare', epic: 'text-rarity-epic', legendary: 'text-rarity-legendary', mythic: 'text-rarity-mythic' };

/** The rarity's name in its colour, and as many cubes as its place. */
export function RarityMark({ rarity, className = '' }: { rarity: Rarity; className?: string }) {
  const t = useT();
  return (
    <span className={`inline-flex items-center gap-1.5 font-bold ${TEXT[rarity]} ${className}`}>
      <span className="inline-flex gap-[3px]" aria-hidden="true">
        {RARITY_ORDER.slice(0, RARITY_ORDER.indexOf(rarity) + 1).map((r) => <i key={r} className="block w-[6px] h-[6px] bg-current" />)}
      </span>
      {t(`rarity.${rarity}`)}
    </span>
  );
}

/** What `name` does in a fight, in two or three lines; nothing for a weapon no crate holds. */
export function WeaponLines({ name, temper = 0, className = 'text-sm' }: { name: string | null | undefined; temper?: number; className?: string }) {
  const t = useT();
  const w = weaponByName(name);
  if (!w) return null;
  return (
    <div className={className}>
      <p className="text-text"><b className="font-display">{t(`arms.style.${w.style}`)}.</b> {t(`arms.how.${w.style}`)}</p>
      {w.art && <p className="text-accent-raise mt-1">{t(`arms.art.${w.art}`)}</p>}
      {w.giant && <p className="text-text-muted mt-1">{t('arms.giant')}</p>}
      {w.giant && temper > 0 && <p className="text-text-muted mt-1">{t('arms.temper', { n: temper, max: TEMPER_MAX, pct: Math.round(temper * TEMPER_STEP * 100) })}</p>}
    </div>
  );
}
