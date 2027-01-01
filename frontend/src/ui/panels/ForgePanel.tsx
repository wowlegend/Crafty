import React, { useState, type MouseEvent, type ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useGameStore } from '../../store/useGameStore.jsx';
import type { GameState } from '../../store/gameState.ts';
import { ownPress } from '../../input/ownPress.ts';
import { useGameSounds } from '../../audio/SoundManager.jsx';
import { Button, Icon, Panel, RarityPips, Slot } from '../primitives/index.ts';
import { useT, type Say } from '../../i18n/i18n.ts';
import type { CounterLine } from '../../i18n/counterStrings.ts';
import { getItemRarity, held, type BagKey, type ItemName } from '../../data/items.ts';
import { forgeOffers, bestBlade, reforged, stock, WEAPON_LINE, type Buyer, type Offer } from '../../game/forge.ts';
import { gearWorth } from '../../game/equipment.ts';
import { wornRelics } from '../../game/relics.ts';
import { relicEffectText, TIER_NUMERAL } from '../relicText.ts';
import { Counter, PriceChip, PricePart, type Said } from '../menu/Counter.tsx';
import { Heading } from '../menu/MenuPage.jsx';
import { ItemLook } from '../menu/ItemLook.tsx';
import { itemName } from '../menu/names.ts';
import { forgeable, type Forging } from '../../game/crates.ts';
import { inSession, leadsWorld } from '../../net/role.ts';
import { weaponByName } from '../../game/weapons.ts';
import { PlusLook, PlusRow } from './PlusLook.tsx';
import { GiantForging } from '../crates/GiantForging.tsx';
import { Plus, WeaponLines } from '../crates/weaponText.tsx';
import { WonderSign } from '../crates/WonderCard.tsx';
import { WONDERS, holds, inWeapon } from '../../game/wonders.ts';
import { ItemIcon } from './itemUi.tsx';
import { WonderLook, knownCount } from './WonderLook.tsx';

// Mara's Forge (DECISIONS 2026-10-28 W1-H item 7; 2026-10-29 items 60-65): what she can make now down the left, and at the
// right the one looked at: what it changes, what it costs beside what the player holds, and the hammer. A thing the player
// cannot pay for is still pressable, so the press says what is short; game/forge.js decides what is listed and spent.

// The row that is looked at: the weapon and relic lines are one row each whatever they offer, each armour slot one row,
// each good its own.
const rowOf = (offer: Offer) => (offer.line === 'goods' ? offer.id : offer.line === 'armour' ? `armour:${offer.slot}` : offer.line === 'relic' ? `relic:${offer.give}` : offer.line);

function offerLine(t: Say, offer: Offer) {
  const give = itemName(t, offer.give);
  if (offer.line === 'weapon' && offer.price.blade) return t('forge.reforge', { blade: itemName(t, offer.price.blade), give });
  if (offer.line === 'relic') return t('forge.temper', { relic: give, tier: TIER_NUMERAL[offer.tier] });
  if (offer.line === 'goods') return t('forge.make', { count: offer.count, give });
  return t('forge.forgeNew', { give });
}

const giantRow = (offer: Forging) => `giant:${offer.name}`;

/** A price's part as the counter names it: she wants diamonds, dug or won. */
const asked = <K extends string>(key: K) => (key === 'diamond' ? 'Diamond' : key);

/** What the price takes, each part with what the player holds of it. */
function priceParts(state: Buyer, offer: Offer) {
  const parts: { item: BagKey | 'coins'; need: number; have: number }[] = held(offer.price.blocks).map(([item, need]) => ({ item: asked(item), need, have: stock(state, item) }));
  if (offer.price.coins > 0) parts.push({ item: 'coins', need: offer.price.coins, have: Math.max(0, Math.floor(Number(state.coins)) || 0) });
  return parts;
}

/** Where what a price takes is found. Wood, stone and sand are what the land is made of, and need no telling. */
const FOUND = { coal: 'where.coal', iron: 'where.iron', gold: 'where.gold', Diamond: 'where.diamond', Leather: 'where.Leather', String: 'where.String', 'Iron Nugget': 'where.Iron Nugget', Emerald: 'where.Emerald' } as const satisfies Partial<Record<BagKey, CounterLine>>;
const foundIn = (t: Say, item: string) => (item in FOUND ? t(FOUND[item as keyof typeof FOUND]) : undefined);

// A press does not focus Buy, so that Space or Enter pressed for the game cannot fire the last one clicked.
const keepFocus = (e: MouseEvent) => e.preventDefault();

