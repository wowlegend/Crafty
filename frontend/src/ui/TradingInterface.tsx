import React, { useState, type ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useGameStore } from '../store/useGameStore.jsx';
import type { GameState } from '../store/gameState.ts';
import { useGameSounds } from '../audio/SoundManager.jsx';
import { Button, RarityPips, Slot, Coin } from './primitives/index.ts';
import { inSession, leadsWorld } from '../net/role.ts';
import { useT } from '../i18n/i18n.ts';
import { getItemRarity, type ItemName } from '../data/items.ts';
import { consumeEffect } from '../game/consumables.ts';
import { sellable } from '../game/merchant.ts';
import { spares, CRATE_PRICE } from '../game/crates.ts';
import './crates/armsStrings.ts';
import { Counter, type Said } from './menu/Counter.tsx';
import { Heading } from './menu/MenuPage.jsx';
import { itemName } from './menu/names.ts';
import { useRest } from './menu/useRest.ts';
import { entityName } from '../game/creatureName.ts';
import { ItemIcon } from './panels/itemUi.tsx';

/** What the merchant sells. The coins come from surviving nights; what they buy is drunk from the bag. */
const WARES: readonly { item: ItemName; cost: number }[] = [{ item: 'Health Potion', cost: 12 }, { item: 'Mana Potion', cost: 10 }];

function Ware({ item, note, price, have, short = false, children, testId }: {
  item: string; note?: string | null; price: number; have: number; short?: boolean; children: ReactNode; testId: string;
}) {
  const t = useT();
  const rarity = getItemRarity(item);
  return (
    <div className="cut lit-row ware" data-testid={testId}>
      <Slot rarity={rarity} className="w-16"><ItemIcon itemName={item} size={40} />{have > 0 && <span className="bag-n">{have}</span>}</Slot>
      <span className="offer-name"><b>{itemName(t, item)}</b><RarityPips rarity={rarity} />{note && <small>{note}</small>}</span>
      <span className={`ware-price ${short ? 'ware-short' : ''}`}><Coin size={24} />{price}</span>
      <span className="ware-do">{children}</span>
    </div>
  );
}

/** The merchant's counter: potions for coins at the left, and at the right what the night dropped, bought for coins
 *  (game/merchant.js). Mined blocks buy nothing here. */
