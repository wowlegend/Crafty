import React from 'react';
import { useShallow } from 'zustand/react/shallow';
import { atTheEar } from '../../audio/atTheEar.ts';
import { GameMethods } from '../../GameMethods.ts';
import { useGameStore } from '../../store/useGameStore.jsx';
import { useT, type Line } from '../../i18n/i18n.ts';
import { isTouchDevice } from '../../input/touchDevice.ts';
import { Button, Icon, Panel, RarityPips, Slot, Coin } from '../primitives/index.ts';
import { ItemIcon } from '../panels/itemUi.tsx';
import { getItemRarity, held, CURRENCY_KEYS, type BagKey, type BlockKey, type ItemName } from '../../data/items.ts';
import { RARITY_ORDER } from '../../theme/tokens.ts';
import { getItemSlot, getWeaponBaseDamage } from '../../game/equipment.ts';
import { mindOf, playerBlow } from '../../combat/damage.ts';
import { QUICK_SHARE, castOf } from '../../powers/elements.ts';
import { spellLabelKey } from '../../input/spellPicker.js';
import { CRATE } from '../../game/crates.ts';
import { idForBlock } from '../../world/blockIds.ts';
import { isConsumable, consumeEffect } from '../../game/consumables.ts';
import type { GameState, Slot as WornSlot } from '../../store/gameState.ts';
import type { IconName } from '../primitives/Icon.tsx';
import { MenuPage, Heading } from './MenuPage.jsx';
import { HeroPicker } from './HeroPicker.tsx';
import { ItemLook } from './ItemLook.tsx';
import { itemName } from './names.ts';
import { useRest } from './useRest.ts';

const WORN = [['weapon', 'sword'], ['offhand', 'shield'], ['head', 'helmet'], ['chest', 'chestplate'], ['boots', 'boots'], ['relic', 'pendant']] as const satisfies readonly (readonly [WornSlot, IconName])[];

/** What a press on a thing does. `off`: it takes something away or would do nothing, so the button is not the fire's. */
interface Act { label: string; run: () => void; off?: boolean }

/** What a thing is, for its shelf in the bag. */
const shelfOf = (name: string): Shelf => (getItemSlot(name) ? 'gear' : name === CRATE ? 'use' : isConsumable(name) ? 'use' : idForBlock(name) !== null ? 'block' : 'part');
const SHELVES = ['gear', 'use', 'part', 'block'] as const;
type Shelf = (typeof SHELVES)[number];

/** A potion whose every effect the cap would clamp away now: it is kept, not spent for nothing. */
const wasted = (item: string) => {
  const fx = consumeEffect(item);
  const s = useGameStore.getState();
  return !!fx && !fx.xp && (!fx.heal || s.playerHealth >= s.maxHealth) && (!fx.mana || s.mana >= s.maxMana);
};

/** Drink, eat or cash in one of `item`, and hear it: a draught, a blue one lighter than a red; what a star or a gem holds let go. */
function consume(item: BagKey) {
  const fx = consumeEffect(item);
  if (!fx) return;
  if (wasted(item)) { atTheEar('uiClose', 0.8); return; }
  const s = useGameStore.getState();
  if (fx.heal) s.healPlayer?.(fx.heal);
  if (fx.mana) s.restoreMana?.(fx.mana);
  if (fx.xp) GameMethods.grantXP?.(fx.xp, item);
  s.removeFromInventory(item, 1);
  if (fx.xp) atTheEar('rareDrop', 1.3); else atTheEar('drink', fx.mana ? 1.14 : 1);
}

const openCrates = () => { const s = useGameStore.getState(); s.setShowInventory(false); s.setShowCrates(true); };

