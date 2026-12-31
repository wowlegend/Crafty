// WonderLook.tsx: at Mara's forge, the wonders: the places of the weapon in hand, every wonder there is, and where those not yet found are to be looked for.
// One that is known goes into any place, for coins; it stays known, so nothing is lost by changing one's mind.
import { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useGameStore } from '../../store/useGameStore.jsx';
import { useT } from '../../i18n/i18n.ts';
import { SETS_FOR, WONDERS, holds, inWeapon, sourceOf, type Wonder } from '../../game/wonders.ts';
import { ownPress } from '../../input/ownPress.ts';
import { Button, Coin, Panel } from '../primitives/index.ts';
import { WonderCard, WonderSign } from '../crates/WonderCard.tsx';
import { fromKey, nameKey } from '../crates/wonderWords.ts';
import { itemName } from '../menu/names.ts';
import type { MouseEvent } from 'react';

const keepFocus = (e: MouseEvent) => e.preventDefault();
export const knownCount = (known: Readonly<Partial<Record<Wonder, number>>>) => WONDERS.filter((w) => known[w]).length;

export function WonderLook({ onSaid }: { onSaid: (ok: boolean, text: string) => void }) {
  const t = useT();
  const { weapon, wonders, coins, putWonder } = useGameStore(useShallow((s) => ({ weapon: s.equipment.weapon, wonders: s.wonders, coins: s.coins, putWonder: s.putWonder })));
  const here = inWeapon(wonders, weapon), places = weapon ? holds(weapon) : 0;
  const [place, setPlace] = useState(() => Math.min(here.length, Math.max(0, places - 1)));
  const [look, setLook] = useState<Wonder | null>(() => here[0] ?? WONDERS.find((w) => wonders.known[w]) ?? null);
  const at = Math.min(place, places - 1), was = here[at] ?? null, name = weapon ? itemName(t, weapon) : '', tier = look ? wonders.known[look] ?? 0 : 0, inIt = !!look && here.includes(look);
  const put = (w: Wonder | null) => {
    if (!weapon) return;
    if (w && coins < SETS_FOR) { onSaid(false, t('wonder.short', { n: SETS_FOR, have: Math.floor(coins) })); return; }
    if (putWonder(weapon, w ? at : here.indexOf(look!), w) && w) onSaid(true, t('wonder.did', { name: t(nameKey(w)), weapon: name }));
  };
  return (
    <Panel variant="base" className="look wonder-look" data-testid="wonder-look">
      <div className="look-name">{weapon ? t('wonder.in', { weapon: name }) : t('wonder.title')}</div>
      {places > 0 && <div className="wonder-places">
        {Array.from({ length: places }, (_, i) => { const w = here[i]; return (
          <button key={i} type="button" className="wonder-place" aria-pressed={i === at} data-empty={w ? undefined : ''} data-testid={`wonder-place-${i}`} onMouseDown={keepFocus} onClick={() => { setPlace(i); if (w) setLook(w); }}>
            <WonderSign id={w ?? null} size={30} />{w ? t(nameKey(w)) : t('wonder.empty')}
          </button>); })}
      </div>}
      {look && tier > 0 && <WonderCard id={look} tier={tier}>{inIt && <span className="wonder-note">{t('wonder.here')}</span>}</WonderCard>}
      {look && !tier && <p className="look-text" data-testid="wonder-hint"><b>{t('wonder.unknown')}.</b> {t(fromKey(sourceOf(look)))}</p>}
      {!look && <p className="look-text">{t('wonder.none')}</p>}
      {look && tier > 0 && places > 0 && (inIt
        ? <Button variant="secondary" className="w-full" onMouseDown={keepFocus} onClick={() => put(null)} data-testid="wonder-out">{t('wonder.out')}</Button>
        : <Button size="lg" className="w-full" variant={coins >= SETS_FOR ? 'primary' : 'secondary'} onMouseDown={keepFocus} onClick={() => put(look)} data-testid="wonder-put" {...ownPress(`wonder ${look}`)}><Coin />{was ? t('wonder.swap', { name: t(nameKey(was)), n: SETS_FOR }) : t('wonder.put', { n: SETS_FOR })}</Button>)}
      <p className="wonder-note">{t('wonder.known', { n: knownCount(wonders.known), of: WONDERS.length })}</p>
      <div className="wonder-all">
        {WONDERS.map((w) => (
          <button key={w} type="button" className="wonder-one" aria-pressed={w === look} aria-label={wonders.known[w] ? t(nameKey(w)) : t('wonder.unknown')} data-unknown={wonders.known[w] ? undefined : ''} data-in={here.includes(w) ? '' : undefined}
            data-testid={`wonder-one-${w}`} onMouseDown={keepFocus} onClick={() => setLook(w)}><WonderSign id={w} size={32} /></button>
        ))}
      </div>
    </Panel>
  );
}
