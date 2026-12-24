import React, { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useGameStore } from '../../store/useGameStore.jsx';
import type { GameState } from '../../store/gameState.ts';
import { useGameSounds } from '../../audio/SoundManager.jsx';
import { Button, Icon, Panel, RarityPips, Slot } from '../primitives/index.ts';
import { useT, type Say } from '../../i18n/i18n.ts';
import { getItemRarity, held, type BagKey } from '../../data/items.ts';
import { forgeOffers, bestBlade, WEAPON_LINE, type Buyer, type Offer } from '../../game/forge.ts';
import { relicTier, RELIC_MAX_TIER } from '../../game/relics.ts';
import { relicEffectText, TIER_NUMERAL } from '../relicText.ts';
import { Counter, PriceChip, PricePart, type Said } from '../menu/Counter.tsx';
import { Heading } from '../menu/MenuPage.jsx';
import { ItemLook } from '../menu/ItemLook.tsx';
import { itemName } from '../menu/names.ts';
import { forgeable, type Forging } from '../../game/crates.ts';
import { TEMPER_MAX, weaponByName } from '../../game/weapons.ts';
import { WeaponLines } from '../crates/weaponText.tsx';
import { ItemIcon } from './itemUi.tsx';

// Mara's Forge (DECISIONS 2026-10-28 W1-H item 7; 2026-10-29 items 60-65): what she can make now down the left, and at the
// right the one looked at: what it changes, what it costs beside what the player holds, and the hammer. A thing the player
// cannot pay for is still pressable, so the press says what is short; game/forge.js decides what is listed and spent.

/**
 * How long a row's Buy rests, disabled where the player sees it, after a purchase on that row. A bought blade or
 * relic tier is replaced on the spot by the line's next offer, so the second click of a double press would buy that
 * too; the two clicks of a double press fall inside the system's double-click time, which defaults to 500 ms on
 * Windows (SetDoubleClickTime), and a rest no longer than that leaves deliberate repeat purchases of goods unhurried.
 */
const BUY_REPEAT_MS = 500;

// A row as the rest counts it: the weapon and relic lines are one row each whatever they offer, each armour slot one
// row, each good its own.
const rowOf = (offer: Offer) => (offer.line === 'goods' ? offer.id : offer.line === 'armour' ? `armour:${offer.slot}` : offer.line);

function offerLine(t: Say, offer: Offer) {
  const give = itemName(t, offer.give);
  if (offer.line === 'weapon' && offer.price.blade) return t('forge.reforge', { blade: itemName(t, offer.price.blade), give });
  if (offer.line === 'relic') return t('forge.temper', { relic: give, tier: TIER_NUMERAL[offer.tier] });
  if (offer.line === 'goods') return t('forge.make', { count: offer.count, give });
  return t('forge.forgeNew', { give });
}

const giantRow = (offer: Forging) => `giant:${offer.name}`;

/** What the price takes, each part with what the player holds of it. */
function priceParts(state: Buyer, offer: Offer) {
  const whole = (v: unknown) => Math.max(0, Math.floor(Number(v)) || 0);
  const parts: { item: BagKey | 'coins'; need: number; have: number }[] = held(offer.price.blocks).map(([item, need]) => ({ item, need, have: whole(state.inventory?.blocks?.[item]) }));
  if (offer.price.coins > 0) parts.push({ item: 'coins', need: offer.price.coins, have: whole(state.coins) });
  return parts;
}