/** What the player's fight comes to with what they wear. */
function Fighter({ equipment }: { equipment: GameState['equipment'] }) {
  const t = useT();
  // Read again when the level, and with it the attributes, changes; what is worn arrives as a prop.
  const level = useGameStore((s) => s.level);
  const temper = useGameStore((s) => s.weaponTemper);
  const spell = useGameStore((s) => s.activeSpell);
  const a = useGameStore.getState().getEffectiveAttributes?.() ?? { strength: 10, agility: 10, intellect: 10, armor: 0 };
  const rows: [IconName, tone: string, Line, string | number][] = [
    ['sword', 'text-stat-atk', 'stat.physicalHit', Math.round(getWeaponBaseDamage(equipment.weapon, temper) + a.strength * 1.5)],
    ['magic', 'text-spell-arcane', spellLabelKey(spell) as Line, Math.round(playerBlow(useGameStore.getState()) * mindOf(useGameStore.getState()) * QUICK_SHARE[castOf(spell)])],
    ['force', 'text-stat-crit', 'stat.critStrike', `${Math.min(75, Math.round((0.05 + a.agility * 0.005) * 100))}%`],
    ['shield', 'text-stat-def', 'stat.mitigation', `${Math.round((a.armor / (a.armor + 100)) * 100)}%`],
  ];
  return (
    <div className="fighter menu-col">
      <Heading note={t('ui.level', { n: level ?? 1 })}>{t('gear.fight')}</Heading>
      <div className="stats">
        {rows.map(([icon, tone, key, v]) => <div key={key}><Icon name={icon} size={18} className={tone} /><span>{t(key)}</span><b>{v}</b></div>)}
      </div>
    </div>
  );
}

/** The bag, what is worn, and the one thing being looked at. A mouse looks by pointing and acts by pressing; a finger looks
 *  with the first tap and acts from the card, or with a second tap. */
