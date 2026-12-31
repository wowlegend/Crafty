// WonderCard.tsx: a wonder shown: its sign in gold, its name and how great it is, and what it does in a line. On what a crate held, on a weapon looked at,
// and at Mara's forge.
import type { ReactNode } from 'react';
import { useT } from '../../i18n/i18n.ts';
import { WONDER_MOST, type Wonder } from '../../game/wonders.ts';
import { TIER_NUMERAL } from '../relicText.ts';
import { SIGNS, nameKey, whatKey } from './wonderWords.ts';
import './wonders.css';

export const WonderSign = ({ id, size = 34 }: { id: Wonder | null; size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {id ? <path d={SIGNS[id]} /> : <path d="M12 6v12M6 12h12" />}
  </svg>
);
export const WonderPips = ({ tier }: { tier: number }) => <span className="wonder-pips" aria-hidden>{Array.from({ length: WONDER_MOST }, (_, i) => <i key={i} data-on={i < tier || undefined} />)}</span>;
/** `tier`: how great, from 1; the pips show it of WONDER_MOST. */
export function WonderCard({ id, tier, children, className = '' }: { id: Wonder; tier: number; children?: ReactNode; className?: string }) {
  const t = useT();
  return (
    <div className={`wonder ${className}`} data-testid="wonder" data-wonder={id} data-tier={tier}>
      <i className="wonder-sign"><WonderSign id={id} /></i>
      <div className="wonder-text">
        <b>{t(nameKey(id))}{tier > 1 && ` ${TIER_NUMERAL[tier]}`}<WonderPips tier={tier} /></b>
        <span>{t(whatKey(id))}</span>
        {children}
      </div>
    </div>
  );
}