// A pointer press does not focus Buy, so Space or Enter pressed for the game cannot fire the last Buy clicked. Keyboard
// focus does not reach a Buy in the game (InputManager closes the Forge on Tab); a Buy focused some other way keeps its keys.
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
function OfferLook({ offer, state, resting, onBuy }: { offer: Offer; state: Buyer & Pick<GameState, 'equipment'>; resting: boolean; onBuy: (offer: Offer) => void }) {
  const t = useT();
  const parts = priceParts(state, offer);
  const pays = parts.every((p) => p.have >= p.need);
    const rarity = getItemRarity(offer.give);
  const foot = <>
    <p className="look-text text-text-muted">{offerLine(t, offer)}</p>
    <div className="prices">{parts.map((p) => <PricePart key={p.item} {...p} testId={`forge-price-${offer.id}-${p.item}`} />)}</div>
    <Button variant={pays ? 'primary' : 'secondary'} size="lg" className="w-full" aria-label={`${t('forge.buy')}: ${offerLine(t, offer)}`} data-testid={`forge-buy-${offer.id}`} disabled={resting}
      onMouseDown={keepFocus} onClick={() => onBuy(offer)}><Icon name="hammer" size={22} />{t(offer.line === 'relic' ? 'forge.doTemper' : 'forge.doForge')}</Button>
  </>;
  if (offer.line !== 'relic') return <ItemLook name={offer.give} equipment={state.equipment}>{foot}</ItemLook>;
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
      <span className="offer-name"><b>{itemName(t, offer.giant)}</b><RarityPips rarity={rarity} /></span>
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
  return (
    <Panel variant="base" className="look" data-testid="forge-giant-look">
      <div className={`look-art text-rarity-${rarity}`}><ItemIcon itemName={offer.giant} size={110} /></div>
      <div className="look-name">{itemName(t, offer.giant)}</div>
      <div className={`look-kind text-rarity-${rarity}`}><RarityPips rarity={rarity} />{t(`rarity.${rarity}`)}</div>
      <WeaponLines name={offer.giant} temper={offer.temper} className="look-text" />
      <p className="look-text text-text-muted">{t(offer.kind === 'giant' ? 'forge.giantMake' : 'forge.giantTemper', { name, giant: itemName(t, offer.giant), n: offer.temper, max: TEMPER_MAX })} {offer.kind === 'giant' && t(rarity === 'mythic' ? 'forge.giantGainMythic' : 'forge.giantGain')}</p>
      {asking
        ? <div className="look-ask" data-testid="forge-giant-ask"><p>{t('forge.giantHeld', { name })}</p><Button variant="secondary" onClick={() => setAsking(false)}>{t('forge.no')}</Button><Button onClick={() => onForge(offer)} data-testid="forge-giant-yes">{t('forge.yes')}</Button></div>
        : <Button size="lg" className="w-full" onMouseDown={keepFocus} onClick={() => (offer.usesHeld ? setAsking(true) : onForge(offer))} data-testid={`forge-giant-buy-${offer.name}`}><Icon name="hammer" size={22} />{t('forge.forgeIt')}</Button>}
    </Panel>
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
  const [resting, setResting] = useState<ReadonlySet<string>>(() => new Set());
  const restTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  useEffect(() => {
    const timers = restTimers.current;
    return () => { for (const id of timers.values()) clearTimeout(id); };
  }, []);
  const rest = (row: string) => {
    setResting((s) => new Set(s).add(row));
    restTimers.current.set(row, setTimeout(() => {
      restTimers.current.delete(row);
      setResting((s) => { const next = new Set(s); next.delete(row); return next; });
    }, BUY_REPEAT_MS));
  };

  const offers = forgeOffers(state);
  const of = (line: Offer['line']) => offers.filter((o) => o.line === line);
  const relicName = state.equipment?.relic;
  // The row looked at stays through a purchase and shows the line's next offer; a line that ran out gives way to the first.
  const giants = forgeable(state);
  const giant = giants.find((o) => giantRow(o) === look);
  const shown = giant ? null : offers.find((o) => rowOf(o) === look) ?? offers[0];

  const onBuy = (offer: Offer) => {
    const r = state.buyForgeOffer(offer);
    const n = (said?.n ?? 0) + 1;
    if (r.ok) {
      rest(rowOf(offer));
      setLook(rowOf(offer));
      playCraft?.();
      setSaid({ n, ok: true, text: t('forge.bought', { give: itemName(t, offer.give) }) });
    } else if (r.reason === 'short') {
      const list = r.short.map((s) => t('forge.held', { need: s.need, item: s.key === 'coins' ? t('forge.coins') : itemName(t, s.key), have: s.have })).join(t('notice.listSep'));
      setSaid({ n, ok: false, text: t('forge.short', { list }) });
    }
  };
  const onForge = (offer: Forging) => {
    const made = state.forgeGiant(offer.name);
    if (!made) return;
    playCraft?.();
    setLook(giantRow(offer));
    setSaid((was) => ({ n: (was?.n ?? 0) + 1, ok: true, text: t('forge.bought', { give: itemName(t, made.giant) }) }));
  };
  const rows = (line: Offer['line']) => of(line).map((o) => <OfferRow key={o.id} offer={o} state={state} on={o === shown} onLook={setLook} />);

  return (
    <Counter label={t('forge.title')} testId="forge-panel" icon="anvil" title={t('forge.title')} who={t('forge.who')}
      coins={Math.max(0, Math.floor(Number(state.coins)) || 0)} coinsTestId="forge-coins" said={said} saidTestId="forge-message" onClose={onClose}>
      <div className="menu-scroll counter-list">
        <Heading>{t('forge.weapon')}</Heading>
        {of('weapon').length ? rows('weapon') : <Note testId="forge-weapon-max">{t('forge.weaponMax', { blade: itemName(t, bestBlade(state) || WEAPON_LINE[WEAPON_LINE.length - 1]) })}</Note>}
        <Heading>{t('forge.giants')}</Heading>
        {giants.length ? giants.map((o) => <GiantRow key={o.name} offer={o} on={o === giant} onLook={setLook} />) : <Note testId="forge-giant-none">{t('forge.giantNone')}</Note>}
        <Heading>{t('forge.armour')}</Heading>
        {of('armour').length ? rows('armour') : <Note testId="forge-armour-max">{t('forge.armourMax')}</Note>}
        <Heading>{t('forge.relic')}</Heading>
        {of('relic').length ? rows('relic') : relicName && relicTier(state.relicTiers, relicName) >= RELIC_MAX_TIER
          ? <Note testId="forge-relic-max">{t('forge.relicMax', { relic: itemName(t, relicName) })}</Note>
          : <Note testId="forge-relic-none">{t('forge.noRelic')}</Note>}
        <Heading>{t('forge.goods')}</Heading>
        {rows('goods')}
      </div>
      <div className="menu-scroll counter-look" data-testid="forge-look">
        {giant ? <GiantLook key={`${giant.name}${giant.kind}${giant.temper}`} offer={giant} onForge={onForge} />
          : shown && <OfferLook key={shown.id} offer={shown} state={state} resting={resting.has(rowOf(shown))} onBuy={onBuy} />}
      </div>
    </Counter>
  );
});
