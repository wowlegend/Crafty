import React from 'react';
import { useShallow } from 'zustand/react/shallow';
import { atTheEar } from '../../audio/atTheEar.ts';
import { useGameStore } from '../../store/useGameStore.jsx';
import { useT, type Line } from '../../i18n/i18n.ts';
import { isTouchDevice } from '../../input/touchDevice.ts';
import { ownPress } from '../../input/ownPress.ts';
import { Button, Icon, Panel, RarityPips, Slot, Coin } from '../primitives/index.ts';
import { ItemIcon } from '../panels/itemUi.tsx';
import { getItemRarity, held, CURRENCY_KEYS, type BagKey, type BlockKey, type ItemName } from '../../data/items.ts';
import { wearSound } from '../../game/armour.ts';
import { getItemSlot, getWeaponBaseDamage } from '../../game/equipment.ts';
import { mindOf, playerBlow } from '../../combat/damage.ts';
import { QUICK_SHARE, castOf } from '../../powers/elements.ts';
import { CRATE } from '../../game/crates.ts';
import { idForBlock } from '../../world/blockIds.ts';
import { consumeEffect, isConsumable } from '../../game/consumables.ts';
import { useUp, wasted } from '../../player/useUp.ts';
import type { GameState, WornPlace } from '../../store/gameState.ts';
import { RELIC_PLACES, relicPlaces } from '../../game/relics.ts';
import type { IconName } from '../primitives/Icon.tsx';
import { MenuPage, Heading } from './MenuPage.jsx';
import { HeroPicker } from './HeroPicker.tsx';
import { HeroWindow } from './HeroWindow.tsx';
import { LookPicker } from './LookPicker.tsx';
import { Plus } from '../crates/weaponText.tsx';
import { ItemLook } from './ItemLook.tsx';
import { bagShut, inOrder, newInBag } from './bagNews.ts';
import { itemName } from './names.ts';

/** What is worn stands on both sides of the hero who wears it. The further places of a relic open one after the other, and the next one that has not
 *  is seen as soon as they have heard of the Lantern Road, which opens it. */
const WORN = [
  [['head', 'helmet'], ['chest', 'chestplate'], ['boots', 'boots'], ['relic3', 'pendant']],
  [['weapon', 'sword'], ['offhand', 'shield'], ['relic', 'pendant'], ['relic2', 'pendant']],
] as const satisfies readonly (readonly (readonly [WornPlace, IconName])[])[];

/** What a press on a thing does. `off`: it takes something away or would do nothing, so the button is not the fire's. */
interface Act { label: string; run: () => void; off?: boolean }