function OfferRow({ offer, state, on, onLook }: { offer: Offer; state: Buyer; on: boolean; onLook: (row: string) => void }) {
  const t = useT();
  const parts = priceParts(state, offer);
  const rarity = getItemRarity(offer.give);
  return (
    <button type="button" className="cut lit-row offer" aria-pressed={on} data-testid={`forge-offer-${offer.id}`} onMouseDown={keepFocus} onClick={() => onLook(rowOf(offer))}>
      <Slot rarity={rarity} className="w-14"><ItemIcon itemName={offer.give} size={36} /></Slot>
      <span className="offer-name"><b>{itemName(t, offer.give)}{offer.count > 1 && ` ×${offer.count}`}{offer.line === 'relic' && ` ${TIER_NUMERAL[offer.tier]}`}</b><RarityPips rarity={rarity} /></span>
      <span className="offer-price">{parts.map((p) => <PriceChip key={p.item} {...p} />)}</span>
    </button>
  );
}

/** The offer looked at. Keyed by the offer where it is drawn, so a bought tier's button leaves with it and cannot buy the
 *  offer that took its place. */
function OfferLook({ offer, state, onBuy }: { offer: Offer; state: Buyer & Pick<GameState, 'equipment'>; onBuy: (offer: Offer) => void }) {
  const t = useT();
  const parts = priceParts(state, offer);
  const pays = parts.every((p) => p.have >= p.need);
  const rarity = getItemRarity(offer.give);
  const foot = <>
    {offer.line !== 'relic' && <p className="look-text text-text-muted">{offerLine(t, offer)}</p>}
    <div className="prices">{parts.map((p) => <PricePart key={p.item} {...p} where={foundIn(t, p.item)} testId={`forge-price-${offer.id}-${p.item}`} />)}</div>
    <Button variant={pays ? 'primary' : 'secondary'} size="lg" className="w-full" aria-label={`${t('forge.buy')}: ${offerLine(t, offer)}`} data-testid={`forge-buy-${offer.id}`} {...ownPress(`forge ${offer.id}`)}
      onMouseDown={keepFocus} onClick={() => onBuy(offer)}><Icon name="hammer" size={22} />{t(offer.line === 'relic' ? 'forge.doTemper' : 'forge.doForge')}</Button>
  </>;
  if (offer.line !== 'relic') return <ItemLook name={offer.give} equipment={state.equipment} tempers={offer.line === 'weapon' ? reforged(state.weaponTemper, offer) : undefined}>{foot}</ItemLook>;
  return (
    <Panel variant="base" className="look">
      <div className={`look-art text-rarity-${rarity}`}><ItemIcon itemName={offer.give} size={86} /></div>
      <div className="look-name">{itemName(t, offer.give)}</div>
      <div className="look-kind text-accent-raise">{t('relic.tier', { tier: TIER_NUMERAL[offer.tier - 1] })}<Icon name="arrow-right" size={14} />{t('relic.tier', { tier: TIER_NUMERAL[offer.tier] })}</div>
      <div className="look-text text-text-muted">{relicEffectText(t, offer.give, offer.tier - 1)}</div>
      <div className="look-text" data-testid={`forge-effect-${offer.id}`}>{t('forge.temperEffect', { effect: relicEffectText(t, offer.give, offer.tier) })}</div>
      {foot}
    </Panel>
  );
}

/** A giant to make of two of the same crate weapon, or a spare to forge into one already made. */
function GiantRow({ offer, on, onLook }: { offer: Forging; on: boolean; onLook: (row: string) => void }) {
  const t = useT();
  const rarity = weaponByName(offer.name)?.rarity ?? 'common';
  return (
    <button type="button" className="cut lit-row offer" aria-pressed={on} data-testid={`forge-giant-${offer.name}`} onMouseDown={keepFocus} onClick={() => onLook(giantRow(offer))}>
      <Slot rarity={rarity} className="w-14"><ItemIcon itemName={offer.giant} size={40} /></Slot>
      <span className="offer-name"><b>{itemName(t, offer.giant)} <Plus name={offer.giant} to={offer.temper} /></b><RarityPips rarity={rarity} /></span>
      <span className="offer-price"><PriceChip item={offer.name} need={offer.kind === 'giant' ? 2 : 1} have={offer.copies} /></span>
    </button>
  );
}