export const TradingInterface = React.memo(({ villager, onClose }: { villager: GameState['selectedVillager']; onClose: () => void }) => {
  const t = useT();
  const s = useGameStore(useShallow((g) => ({ coins: g.coins || 0, inventory: g.inventory, sellToMerchant: g.sellToMerchant, sellSpareWeapon: g.sellSpareWeapon, gift: g.crates.gift, equipment: g.equipment, spendCoins: g.spendCoins, addToInventory: g.addToInventory, maxHealth: g.maxHealth })));
  const { playPickup } = useGameSounds();
  const [said, setSaid] = useState<Said | null>(null);
  const [asking, setAsking] = useState<string | null>(null); // the prized weapon whose Sell was pressed
  // A row that sold its last leaves, and the next one's Sell comes up under the same press.
  const [rests, rest] = useRest();
  const resting = rests.has('sell');
  const say = (ok: boolean, text: string) => setSaid((was) => ({ n: (was?.n ?? 0) + 1, ok, text }));

  const buy = ({ item, cost }: (typeof WARES)[number]) => {
    if (!s.spendCoins(cost)) { say(false, t('forge.short', { list: t('forge.held', { need: cost, item: t('forge.coins'), have: s.coins }) })); return; }
    s.addToInventory(item, 1);
    playPickup();
    say(true, t('trade.bought', { item: itemName(t, item), price: cost }));
  };
  const sell = (row: ReturnType<typeof sellable>[number], n: number) => {
    let sold = 0;
    while (sold < n && s.sellToMerchant(row.item)) sold++;
    if (!sold) return;
    if (sold === row.have) rest('sell');
    playPickup();
    say(true, sold === 1 ? t('merchant.sold', { item: itemName(t, row.item), price: row.price }) : t('trade.soldMany', { n: sold, item: itemName(t, row.item), price: sold * row.price }));
  };
  const sellSpare = (row: ReturnType<typeof spares>[number]) => {
    if (row.prized && asking !== row.name) { setAsking(row.name); rest('sell'); return; }
    setAsking(null);
    if (!s.sellSpareWeapon(row.name, inSession() && !leadsWorld())) return;
    if (row.have === 1) rest('sell');
    playPickup();
    say(true, t('merchant.sold', { item: itemName(t, row.name), price: row.price }));
  };
  const seeCrates = () => {
    const g = useGameStore.getState();
    g.setShowTradingInterface(false);
    g.setSelectedVillager(null);
    g.setShowCrates(true);
  };
  const drops = sellable(s);
  const arms = spares(s);
  const name = villager ? entityName(t, villager) : t('trade.title');

  return (
    <Counter label={name} testId="trade-panel" icon="coins" title={name} who={t('trade.who')}
      coins={s.coins} coinsTestId="trade-coins" said={said} saidTestId="trade-message" onClose={onClose} className="counter-even">
      <section className="menu-col">
        <Heading>{t('trade.wares')}</Heading>
        <div className="menu-scroll counter-list">
          <div className="cut lit-row ware" data-testid="merchant-crates">
            <Slot rarity="legendary" className="w-16"><ItemIcon itemName="Weapon Crate" size={44} /></Slot>
            <span className="offer-name"><b>{t('crate.title')}</b><small>{t(s.gift ? 'crate.bram' : 'crate.bramMore')}</small></span>
            <span className="ware-price">{!s.gift && <><Coin size={24} />{CRATE_PRICE}</>}</span>
            <span className="ware-do"><Button onClick={seeCrates} data-testid="merchant-see-crates">{t('crate.see')}</Button></span>
          </div>
          {WARES.map((w) => {
            const fx = consumeEffect(w.item);
            return (
              <Ware key={w.item} item={w.item} price={w.cost} short={s.coins < w.cost} have={s.inventory?.blocks?.[w.item] || 0} testId={`merchant-ware-${w.item}`} note={fx?.heal ? t('look.heals', { n: Math.round(fx.heal * s.maxHealth) }) : fx?.mana ? t('look.mana', { n: fx.mana }) : null}>
                <Button variant={s.coins >= w.cost ? 'primary' : 'secondary'} aria-disabled={s.coins < w.cost} data-testid={`merchant-buy-${w.item}`} aria-label={`${t('forge.buy')}: ${itemName(t, w.item)}`} onClick={() => buy(w)}>{t('forge.buy')}</Button>
              </Ware>
            );
          })}
        </div>
      </section>
      <section className="menu-col" data-testid="merchant-sell">
        <Heading>{t('trade.yours')}</Heading>
        <div className="menu-scroll counter-list">
          {drops.length === 0 && arms.length === 0 && <p className="counter-note">{t('merchant.nothingToSell')}</p>}
          {arms.map((row) => (
            <Ware key={row.name} item={row.name} price={row.price} have={row.have} testId={`merchant-spare-${row.name}`} note={asking === row.name ? t('trade.sure') : null}>
              {asking === row.name && <Button variant="secondary" resting={resting} data-testid="merchant-spare-yes" onClick={() => sellSpare(row)}>{t('trade.yes')}</Button>}
              {asking === row.name
                ? <Button key="sell" variant="secondary" resting={resting} onClick={() => setAsking(null)}>{t('forge.no')}</Button>
                : <Button key="sell" variant="secondary" resting={resting} aria-label={`${t('merchant.sellOne')}: ${itemName(t, row.name)}`} onClick={() => sellSpare(row)}>{t('merchant.sell')}</Button>}
            </Ware>
          ))}
          {drops.map((row) => (
            <Ware key={row.item} item={row.item} price={row.price} have={row.have} testId={`merchant-sell-${row.item}`}>
              <Button variant="secondary" resting={resting} data-testid={`merchant-sell-buy-${row.item}`} aria-label={`${t('merchant.sellOne')}: ${itemName(t, row.item)}`} onClick={() => sell(row, 1)}>{t('merchant.sell')}</Button>
              {row.have > 1 && <Button variant="secondary" resting={resting} data-testid={`merchant-sell-all-${row.item}`} aria-label={`${t('trade.sellAll')}: ${itemName(t, row.item)}`} onClick={() => sell(row, row.have)}>{t('trade.sellAll')}</Button>}
            </Ware>
          ))}
        </div>
      </section>
    </Counter>
  );
});