/** What a thing is, for its shelf in the bag. */
const shelfOf = (name: string): Shelf => (getItemSlot(name) ? 'gear' : name === CRATE ? 'use' : isConsumable(name) ? 'use' : idForBlock(name) !== null ? 'block' : 'part');
const SHELVES = ['gear', 'use', 'part', 'block'] as const;
type Shelf = (typeof SHELVES)[number];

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
    ['magic', 'text-spell-arcane', `element.${castOf(spell)}`, Math.round(playerBlow(useGameStore.getState()) * mindOf(useGameStore.getState()) * QUICK_SHARE[castOf(spell)])],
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
  const places = useGameStore((s) => relicPlaces(s).length), next = useGameStore((s) => s.missions?.lanterns?.heard === true) ? RELIC_PLACES[places] : undefined;
  const crates = useGameStore((s) => s.crates.opened > 0); // Bram shows a new player the first; whoever knows them has them from here
  const [look, setLook] = React.useState<BagKey | null>(null), [dyes, setDyes] = React.useState(false);
  const touch = isTouchDevice();
  const [news] = React.useState(newInBag);
  React.useEffect(() => bagShut, []);
  // Chrome gives a tapped button the focus before its click: the first tap would look and act at once. Safari gives none.
  const noFocus = (e: React.MouseEvent) => { if (touch) e.preventDefault(); };

  const whereOn = (name: string): WornPlace | null => { const slot = getItemSlot(name), places = slot === 'relic' ? RELIC_PLACES : slot ? [slot] : []; return places.find((p) => equipment[p] === name) ?? null; };
  const worn = (name: string) => whereOn(name) !== null;
  const takeOff = (slot: WornPlace) => { useGameStore.getState().unequipItem?.(slot); atTheEar('grab', 0.85); };
  const build = (name: BlockKey) => { useGameStore.getState().setSelectedBlock(name); onClose(); };
  // What a press on a thing in the bag does. Anything else (a forge part) has nothing to do but be looked at.
  const actOn = (name: BagKey): Act | null => {
    if (name === CRATE) return { label: t('crate.look'), run: openCrates };
    const slot = getItemSlot(name);
    if (slot) return { label: t('gear.wear'), run: () => { useGameStore.getState().equipItem?.(slot, name as ItemName); const suit = wearSound(name); atTheEar(suit ? `wear:${suit}` : 'grab'); } };
    // The refusal is the button's own words: a notice would wait under the menu until it closed.
    if (isConsumable(name)) return { label: t(wasted(name) ? 'deny.alreadyFull' : 'gear.use'), run: () => { if (!useUp(name)) atTheEar('uiClose', 0.8); }, off: wasted(name) };
    if (idForBlock(name) !== null) return { label: t('gear.build'), run: () => build(name as BlockKey) };
    return null;
  };

  const have = held(blocks).filter(([name]) => !CURRENCY_KEYS.includes(name));
  const shelves = SHELVES.map((id) => [id, have.filter(([name]) => shelfOf(name) === id)
    .sort(inOrder)] as const).filter(([, items]) => items.length);
  const shown = look && (worn(look) || blocks[look]) ? look : null;
  const act = shown && (worn(shown) && !(blocks[shown] && !getItemSlot(shown)) ? { label: t('gear.takeOff'), run: () => takeOff(whereOn(shown)!), off: true } : actOn(shown));
  // A crown can be worn or cashed in: the card offers the second as well, and says that the crown goes.
  const also = shown && getItemSlot(shown) && isConsumable(shown) && blocks[shown] ? { label: t('gear.giveUp', { n: consumeEffect(shown)?.xp ?? 0 }), run: () => { useUp(shown); } } : null;

  return (
    <MenuPage testId="inventory-modal" label={t('ui.inventory')} onClose={onClose}>
      <div className="menu-cols gear">
        <div className="menu-col">
          <div className="doll">
            {WORN.map((side, i) => (
              <React.Fragment key={i}>
                {i > 0 && <HeroWindow />}
                <div className="doll-side">
                  {side.map(([slot, icon]) => {
                    const name = equipment[slot] ?? null;
                    if (slot === 'relic2' || slot === 'relic3') {
                      if (slot === next && !name) return <span key={slot} className="doll-slot" data-testid={`${slot}-shut`} title={t(`gear.${slot}.shut`)} role="img" aria-label={t(`gear.${slot}.shut`)}><Slot><Icon name="lock" size={20} className="opacity-30" /></Slot></span>;
                      if (!name && RELIC_PLACES.indexOf(slot) >= places) return null;
                    }
                    return (
                      <button key={slot} type="button" className="doll-slot" disabled={!name} data-testid={`${slot}-slot`} aria-current={!!name && shown === name}
                        title={name ? itemName(t, name) : t(`slot.${slot}`)} aria-label={`${t(`slot.${slot}`)}: ${name ? itemName(t, name) : t('gear.empty')}`}
                        onPointerEnter={(e) => { if (e.pointerType === 'mouse') setLook(name); }} onFocus={() => setLook(name)} onMouseDown={noFocus}
                        onClick={() => (touch && shown !== name ? setLook(name) : takeOff(slot))}>
                        <Slot rarity={name ? getItemRarity(name) : undefined}>
                          {name ? <ItemIcon itemName={name} size={36} /> : <Icon name={icon} size={26} className="opacity-30" />}
                          {slot === 'weapon' && <Plus name={name} className="plus plus-on" />}
                        </Slot>
                      </button>
                    );
                  })}
                </div>
              </React.Fragment>
            ))}
          </div>
          <HeroPicker dyes={dyes} onDyes={() => setDyes(!dyes)} />
        </div>

        <div className="menu-col">
          {dyes ? <LookPicker /> : <div className="menu-scroll menu-col" style={{ gap: 20 }}>
            {shelves.length === 0 && <p className="menu-key">{t('gear.bagEmpty')}</p>}
            {shelves.map(([id, items]) => (
              <section key={id} className="menu-col" style={{ minHeight: 'auto' }}>
                <Heading note={items.length}>{t(`gear.shelf.${id}`)}</Heading>
                <div className="bag">
                  {items.map(([name, n]) => (
                    <button key={name} type="button" className="bag-item" title={itemName(t, name)} aria-label={`${itemName(t, name)}${n > 1 ? `, ${n}` : ''}`} data-item={name} aria-current={shown === name}
                      onPointerEnter={(e) => { if (e.pointerType === 'mouse') setLook(name); }} onFocus={() => setLook(name)} onMouseDown={noFocus}
                      onClick={() => { if (touch && shown !== name) setLook(name); else (actOn(name)?.run ?? (() => setLook(name)))(); }} {...ownPress(`bag ${name}`)}>
                      <Slot rarity={getItemRarity(name)}><ItemIcon itemName={name} size={38} /><Plus name={name} className="plus plus-on" /></Slot>
                      {id !== 'block' && <RarityPips rarity={getItemRarity(name)} />}
                      {n > 1 && <span className="bag-n">{n}</span>}
                      {id !== 'block' && news.has(name) && <i className="bag-new" role="img" aria-label={t('gear.new')} />}
                    </button>
                  ))}
                </div>
              </section>
            ))}
          </div>}
        </div>

        <div className="menu-col">
          {/* What it does scrolls where it is long; what can be done with it always stands under it. */}
          <div className="menu-col gear-look">
            {shown ? <>
              <div className="menu-scroll"><ItemLook name={shown} equipment={equipment} /></div>
              {act && <Button variant={act.off ? 'secondary' : 'primary'} data-testid="item-act" onClick={act.run} {...ownPress(`${act.label} ${shown}`)}>{act.label}</Button>}
              {also && <Button variant="secondary" onClick={also.run} {...ownPress(`${also.label} ${shown}`)}>{also.label}</Button>}
            </> : <Panel variant="inset" className="look text-text-muted"><Icon name="backpack" size={44} className="opacity-40" /><p className="look-text text-text-muted">{t('gear.hint')}</p>{next && next !== 'relic' && <p className="look-text text-text-muted">{t(`gear.${next}.shut`)}</p>}</Panel>}
          </div>
          <Fighter equipment={equipment} />
          <div className="bag-purse">
            <div className="coins" aria-label={t('gear.coins', { n: coins })}><Coin size={26} />{coins}</div>
            {crates && <Button variant="secondary" size={null} onClick={openCrates} data-testid="bag-crates"><Icon name="chest-closed" size={20} />{blocks[CRATE] ? t('crate.have', { n: blocks[CRATE] }) : t('crate.title')}</Button>}
          </div>
        </div>
      </div>
    </MenuPage>
  );
};