/** Using up the one in the player's hand is asked first. */
function GiantLook({ offer, onForge }: { offer: Forging; onForge: (offer: Forging) => void }) {
  const t = useT();
  const [asking, setAsking] = useState(false);
  const rarity = weaponByName(offer.name)?.rarity ?? 'common';
  const name = itemName(t, offer.name);
  const forges = `${offer.kind} ${offer.giant} ${offer.temper}`;
  return (
    <Panel variant="base" className="look" data-testid="forge-giant-look">
      <div className={`look-art text-rarity-${rarity}`}><ItemIcon itemName={offer.giant} size={110} /></div>
      <div className="look-name">{itemName(t, offer.giant)} <Plus name={offer.giant} to={offer.temper} /></div>
      <div className={`look-kind text-rarity-${rarity}`}><RarityPips rarity={rarity} />{t(`rarity.${rarity}`)}</div>
      <WeaponLines name={offer.giant} temper={offer.temper} className="look-text" />
      <p className="look-text text-text-muted">{t(offer.kind === 'giant' ? 'forge.giantMake' : 'forge.giantTemper', { name, giant: itemName(t, offer.giant), n: offer.temper })} {offer.kind === 'giant' && t(rarity === 'mythic' ? 'forge.giantGainMythic' : 'forge.giantGain')}</p>
      {asking
        ? <div className="look-ask" data-testid="forge-giant-ask"><p>{t('forge.giantHeld', { name })}</p><Button variant="secondary" onClick={() => setAsking(false)}>{t('forge.no')}</Button><Button onClick={() => onForge(offer)} data-testid="forge-giant-yes" {...ownPress(`yes, ${forges}`)}>{t('forge.yes')}</Button></div>
        : <Button size="lg" className="w-full" onMouseDown={keepFocus} onClick={() => (offer.usesHeld ? setAsking(true) : onForge(offer))} data-testid={`forge-giant-buy-${offer.name}`} {...ownPress(forges)}><Icon name="hammer" size={22} />{t('forge.forgeIt')}</Button>}
    </Panel>
  );
}

const WONDER_ROW = 'wonders', PLUS_ROW = 'plus';
/** The weapon in hand, and what is in it. */
function WonderRow({ on, onLook }: { on: boolean; onLook: (row: string) => void }) {
  const t = useT();
  const { weapon, wonders } = useGameStore(useShallow((s) => ({ weapon: s.equipment.weapon, wonders: s.wonders })));
  const here = inWeapon(wonders, weapon);
  return (
    <button type="button" className="cut lit-row offer" aria-pressed={on} data-testid="forge-wonders" onMouseDown={keepFocus} onClick={() => onLook(WONDER_ROW)}>
      <Slot rarity={weapon ? getItemRarity(weapon) : 'common'} className="w-14">{weapon && <ItemIcon itemName={weapon} size={36} />}</Slot>
      <span className="offer-name"><b>{weapon && itemName(t, weapon)}</b><span className="wonder-note">{t('wonder.known', { n: knownCount(wonders.known), of: WONDERS.length })}</span></span>
      <span className="offer-price wonder-row">{Array.from({ length: weapon ? holds(weapon) : 0 }, (_, i) => <WonderSign key={i} id={here[i] ?? null} size={26} />)}</span>
    </button>
  );
}

const Note = ({ testId, children }: { testId: string; children: ReactNode }) => <p className="counter-note" data-testid={testId}>{children}</p>;

