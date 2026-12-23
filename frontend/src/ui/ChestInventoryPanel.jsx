import React from 'react';
import { useGameStore } from '../store/useGameStore';
import { useT } from '../i18n/i18n.js';
import { getItemRarity } from '../data/items.js';
import { getItemSlot } from '../game/equipment.js';
import { idForBlock } from '../world/blockIds.js';
import { RARITY_ORDER } from '../theme/tokens.js';
import { Button, Icon, RarityPips, Slot } from './primitives/index.js';
import { Counter } from './menu/Counter.jsx';
import { Heading } from './menu/MenuPage.jsx';
import { itemName } from './menu/names.js';
import { ItemIcon } from './panels/itemUi';

const EMPTY = {};

// Gear first, then what is used or forged, then blocks; the rarer first within each.
const shelf = (name) => (getItemSlot(name) ? 0 : idForBlock(name) === null ? 1 : 2);
const sorted = (bag) => Object.entries(bag).filter(([, n]) => n > 0)
  .sort(([a], [b]) => shelf(a) - shelf(b) || RARITY_ORDER.indexOf(getItemRarity(b)) - RARITY_ORDER.indexOf(getItemRarity(a)));

/** The bag at the left and the chest at the right. A press moves one across, or the whole stack when that is what is asked
 *  for (or Shift is held). */
export const ChestInventoryPanel = React.memo(({ coords, onClose }) => {
  const t = useT();
  const bag = useGameStore((s) => s.inventory?.blocks) ?? EMPTY;
  const chest = useGameStore((s) => s.chests?.get?.(coords)?.inventory) ?? EMPTY;
  const transfer = useGameStore((s) => s.transferItem);
  // A friend can break the chest under this player's hands.
  const stands = useGameStore((s) => !!s.chests?.has?.(coords));
  const stood = React.useRef(stands);
  React.useEffect(() => { if (stood.current && !stands) onClose(); stood.current = stands; }, [stands, onClose]);
  const [stack, setStack] = React.useState(false);

  const side = (items, dir, heading, icon, emptyKey) => {
    const list = sorted(items);
    const all = () => { for (const [name, n] of list) transfer(coords, name, n, dir); };
    return (
      <section className="menu-col" data-testid={dir === 'to_chest' ? 'chest-bag' : 'chest-inside'}>
        <Heading note={list.length || null}><Icon name={icon} size={22} className="self-center text-accent" />{heading}</Heading>
        <div className="menu-scroll" style={{ flex: '0 1 auto' }}>
          {list.length === 0 && <p className="counter-note">{t(emptyKey)}</p>}
          <div className="bag">
            {list.map(([name, n]) => (
              <button key={name} type="button" className="bag-item" data-item={name} title={itemName(t, name)}
                aria-label={t(dir === 'to_chest' ? 'chest.put' : 'chest.take', { item: itemName(t, name), n: stack ? n : 1 })}
                onClick={(e) => transfer(coords, name, stack || e.shiftKey ? n : 1, dir)}>
                <Slot rarity={getItemRarity(name)}><ItemIcon itemName={name} size={38} /></Slot>
                {shelf(name) !== 2 && <RarityPips rarity={getItemRarity(name)} />}
                {n > 1 && <span className="bag-n">{n}</span>}
              </button>
            ))}
          </div>
        </div>
        {dir === 'from_chest' && list.length > 0 && <Button variant="primary" className="self-stretch" data-testid="chest-take-all" onClick={all}>{t('chest.takeAll')}</Button>}
        {dir === 'to_chest' && (
          <div className="flex gap-2" role="group" aria-label={t('chest.move')}>
            {[false, true].map((v) => <Button key={String(v)} variant="secondary" className="flex-1" aria-pressed={stack === v} data-testid={v ? 'chest-stack' : 'chest-one'} onClick={() => setStack(v)}>{t(v ? 'chest.moveStack' : 'chest.moveOne')}</Button>)}
          </div>
        )}
      </section>
    );
  };

  return (
    <Counter label={t('item.chest')} testId="chest-panel" closeTestId="chest-close" icon="chest-open" title={t('chest.title')} who={t('chest.who')} onClose={onClose} className="counter-even">
      {side(bag, 'to_chest', t('ui.backpack'), 'backpack', 'chest.backpackEmpty')}
      {side(chest, 'from_chest', t('chest.inside'), 'chest-open', 'chest.vaultEmpty')}
    </Counter>
  );
});
