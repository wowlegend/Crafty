// PlusLook.tsx: at Mara's forge, the weapon in hand made stronger, one + at a time, for coins (game/plus.ts). The place for what a strong player's nights pay.
import type { MouseEvent } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useGameStore } from '../../store/useGameStore.jsx';
import { useT } from '../../i18n/i18n.ts';
import { getItemRarity } from '../../data/items.ts';
import { ownPress } from '../../input/ownPress.ts';
import { getWeaponBaseDamage } from '../../game/equipment.ts';
import { playerBlow } from '../../combat/damage.ts';
import { nextPlus, plusOf } from '../../game/plus.ts';
import { inSession, leadsWorld } from '../../net/role.ts';
import { TEMPER_MAX } from '../../game/weapons.ts';
import { Button, Coin, Icon, Panel, RarityPips, Slot } from '../primitives/index.ts';
import { PriceChip } from '../menu/Counter.tsx';
import { itemName } from '../menu/names.ts';
import { Plus } from '../crates/weaponText.tsx';
import { ItemIcon } from './itemUi.tsx';

/** In a friend's world, whose dark it is. */
const away = () => inSession() && !leadsWorld();
const keepFocus = (e: MouseEvent) => e.preventDefault();
const useIt = () => useGameStore(useShallow((s) => ({ weapon: s.equipment.weapon, tempers: s.weaponTemper, dark: s.dark, coins: Math.max(0, Math.floor(s.coins) || 0), strengthen: s.strengthen, blow: playerBlow(s) })));

/** The weapon in hand, and what the next + costs. */
export function PlusRow({ on, onLook }: { on: boolean; onLook: () => void }) {
  const t = useT(), { weapon, tempers, dark, coins } = useIt(), next = nextPlus(tempers, dark, weapon, away()), rarity = weapon ? getItemRarity(weapon) : 'common';
  return (
    <button type="button" className="cut lit-row offer" aria-pressed={on} data-testid="forge-plus" onMouseDown={keepFocus} onClick={onLook}>
      <Slot rarity={rarity} className="w-14">{weapon && <ItemIcon itemName={weapon} size={36} />}</Slot>
      <span className="offer-name"><b>{weapon ? <>{itemName(t, weapon)} <Plus name={weapon} /></> : t('plus.bare')}</b>{weapon && <RarityPips rarity={rarity} />}</span>
      <span className="offer-price">{next && <PriceChip item="coins" need={next.price} have={coins} />}</span>
    </button>
  );
}

export function PlusLook({ onSaid }: { onSaid: (ok: boolean, text: string) => void }) {
  const t = useT(), { weapon, tempers, dark, coins, strengthen, blow } = useIt();
  if (!weapon) return <Panel variant="base" className="look" data-testid="plus-look"><p className="look-text">{t('plus.bare')}</p></Panel>;
  const next = nextPlus(tempers, dark, weapon, away()), plus = plusOf(tempers, weapon), rarity = getItemRarity(weapon), name = itemName(t, weapon), pays = !!next && coins >= next.price;
  const gives = (n: number) => getWeaponBaseDamage(weapon, { [weapon]: n }), then = next ? Math.round(blow + gives(next.to) - gives(plus)) : 0;
  const press = () => {
    if (!next) return;
    if (!strengthen(weapon, away())) { onSaid(false, t('plus.short', { n: next.price, have: coins })); return; }
    onSaid(true, t('plus.done', { name, n: next.to }));
  };
  return (
    <Panel variant="base" className="look" data-testid="plus-look">
      <div key={plus} className={`look-art plus-art text-rarity-${rarity}`}><ItemIcon itemName={weapon} size={110} /></div>
      <div className="look-name">{name} <Plus name={weapon} /></div>
      <div className={`look-kind text-rarity-${rarity}`}><RarityPips rarity={rarity} />{t(`rarity.${rarity}`)}</div>
      <p className="look-text">{t('plus.says')}</p>
      {next && <div className="stats"><div data-testid="plus-blow">
        <Icon name="sword" size={18} className="text-stat-atk" /><span>{t('stat.physicalHit')}</span>
        <span className="tabular-nums"><b>{Math.round(blow)}</b><Icon name="arrow-right" size={14} className="inline mx-1" /><b className="stat-up">{then}</b></span>
      </div></div>}
      {next
        ? <Button variant={pays ? 'primary' : 'secondary'} size="lg" className="w-full" onMouseDown={keepFocus} onClick={press} data-testid="plus-buy" {...ownPress(`plus ${weapon} ${next.to}`)}><Coin />{next.price} · {t('plus.do', { n: next.to })}</Button>
        : <p className="look-text text-accent-raise" data-testid="plus-most">{t(plus >= TEMPER_MAX ? 'plus.end' : away() ? 'plus.away' : 'plus.most')}</p>}
      <p className="look-text text-text-muted">{t('plus.other')}</p>
    </Panel>
  );
}