export const ForgePanel = React.memo(({ onClose }: { onClose: () => void }) => {
  const t = useT();
  const state = useGameStore(useShallow((s) => ({
    inventory: s.inventory, coins: s.coins, equipment: s.equipment, relicTiers: s.relicTiers, chests: s.chests, weaponTemper: s.weaponTemper,
    buyForgeOffer: s.buyForgeOffer, forgeGiant: s.forgeGiant,
  })));
  const { playCraft } = useGameSounds();
  const [said, setSaid] = useState<Said | null>(null);
  const [look, setLook] = useState<string | null>(null);
  const [struck, setStruck] = useState<Forging | null>(null);

  const offers = forgeOffers(state);
  const of = (line: Offer['line']) => offers.filter((o) => o.line === line);
  const [relicName] = wornRelics(state)[0] ?? [];
  // The row looked at stays through a purchase and shows the line's next offer; a line that ran out gives way to the first.
  const giants = forgeable(state);
  const giant = giants.find((o) => giantRow(o) === look);
  // With nothing to make that is better than what they hold, what they hold is looked at first.
  const blade = of('weapon')[0], better = blade?.line === 'weapon' && gearWorth(blade.give as ItemName, reforged(state.weaponTemper, blade)) > gearWorth(state.equipment.weapon, state.weaponTemper);
  const wondering = look === WONDER_ROW, stronger = look === PLUS_ROW || (look === null && !better), shown = giant || wondering || stronger ? null : offers.find((o) => rowOf(o) === look) ?? offers[0];
  const onSaid = (ok: boolean, text: string) => { if (ok) playCraft?.(); setSaid((s) => ({ n: (s?.n ?? 0) + 1, ok, text })); };

  const onBuy = (offer: Offer) => {
    const r = state.buyForgeOffer(offer);
    const n = (said?.n ?? 0) + 1;
    if (r.ok) {
      setLook(rowOf(offer));
      playCraft?.();
      const slot = offer.line === 'weapon' ? 'weapon' : offer.line === 'armour' ? offer.slot : null;
      setSaid({ n, ok: true, text: t(slot && r.state.equipment[slot] !== offer.give ? 'forge.kept' : 'forge.bought', { give: itemName(t, offer.give) }) });
    } else if (r.reason === 'short') {
      const list = r.short.map((s) => t('forge.held', { need: s.need, item: s.key === 'coins' ? t('forge.coins') : itemName(t, asked(s.key)), have: s.have })).join(t('notice.listSep'));
      setSaid({ n, ok: false, text: t('forge.short', { list }) });
    }
  };
  const onForge = (offer: Forging) => {
    const made = state.forgeGiant(offer.name, inSession() && !leadsWorld());
    if (!made) return;
    setLook(giantRow(offer));
    setSaid(null);
    setStruck(made);
  };
  const rows = (line: Offer['line']) => of(line).map((o) => <OfferRow key={o.id} offer={o} state={state} on={o === shown} onLook={setLook} />);

  if (struck) return (
    <Counter label={t('forge.title')} testId="forge-panel" icon="anvil" title={t('forge.title')} who={t('forge.who')} onClose={onClose} className="crate">
      <GiantForging made={struck} onDone={() => setStruck(null)} />
    </Counter>
  );
  return (
    <Counter label={t('forge.title')} testId="forge-panel" icon="anvil" title={t('forge.title')} who={t('forge.who')}
      coins={Math.max(0, Math.floor(Number(state.coins)) || 0)} coinsTestId="forge-coins" said={said} saidTestId="forge-message" onClose={onClose}>
      <div className="menu-scroll counter-list">
        <Heading>{t('plus.title')}</Heading>
        <PlusRow on={stronger} onLook={() => setLook(PLUS_ROW)} />
        <Heading>{t('forge.weapon')}</Heading>
        {of('weapon').length ? rows('weapon') : <Note testId="forge-weapon-max">{t('forge.weaponMax', { blade: itemName(t, bestBlade(state) || WEAPON_LINE[WEAPON_LINE.length - 1]) })}</Note>}
        <Heading>{t('wonder.title')}</Heading>
        <WonderRow on={wondering} onLook={setLook} />
        <Heading>{t('forge.giants')}</Heading>
        {giants.length ? giants.map((o) => <GiantRow key={o.name} offer={o} on={o === giant} onLook={setLook} />) : <Note testId="forge-giant-none">{t('forge.giantNone')}</Note>}
        <Heading>{t('forge.armour')}</Heading>
        {of('armour').length ? rows('armour') : <Note testId="forge-armour-max">{t('forge.armourMax')}</Note>}
        <Heading>{t('forge.relic')}</Heading>
        {of('relic').length ? rows('relic') : relicName
          ? <Note testId="forge-relic-max">{t('forge.relicMax', { relic: itemName(t, relicName) })}</Note>
          : <Note testId="forge-relic-none">{t('forge.noRelic')}</Note>}
        <Heading>{t('forge.goods')}</Heading>
        {rows('goods')}
      </div>
      <div className="menu-scroll counter-look" data-testid="forge-look">
        {wondering ? <WonderLook key={state.equipment.weapon} onSaid={onSaid} />
          : stronger ? <PlusLook key={state.equipment.weapon} onSaid={onSaid} />
          : giant ? <GiantLook key={`${giant.name}${giant.kind}${giant.temper}`} offer={giant} onForge={onForge} />
          : shown && <OfferLook key={shown.id} offer={shown} state={state} onBuy={onBuy} />}
      </div>
    </Counter>
  );
});