export const Inventory = ({ onClose }: { onClose: () => void }) => {
  const t = useT();
  const { blocks, equipment, coins } = useGameStore(useShallow((s) => ({ blocks: s.inventory.blocks, equipment: s.equipment ?? {}, coins: s.coins })));
  const [look, setLook] = React.useState<BagKey | null>(null);
  // A thing worn or used up leaves its place, on the shelf or on the card, to another: the second half of a double press is not for that one.
  const [resting, rest] = useRest();
  const touch = isTouchDevice();
  // Chrome gives a tapped button the focus before its click: the first tap would look and act at once. Safari gives none.
  const noFocus = (e: React.MouseEvent) => { if (touch) e.preventDefault(); };

  const worn = (name: string) => { const slot = getItemSlot(name); return !!slot && equipment[slot] === name; };
  const takeOff = (slot: WornSlot) => { useGameStore.getState().unequipItem?.(slot); atTheEar('grab', 0.85); };
  const build = (name: BlockKey) => { useGameStore.getState().setSelectedBlock(name); onClose(); };
  // What a press on a thing in the bag does. Anything else (a forge part) has nothing to do but be looked at.
  const actOn = (name: BagKey): Act | null => {
    if (name === CRATE) return { label: t('crate.open'), run: openCrates };
    const slot = getItemSlot(name);
    if (slot) return { label: t('gear.wear'), run: () => { useGameStore.getState().equipItem?.(slot, name as ItemName); atTheEar('grab'); } };
    // The refusal is the button's own words: a notice would wait under the menu until it closed.
    if (isConsumable(name)) return { label: t(wasted(name) ? 'deny.alreadyFull' : 'gear.use'), run: () => consume(name), off: wasted(name) };
    if (idForBlock(name) !== null) return { label: t('gear.build'), run: () => build(name as BlockKey) };
    return null;
  };

  const pressTile = (name: BagKey, place: string) => {
    const act = actOn(name);
    if (!act || touch && shown !== name) { setLook(name); return; }
    if (resting.has(place)) return;
    act.run();
    if (getItemSlot(name) || !useGameStore.getState().inventory.blocks[name]) rest(place);
  };
  const pressCard = (act: Act) => { act.run(); if (shown && getItemSlot(shown)) rest('card'); };

  const have = held(blocks).filter(([name]) => !CURRENCY_KEYS.includes(name));
  const shelves = SHELVES.map((id) => [id, have.filter(([name]) => shelfOf(name) === id)
    .sort(([a], [b]) => RARITY_ORDER.indexOf(getItemRarity(b)) - RARITY_ORDER.indexOf(getItemRarity(a)))] as const).filter(([, items]) => items.length);
  const shown = look && (worn(look) || blocks[look]) ? look : null;
  const act = shown && (worn(shown) && !(blocks[shown] && !getItemSlot(shown)) ? { label: t('gear.takeOff'), run: () => takeOff(getItemSlot(shown)!), off: true } : actOn(shown));
  // A crown can be worn or cashed in: the card offers the second as well, and says that the crown goes.
  const also = shown && getItemSlot(shown) && isConsumable(shown) && blocks[shown] ? { label: t('gear.giveUp', { n: consumeEffect(shown)?.xp ?? 0 }), run: () => consume(shown) } : null;

  return (
    <MenuPage testId="inventory-modal" label={t('ui.inventory')} onClose={onClose}>
      <div className="menu-cols gear">
        <div className="menu-col">
          <Heading className="worn-h">{t('gear.worn')}</Heading>
          <div className="worn">
            {WORN.map(([slot, icon]) => {
              const name = equipment[slot];
              return (
                <button key={slot} type="button" className="worn-row" disabled={!name} data-testid={`${slot}-slot`} aria-current={!!name && shown === name}
                  aria-label={`${t(`slot.${slot}`)}: ${name ? itemName(t, name) : t('gear.empty')}`}
                  onPointerEnter={(e) => { if (e.pointerType === 'mouse') setLook(name); }} onFocus={() => setLook(name)} onMouseDown={noFocus}
                  onClick={() => (touch && shown !== name ? setLook(name) : takeOff(slot))}>
                  <Slot rarity={name ? getItemRarity(name) : undefined}>
                    {name ? <ItemIcon itemName={name} size={32} /> : <Icon name={icon} size={26} className="opacity-25" />}
                  </Slot>
                  <span><b className={name ? '' : 'text-text-muted'}>{name ? itemName(t, name) : t('gear.empty')}</b><small>{t(`slot.${slot}`)}</small></span>
                </button>
              );
            })}
          </div>
          <HeroPicker />
        </div>

        <div className="menu-col">
          <div className="menu-scroll menu-col" style={{ gap: 20 }}>
            {shelves.length === 0 && <p className="menu-key">{t('gear.bagEmpty')}</p>}
            {shelves.map(([id, items], shelf) => (
              <section key={id} className="menu-col" style={{ minHeight: 'auto' }}>
                <Heading note={items.length}>{t(`gear.shelf.${id}`)}</Heading>
                <div className="bag">
                  {items.map(([name, n], i) => (
                    <button key={name} type="button" className="bag-item" title={itemName(t, name)} aria-label={`${itemName(t, name)}${n > 1 ? `, ${n}` : ''}`} data-item={name} aria-current={shown === name}
                      onPointerEnter={(e) => { if (e.pointerType === 'mouse') setLook(name); }} onFocus={() => setLook(name)} onMouseDown={noFocus}
                      onClick={() => pressTile(name, `${shelf}:${i}`)}>
                      <Slot rarity={getItemRarity(name)}><ItemIcon itemName={name} size={38} /></Slot>
                      {id !== 'block' && <RarityPips rarity={getItemRarity(name)} />}
                      {n > 1 && <span className="bag-n">{n}</span>}
                    </button>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </div>

        <div className="menu-col">
          <div className="menu-col" style={{ flex: '1 1 auto', minHeight: 0 }}>
            {shown ? (
              <ItemLook name={shown} equipment={equipment}>
                {act && <Button variant={act.off ? 'secondary' : 'primary'} resting={resting.has('card')} className="w-full mt-1" data-testid="item-act" onClick={() => pressCard(act)}>{act.label}</Button>}
                {also && <Button variant="secondary" resting={resting.has('card')} className="w-full" onClick={also.run}>{also.label}</Button>}
              </ItemLook>
            ) : <Panel variant="inset" className="look text-text-muted"><Icon name="backpack" size={44} className="opacity-40" /><p className="look-text text-text-muted">{t('gear.hint')}</p></Panel>}
          </div>
          <Fighter equipment={equipment} />
          <div className="coins" aria-label={t('gear.coins', { n: coins })}><Coin size={26} />{coins}</div>
        </div>
      </div>
    </MenuPage>
  );
};
